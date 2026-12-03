// Live model catalogues (owner decision 9). `pnpm models:check` fetches each provider's
// OpenAI-compatible GET /models and writes config/models.available.json; startup validates
// config/models.json against that snapshot, so a retired model ID fails at boot, not mid-voyage.
import { existsSync, readFileSync } from 'node:fs';
import { z } from 'zod';
import type { ModelConfig, TaskName } from '@djr/shared';

export const CatalogSnapshotSchema = z.object({
  checkedAt: z.string(),
  /** Only providers that were actually checked appear here. */
  providers: z.record(z.string(), z.array(z.string())),
});
export type CatalogSnapshot = z.infer<typeof CatalogSnapshotSchema>;

/** Gemini lists ids as "models/gemini-2.5-flash"; the chat API takes "gemini-2.5-flash". */
export const normaliseModelId = (id: string) => id.replace(/^models\//, '');

export async function fetchModelIds(
  baseUrl: string,
  apiKey: string | undefined,
  timeoutMs = 15_000,
): Promise<string[]> {
  const res = await fetch(`${baseUrl.replace(/\/+$/, '')}/models`, {
    headers: apiKey ? { Authorization: `Bearer ${apiKey}` } : {},
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`GET /models → HTTP ${res.status}`);
  const body = (await res.json()) as { data?: { id?: unknown }[] };
  if (!Array.isArray(body.data)) throw new Error('GET /models: no `data` array');
  return body.data
    .map((m) => m.id)
    .filter((id): id is string => typeof id === 'string')
    .map(normaliseModelId)
    .sort();
}

export interface UnknownModel {
  task: TaskName;
  provider: string;
  model: string;
}

/** Chain entries whose provider was checked and whose model is not in its catalogue. */
export function findUnknownModels(
  chains: Map<TaskName, ModelConfig[]>,
  snapshot: CatalogSnapshot,
): UnknownModel[] {
  const out: UnknownModel[] = [];
  for (const [task, chain] of chains) {
    for (const m of chain) {
      const known = snapshot.providers[m.provider];
      if (known && !known.includes(m.model))
        out.push({ task, provider: m.provider, model: m.model });
    }
  }
  return out;
}

export function readSnapshot(path: string): CatalogSnapshot | null {
  if (!existsSync(path)) return null;
  const parsed = CatalogSnapshotSchema.safeParse(JSON.parse(readFileSync(path, 'utf8')));
  if (!parsed.success) {
    throw new Error(`LLMRouter startup failed: ${path} is malformed — ${parsed.error.message}`);
  }
  return parsed.data;
}

/** Startup check: throws naming every configured model its provider no longer lists. */
export function validateAgainstSnapshot(
  chains: Map<TaskName, ModelConfig[]>,
  snapshotPath: string,
): CatalogSnapshot | null {
  const snapshot = readSnapshot(snapshotPath);
  if (!snapshot) return null;
  const unknown = findUnknownModels(chains, snapshot);
  if (unknown.length) {
    const list = unknown.map((u) => `${u.provider}/${u.model} (task "${u.task}")`).join(', ');
    throw new Error(
      `LLMRouter startup failed: config/models.json names models the provider does not list ` +
        `(snapshot ${snapshot.checkedAt}): ${list}. Run \`pnpm models:check\`.`,
    );
  }
  return snapshot;
}
