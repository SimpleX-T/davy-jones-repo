import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ProviderHttpError } from '@djr/shared';
import { resolveProviderConfigs } from '@/services/llm/providers';
import { custom } from '@/services/llm/providers/custom';
import { parseDurationMs, parseRetryAfterMs } from '@/services/llm/providers/openai-compatible';

type Handler = (req: IncomingMessage, body: string, res: ServerResponse) => void;
let handler: Handler = () => {};
let server: Server;
let baseUrl = '';

beforeAll(async () => {
  server = createServer((req, res) => {
    let body = '';
    req.on('data', (c: Buffer) => (body += c.toString()));
    req.on('end', () => handler(req, body, res));
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`;
});
afterAll(() => new Promise<void>((r) => server.close(() => r())));

const conn = () => ({ baseUrl, apiKey: 'test-key' });
const params = {
  model: 'm',
  messages: [{ role: 'user' as const, content: 'hi' }],
  jsonMode: true,
  timeoutMs: 2000,
};

describe('OpenAI-compatible transport', () => {
  it('posts to /chat/completions with bearer auth and json mode, and parses usage + rate-limit headers', async () => {
    let seen: { url?: string; auth?: string; body?: Record<string, unknown> } = {};
    handler = (req, body, res) => {
      seen = { url: req.url, auth: req.headers.authorization, body: JSON.parse(body) };
      res.writeHead(200, {
        'content-type': 'application/json',
        'x-ratelimit-remaining-requests': '4',
        'x-ratelimit-remaining-tokens': '9000',
        'x-ratelimit-reset-requests': '1m30s',
      });
      res.end(
        JSON.stringify({
          choices: [{ message: { content: '{"ok":true}' } }],
          usage: { prompt_tokens: 12, completion_tokens: 3 },
        }),
      );
    };
    const r = await custom.chat(params, conn());
    expect(seen.url).toBe('/v1/chat/completions');
    expect(seen.auth).toBe('Bearer test-key');
    expect(seen.body).toMatchObject({ model: 'm', response_format: { type: 'json_object' } });
    expect(r).toMatchObject({ content: '{"ok":true}', inputTokens: 12, outputTokens: 3 });
    expect(r.rateLimitHeaders.remainingRequests).toBe(4);
    expect(r.rateLimitHeaders.remainingTokens).toBe(9000);
    expect(r.rateLimitHeaders.resetRequestsAt).toBeInstanceOf(Date);
  });

  it('throws ProviderHttpError with status and Retry-After on non-2xx', async () => {
    handler = (_req, _b, res) => {
      res.writeHead(429, { 'retry-after': '7' });
      res.end('slow down');
    };
    const err = await custom.chat(params, conn()).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ProviderHttpError);
    expect(err).toMatchObject({ provider: 'custom', statusCode: 429, retryAfterMs: 7000 });
  });

  it('reports a timeout as status 408 and a malformed payload as 502', async () => {
    handler = () => {}; // never responds
    const t = await custom.chat({ ...params, timeoutMs: 100 }, conn()).catch((e: unknown) => e);
    expect(t).toMatchObject({ statusCode: 408 });
    handler = (_req, _b, res) => {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end('{"choices":[]}');
    };
    const m = await custom.chat(params, conn()).catch((e: unknown) => e);
    expect(m).toMatchObject({ statusCode: 502 });
  });

  it('embeds via /embeddings', async () => {
    handler = (req, _b, res) => {
      expect(req.url).toBe('/v1/embeddings');
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ data: [{ embedding: [0.1, 0.2, 0.3] }] }));
    };
    const r = await custom.embed!({ model: 'e', input: 'hello', timeoutMs: 2000 }, conn());
    expect(r.vector).toEqual([0.1, 0.2, 0.3]);
  });
});

describe('header parsing', () => {
  it('parses provider duration formats and Retry-After forms', () => {
    expect(parseDurationMs('1m30.5s')).toBe(90_500);
    expect(parseDurationMs('250ms')).toBe(250);
    expect(parseDurationMs('12')).toBe(12_000);
    expect(parseDurationMs('soon')).toBeUndefined();
    expect(parseRetryAfterMs('3')).toBe(3000);
    expect(parseRetryAfterMs(new Date(10_000).toUTCString(), 4_000)).toBe(6_000);
  });
});

describe('provider enablement', () => {
  it('disables providers without keys; custom needs both URL and key', () => {
    const cfg = resolveProviderConfigs({ GROQ_API_KEY: 'g', CUSTOM_API_KEY: 'k' } as never);
    expect(cfg.get('groq')?.enabled).toBe(true);
    expect(cfg.get('gemini')?.enabled).toBe(false);
    expect(cfg.get('custom')?.enabled).toBe(false);
    const both = resolveProviderConfigs({
      CUSTOM_API_KEY: 'k',
      CUSTOM_BASE_URL: 'http://x/v1',
    } as never);
    expect(both.get('custom')).toMatchObject({ enabled: true, baseUrl: 'http://x/v1' });
  });
});
