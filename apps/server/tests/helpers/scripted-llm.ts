// A scripted stand-in for the LLMRouter: answers per task, validated against the caller's
// schema (like the router), every call recorded with its estimated size.
import { createHash } from 'node:crypto';
import {
  EMBEDDING_DIMENSIONS,
  ExhaustedError,
  type CallOptions,
  type Message,
  type TaskName,
} from '@djr/shared';
import { estimateTokens } from '@/services/fusion/context-fitting';
import type { PipelineLlm } from '@/services/fusion/llm';

export interface LlmCall {
  task: TaskName;
  prompt: string;
  tokens: number;
  inputs?: Record<string, unknown>;
}

type Handler = (
  prompt: string,
  call: number,
  inputs: Record<string, unknown> | undefined,
) => unknown;

/** Deterministic unit vector from text (stands in for the local embedding model). */
export function fakeEmbedding(text: string): number[] {
  const out: number[] = [];
  let h = createHash('sha256').update(text).digest();
  while (out.length < EMBEDDING_DIMENSIONS) {
    for (const b of h) out.push(b / 255 - 0.5);
    h = createHash('sha256').update(h).digest();
  }
  const v = out.slice(0, EMBEDDING_DIMENSIONS);
  const mag = Math.hypot(...v);
  return v.map((x) => x / mag);
}

export function scriptedLlm(
  handlers: Partial<Record<TaskName, Handler>>,
  windows: Partial<Record<TaskName, number>> = {},
): PipelineLlm & { calls: LlmCall[] } {
  const counts = new Map<TaskName, number>();
  const calls: LlmCall[] = [];
  return {
    calls,
    contextWindow: (task) => windows[task] ?? 100_000,
    async call<T>(task: TaskName, prompt: string | Message[], options: CallOptions<T> = {}) {
      const text = typeof prompt === 'string' ? prompt : prompt.map((m) => m.content).join('\n');
      calls.push({ task, prompt: text, tokens: estimateTokens(text), inputs: options.inputs });
      const n = (counts.get(task) ?? 0) + 1;
      counts.set(task, n);
      if (task === 'embeddings' && !handlers.embeddings) return fakeEmbedding(text) as T;
      const h = handlers[task];
      if (!h) return new ExhaustedError('all_providers_failed', task, []);
      let value: unknown;
      try {
        value = h(text, n, options.inputs);
      } catch {
        return new ExhaustedError('all_providers_failed', task, []);
      }
      if (value instanceof ExhaustedError) return value;
      if (options.schema) {
        const r = options.schema.safeParse(value);
        if (!r.success) return new ExhaustedError('all_providers_failed', task, []);
        return r.data;
      }
      return value as T;
    },
  };
}
