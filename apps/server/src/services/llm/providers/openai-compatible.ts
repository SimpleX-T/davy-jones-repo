// Shared OpenAI-compatible Chat Completions transport (Req 1.1). Each provider module is a thin
// wrapper that supplies its base URL. All HTTP failures surface as ProviderHttpError.
import {
  ProviderHttpError,
  type ProviderCallParams,
  type ProviderName,
  type ProviderResponse,
  type RateLimitHeaders,
} from '@djr/shared';

export interface Connection {
  baseUrl: string;
  apiKey: string;
}

export interface EmbedParams {
  model: string;
  input: string;
  timeoutMs: number;
}

export interface EmbedResponse {
  vector: number[];
  inputTokens: number;
  rateLimitHeaders: RateLimitHeaders;
}

export interface ProviderModule {
  name: ProviderName;
  /** Default base URL; `custom` has none (it comes from CUSTOM_BASE_URL). */
  defaultBaseUrl: string | null;
  chat(params: ProviderCallParams, conn: Connection): Promise<ProviderResponse>;
  embed?(params: EmbedParams, conn: Connection): Promise<EmbedResponse>;
}

/** Status used when the request timed out (no HTTP status exists). */
export const TIMEOUT_STATUS = 408;
/** Status used for network failures and malformed 2xx payloads. */
export const NETWORK_STATUS = 0;
export const BAD_PAYLOAD_STATUS = 502;

/** "1m30.5s", "250ms", "7.66s", "12" (seconds) → milliseconds. */
export function parseDurationMs(value: string | null): number | undefined {
  if (!value) return undefined;
  const v = value.trim();
  if (/^\d+(\.\d+)?$/.test(v)) return Math.round(Number(v) * 1000);
  const re = /(\d+(?:\.\d+)?)(ms|h|m|s)/g;
  let total = 0;
  let matched = false;
  for (const [, n, unit] of v.matchAll(re)) {
    matched = true;
    const x = Number(n);
    total +=
      unit === 'ms' ? x : unit === 's' ? x * 1000 : unit === 'm' ? x * 60_000 : x * 3_600_000;
  }
  return matched ? Math.round(total) : undefined;
}

/** Retry-After is either delay-seconds or an HTTP date. */
export function parseRetryAfterMs(value: string | null, now = Date.now()): number | undefined {
  if (!value) return undefined;
  if (/^\d+(\.\d+)?$/.test(value.trim())) return Math.round(Number(value) * 1000);
  const at = Date.parse(value);
  return Number.isNaN(at) ? undefined : Math.max(0, at - now);
}

export function parseRateLimitHeaders(h: Headers, now = Date.now()): RateLimitHeaders {
  const num = (name: string) => {
    const v = h.get(name);
    return v !== null && v.trim() !== '' && !Number.isNaN(Number(v)) ? Number(v) : undefined;
  };
  const resetReq = parseDurationMs(h.get('x-ratelimit-reset-requests'));
  const resetTok = parseDurationMs(h.get('x-ratelimit-reset-tokens'));
  const out: RateLimitHeaders = {};
  const rr = num('x-ratelimit-remaining-requests');
  const rt = num('x-ratelimit-remaining-tokens');
  const ra = parseRetryAfterMs(h.get('retry-after'), now);
  if (rr !== undefined) out.remainingRequests = rr;
  if (rt !== undefined) out.remainingTokens = rt;
  if (resetReq !== undefined) out.resetRequestsAt = new Date(now + resetReq);
  if (resetTok !== undefined) out.resetTokensAt = new Date(now + resetTok);
  if (ra !== undefined) out.retryAfterMs = ra;
  return out;
}

async function post(
  provider: ProviderName,
  url: string,
  apiKey: string,
  body: unknown,
  timeoutMs: number,
): Promise<{ json: unknown; headers: Headers }> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    const name = (err as { name?: string }).name;
    const status =
      name === 'TimeoutError' || name === 'AbortError' ? TIMEOUT_STATUS : NETWORK_STATUS;
    throw new ProviderHttpError(provider, status, null);
  }
  if (!res.ok) {
    // Drain the body so the connection is released; contents are not needed for routing.
    await res.text().catch(() => undefined);
    throw new ProviderHttpError(
      provider,
      res.status,
      parseRetryAfterMs(res.headers.get('retry-after')) ?? null,
    );
  }
  try {
    return { json: await res.json(), headers: res.headers };
  } catch {
    throw new ProviderHttpError(provider, BAD_PAYLOAD_STATUS, null);
  }
}

const trimSlash = (u: string) => u.replace(/\/+$/, '');

export async function chatCompletion(
  provider: ProviderName,
  conn: Connection,
  params: ProviderCallParams,
): Promise<ProviderResponse> {
  const body: Record<string, unknown> = { model: params.model, messages: params.messages };
  if (params.jsonMode) body.response_format = { type: 'json_object' };
  const { json, headers } = await post(
    provider,
    `${trimSlash(conn.baseUrl)}/chat/completions`,
    conn.apiKey,
    body,
    params.timeoutMs,
  );
  const j = json as {
    choices?: { message?: { content?: unknown } }[];
    usage?: { prompt_tokens?: number; completion_tokens?: number };
  };
  const content = j.choices?.[0]?.message?.content;
  if (typeof content !== 'string') throw new ProviderHttpError(provider, BAD_PAYLOAD_STATUS, null);
  return {
    content,
    inputTokens: j.usage?.prompt_tokens ?? 0,
    outputTokens: j.usage?.completion_tokens ?? 0,
    rateLimitHeaders: parseRateLimitHeaders(headers),
  };
}

export async function embedding(
  provider: ProviderName,
  conn: Connection,
  params: EmbedParams,
): Promise<EmbedResponse> {
  const { json, headers } = await post(
    provider,
    `${trimSlash(conn.baseUrl)}/embeddings`,
    conn.apiKey,
    { model: params.model, input: params.input },
    params.timeoutMs,
  );
  const j = json as { data?: { embedding?: unknown }[]; usage?: { prompt_tokens?: number } };
  const vector = j.data?.[0]?.embedding;
  if (!Array.isArray(vector) || !vector.every((x) => typeof x === 'number')) {
    throw new ProviderHttpError(provider, BAD_PAYLOAD_STATUS, null);
  }
  return {
    vector: vector as number[],
    inputTokens: j.usage?.prompt_tokens ?? Math.ceil(params.input.length / 4),
    rateLimitHeaders: parseRateLimitHeaders(headers),
  };
}

export function openAiCompatibleProvider(
  name: ProviderName,
  defaultBaseUrl: string | null,
  withEmbeddings = false,
): ProviderModule {
  const mod: ProviderModule = {
    name,
    defaultBaseUrl,
    chat: (params, conn) => chatCompletion(name, conn, params),
  };
  if (withEmbeddings) mod.embed = (params, conn) => embedding(name, conn, params);
  return mod;
}
