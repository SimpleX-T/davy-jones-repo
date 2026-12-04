import type { ProviderConfig, ProviderName } from '@djr/shared';
import type { Env } from '../../../env';
import { cerebras } from './cerebras';
import { custom } from './custom';
import { gemini } from './gemini';
import { groq } from './groq';
import { huggingface } from './huggingface';
import { openrouter } from './openrouter';
import type { ProviderModule } from './openai-compatible';

export type { Connection, EmbedResponse, ProviderModule } from './openai-compatible';

export type RemoteProvider = Exclude<ProviderName, 'local'>;

export const DEFAULT_PROVIDERS: Record<RemoteProvider, ProviderModule> = {
  huggingface,
  gemini,
  groq,
  cerebras,
  openrouter,
  custom,
};

/** Provider configs derived from env. A provider without its key is disabled (Req 1.3–1.7). */
export function resolveProviderConfigs(
  env: Pick<
    Env,
    | 'HUGGINGFACE_API_KEY'
    | 'HF_TOKEN'
    | 'GEMINI_API_KEY'
    | 'GROQ_API_KEY'
    | 'CEREBRAS_API_KEY'
    | 'OPENROUTER_API_KEY'
    | 'CUSTOM_BASE_URL'
    | 'CUSTOM_API_KEY'
  >,
  modules: Record<RemoteProvider, ProviderModule> = DEFAULT_PROVIDERS,
): Map<RemoteProvider, ProviderConfig> {
  const keyed: [RemoteProvider, string | undefined, string | null][] = [
    ['huggingface', env.HUGGINGFACE_API_KEY ?? env.HF_TOKEN, modules.huggingface.defaultBaseUrl],
    ['gemini', env.GEMINI_API_KEY, modules.gemini.defaultBaseUrl],
    ['groq', env.GROQ_API_KEY, modules.groq.defaultBaseUrl],
    ['cerebras', env.CEREBRAS_API_KEY, modules.cerebras.defaultBaseUrl],
    ['openrouter', env.OPENROUTER_API_KEY, modules.openrouter.defaultBaseUrl],
    ['custom', env.CUSTOM_API_KEY, env.CUSTOM_BASE_URL ?? null],
  ];
  const out = new Map<RemoteProvider, ProviderConfig>();
  for (const [name, apiKey, baseUrl] of keyed) {
    const enabled = Boolean(apiKey && baseUrl);
    out.set(name, { name, baseUrl: baseUrl ?? '', apiKey: apiKey ?? '', enabled });
  }
  return out;
}
