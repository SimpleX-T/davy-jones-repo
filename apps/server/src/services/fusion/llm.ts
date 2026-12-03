// The stitching pipeline's view of the LLMRouter: `call` + `contextWindow`, nothing else
// (Property 9: only the five pipeline task ids are ever used).
import { ExhaustedError, type CallOptions, type Message, type TaskName } from '@djr/shared';

export const PIPELINE_TASKS = [
  'skeleton.extract',
  'donor.extract',
  'fusion.plan',
  'codegen',
  'embeddings',
] as const satisfies readonly TaskName[];
export type PipelineTask = (typeof PIPELINE_TASKS)[number];

export interface PipelineLlm {
  call<T = string>(
    task: TaskName,
    prompt: string | Message[],
    options?: CallOptions<T>,
  ): Promise<T | ExhaustedError>;
  contextWindow(task: TaskName): number;
}

/** A stage could not get an answer from any provider. Maps to stitch_failed { reason }. */
export class StageLlmError extends Error {
  constructor(
    public readonly reason: 'llm_unavailable' | 'context_overflow',
    public readonly task: PipelineTask,
  ) {
    super(`${reason} (${task})`);
    this.name = 'StageLlmError';
  }
}

/** Call the router; ExhaustedError becomes StageLlmError. */
export async function ask<T>(
  llm: PipelineLlm,
  task: PipelineTask,
  prompt: string | Message[],
  options: CallOptions<T>,
): Promise<T> {
  const r = await llm.call<T>(task, prompt, options);
  if (r instanceof ExhaustedError) {
    throw new StageLlmError(
      r.reason === 'context_overflow' ? 'context_overflow' : 'llm_unavailable',
      task,
    );
  }
  return r;
}

/** Embed text in the single 384-d space. */
export const embed = (llm: PipelineLlm, text: string, inputs: Record<string, unknown> = { text }) =>
  ask<number[]>(llm, 'embeddings', text, { inputs, promptVersion: 'embed-v1' });
