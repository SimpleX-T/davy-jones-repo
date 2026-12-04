// Code_Generator (task 9.1, Requirement 6): write each planned file in order, with provenance,
// a rolling signature-only context of earlier files, and SSE progress events.
import { z } from 'zod';
import type { DonorSpec, FusionPlan, FusionPlanFile, Organ, StitchEvent } from '@djr/shared';
import { charBudget, compressFileHistory, truncateOldest } from './context-fitting';
import { ask, StageLlmError, type PipelineLlm } from './llm';
import { withProvenance } from './provenance';

export const CODEGEN_PROMPT_VERSION = 'codegen-v1';

/** One generated file (stored with the creature). */
export interface StitchedFile {
  path: string;
  content: string;
  organ: Organ;
  donorId: string;
  donorFilePaths: string[];
  license: string;
}
export type FileMap = Map<string, StitchedFile>;

export const CodegenSchema = z.object({ content: z.string().trim().min(1) });

/** Models often fence code despite instructions; keep the inside of a single outer fence. */
export function stripCodeFence(s: string): string {
  const m = /^\s*```[\w.+-]*\s*\n([\s\S]*?)\n\s*```\s*$/.exec(s);
  return m ? m[1]! : s;
}

export function codegenPrompt(
  plan: FusionPlan,
  file: FusionPlanFile,
  donor: DonorSpec | undefined,
  rolling: string,
): string {
  return `You are writing one file of a stitched-together creature application.
Concept: ${plan.creatureConcept}
Runtime: ${plan.runtime === 'sandpack' ? 'browser-only Vite + React (Sandpack)' : 'Node server + client (WebContainers)'}
Smoke check it must pass: ${plan.smokeCheck}

All files in the plan:
${plan.files.map((f) => `- ${f.path} (${f.organ})`).join('\n')}

THIS FILE: ${file.path} — organ ${file.organ}, adapted from ${file.donorId}: ${file.donorFilePaths.join(', ') || '(no specific files)'}
${
  donor
    ? `Donor module (${donor.repoId}, ${donor.license}):
${donor.behaviourSummary}
Interfaces: ${donor.exportedInterfaces.join('; ')}`
    : ''
}

Files written so far (signatures only):
${rolling || '(none yet)'}

Write the complete contents of ${file.path}. Import only from files in the plan or from npm
packages listed in package.json. No placeholders, no TODOs, no external API keys.
Do not add a licence or provenance header; it is added for you.
Return JSON: {"content": string}`;
}

export interface GenerateOptions {
  /** ISO date for provenance headers (the session's creation day keeps reruns identical). */
  generatedAt: string;
  /** Files already written by an earlier run of this session; skipped, events not re-sent. */
  existing?: StitchedFile[];
  /** Persist each file as soon as it is written (resume support). */
  onFile?: (file: StitchedFile) => void;
}

export class CodeGenerator {
  constructor(private readonly llm: PipelineLlm) {}

  async generate(
    plan: FusionPlan,
    donorSpecs: DonorSpec[],
    emit: (event: StitchEvent) => void,
    opts: GenerateOptions,
  ): Promise<FileMap> {
    const files: FileMap = new Map((opts.existing ?? []).map((f) => [f.path, f]));
    const budget = charBudget(this.llm.contextWindow('codegen'));
    const lastIndexOf = new Map<Organ, number>();
    plan.files.forEach((f, i) => lastIndexOf.set(f.organ, i));

    for (const [i, file] of plan.files.entries()) {
      if (files.has(file.path)) continue;
      const donor = donorSpecs.find((d) => d.repoId === file.donorId);
      emit({ type: 'file_started', path: file.path, organ: file.organ });

      // Level 1: signatures only; then drop the oldest until the prompt fits (Req 6.6).
      let rolling = compressFileHistory([...files.values()]);
      let prompt = codegenPrompt(plan, file, donor, rolling);
      if (prompt.length > budget) {
        const room = budget - codegenPrompt(plan, file, donor, '').length;
        if (room <= 0) throw new StageLlmError('context_overflow', 'codegen');
        rolling = truncateOldest(rolling, room);
        prompt = codegenPrompt(plan, file, donor, rolling);
      }

      const { content } = await ask(this.llm, 'codegen', prompt, {
        schema: CodegenSchema,
        promptVersion: CODEGEN_PROMPT_VERSION,
        inputs: { prompt },
      });
      const license = donor?.license ?? 'UNKNOWN';
      const stitched: StitchedFile = {
        path: file.path,
        organ: file.organ,
        donorId: file.donorId,
        donorFilePaths: file.donorFilePaths,
        license,
        content: withProvenance(
          stripCodeFence(content),
          {
            organ: file.organ,
            donorId: file.donorId,
            donorFilePaths: file.donorFilePaths,
            license,
            generatedAt: opts.generatedAt,
          },
          file.path,
        ),
      };
      files.set(file.path, stitched);
      opts.onFile?.(stitched);
      emit({ type: 'file_written', path: file.path, organ: file.organ, donorId: file.donorId });
      if (lastIndexOf.get(file.organ) === i) {
        emit({
          type: 'organ_attached',
          organ: file.organ,
          filePaths: plan.files.filter((f) => f.organ === file.organ).map((f) => f.path),
        });
      }
    }
    emit({ type: 'generation_complete' });
    return files;
  }
}
