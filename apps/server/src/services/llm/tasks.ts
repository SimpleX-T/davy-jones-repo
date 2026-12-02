// Reads and validates config/models.json at startup. No task→provider mapping lives in code.
// Spec: .kiro/specs/llm-router/design.md § config/models.json Schema, requirements § 2.
import { readFileSync } from 'node:fs';
import { z } from 'zod';
import { PROVIDER_NAMES, TASK_NAMES, type ModelConfig, type TaskName } from '@djr/shared';

export const ModelConfigSchema = z.object({
  // `local` (the in-process embeddings model) is allowed only in the `embeddings` chain.
  provider: z.enum(PROVIDER_NAMES),
  model: z.string().min(1),
  contextWindow: z.number().int().positive(),
  jsonMode: z.boolean(),
  speedClass: z.enum(['fast', 'standard', 'strong']),
});

export const FallbackChainSchema = z.object({
  task: z.enum(TASK_NAMES),
  chain: z.array(ModelConfigSchema).min(1),
});

export const ModelsConfigSchema = z.object({
  version: z.literal(1),
  tasks: z.array(FallbackChainSchema),
});

const fail = (reason: string): never => {
  throw new Error(`LLMRouter startup failed: ${reason}`);
};

/** Parse and validate a models config file. Throws a startup error naming the file and reason. */
export function loadModelsConfig(configPath: string): Map<TaskName, ModelConfig[]> {
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(configPath, 'utf8'));
  } catch (err) {
    return fail(`cannot read ${configPath} — ${(err as Error).message}`);
  }

  // Unknown providers get a precise message before generic schema validation (Req 2.4).
  const tasks = (raw as { tasks?: unknown }).tasks;
  if (Array.isArray(tasks)) {
    for (const t of tasks as { task?: unknown; chain?: unknown }[]) {
      if (!Array.isArray(t?.chain)) continue;
      for (const m of t.chain as { provider?: unknown }[]) {
        const p = m?.provider;
        if (typeof p === 'string' && !(PROVIDER_NAMES as readonly string[]).includes(p)) {
          fail(`unknown provider "${p}" in task "${String(t.task)}"`);
        }
        if (p === 'local' && t.task !== 'embeddings') {
          fail(
            `provider "local" is only allowed in the "embeddings" task, not "${String(t.task)}"`,
          );
        }
      }
    }
  }

  const parsed = ModelsConfigSchema.safeParse(raw);
  if (!parsed.success) {
    return fail(`${configPath} failed validation — ${parsed.error.message}`);
  }

  const chains = new Map<TaskName, ModelConfig[]>();
  for (const { task, chain } of parsed.data.tasks) {
    if (chains.has(task)) fail(`${configPath} defines task "${task}" more than once`);
    chains.set(task, chain);
  }
  const missing = TASK_NAMES.filter((t) => !chains.has(t));
  if (missing.length) fail(`${configPath} has no chain for task(s): ${missing.join(', ')}`);
  return chains;
}

let chains: Map<TaskName, ModelConfig[]> | null = null;

export function initTasks(configPath: string): Map<TaskName, ModelConfig[]> {
  chains = loadModelsConfig(configPath);
  return chains;
}

export function getChain(task: TaskName): ModelConfig[] {
  if (!chains) throw new Error('LLMRouter: initTasks() has not been called');
  const chain = chains.get(task);
  if (!chain) throw new Error(`LLMRouter: no chain for task "${task}"`);
  return chain;
}
