// Fusion_Planner (task 8.1, Requirement 5): skeleton + seven donor specs → FusionPlan.
// Structural rules live in the zod schema, so a rule-breaking plan goes back to the model with
// the exact error (the router retries once, then falls through the chain — Requirement 5.2–5.3).
import { z } from 'zod';
import {
  FusionPlanSchema,
  ORGAN_CAPABILITY,
  ORGANS,
  type DonorSpec,
  type FusionPlan,
  type Organ,
  type SkeletonSpec,
} from '@djr/shared';
import { charBudget } from './context-fitting';
import { ask, StageLlmError, type PipelineLlm } from './llm';

export const PLAN_PROMPT_VERSION = 'plan-v1';
export const MIN_PLAN_FILES = 7;
export const MAX_PLAN_FILES = 24;

const SAFE_PATH = /^(?!\/)(?!.*(^|\/)\.\.(\/|$))[A-Za-z0-9._\-/]+$/;
const VITE_ENTRY = /^src\/main\.(t|j)sx$/;
const SERVER_ENTRY = /^(server\/)?(index|server|main)\.(m?js|ts)$/;
const CLIENT_DIR = /^(client|web|public|src)\//;

/** Every rule a plan must satisfy for these donors. Returns human-readable violations. */
export function planViolations(
  plan: FusionPlan,
  donors: Pick<DonorSpec, 'organ' | 'repoId'>[],
): string[] {
  const out: string[] = [];
  const donorFor = new Map<Organ, string>(donors.map((d) => [d.organ, d.repoId]));
  const paths = plan.files.map((f) => f.path);
  if (plan.files.length < MIN_PLAN_FILES || plan.files.length > MAX_PLAN_FILES) {
    out.push(
      `files must have between ${MIN_PLAN_FILES} and ${MAX_PLAN_FILES} entries (got ${plan.files.length})`,
    );
  }
  if (new Set(paths).size !== paths.length) out.push('file paths must be unique');
  for (const f of plan.files) {
    if (!SAFE_PATH.test(f.path)) out.push(`unsafe path "${f.path}" (relative, no "..")`);
    const expected = donorFor.get(f.organ);
    if (expected && f.donorId !== expected)
      out.push(`${f.path}: organ ${f.organ} must use donor ${expected}, not ${f.donorId}`);
  }
  for (const organ of ORGANS) {
    if (donorFor.has(organ) && !plan.files.some((f) => f.organ === organ))
      out.push(`organ ${organ} has no file`);
  }
  if (!paths.includes('package.json')) out.push('package.json is required');
  if (plan.runtime === 'sandpack') {
    if (!paths.includes('index.html')) out.push('sandpack runtime requires index.html (Vite)');
    if (!paths.some((p) => VITE_ENTRY.test(p)))
      out.push('sandpack runtime requires a Vite + React entry at src/main.tsx or src/main.jsx');
  } else {
    if (!paths.some((p) => SERVER_ENTRY.test(p)))
      out.push(
        'webcontainers runtime requires a Node server entry (server.js, server/index.js, …)',
      );
    if (!paths.some((p) => CLIENT_DIR.test(p)))
      out.push(
        'webcontainers runtime requires a client directory (client/, web/, public/ or src/)',
      );
  }
  if (!plan.smokeCheck.trim()) out.push('smokeCheck must describe an automated check');
  if (!plan.creatureConcept.trim()) out.push('creatureConcept must not be empty');
  return out;
}

export const planSchemaFor = (donors: Pick<DonorSpec, 'organ' | 'repoId'>[]) =>
  FusionPlanSchema.superRefine((plan, ctx) => {
    for (const message of planViolations(plan, donors))
      ctx.addIssue({ code: z.ZodIssueCode.custom, message });
  });

function donorBlock(d: DonorSpec, maxInterfaces: number): string {
  return `- ${d.organ} (${ORGAN_CAPABILITY[d.organ]}): ${d.repoId} [${d.license}]
  files: ${d.filePaths.join(', ')}
  interfaces: ${d.exportedInterfaces.slice(0, maxInterfaces).join('; ')}
  behaviour: ${d.behaviourSummary}`;
}

export function planPrompt(
  skeleton: SkeletonSpec,
  donors: DonorSpec[],
  maxInterfaces = 20,
): string {
  return `You are planning a Frankenstein creature: the dead project below is the skeleton, and seven
deliberately unrelated donor modules become its organs. The result must be a small application
that actually runs and is funny because of how mismatched its parts are, yet works.

SKELETON ${skeleton.repoId} (${skeleton.language})${skeleton.incomplete ? ' — INCOMPLETE: only a few files survived; keep the concept modest and say so' : ''}
purpose: ${skeleton.purpose}
features: ${skeleton.features.join('; ')}
data model: ${skeleton.dataModel}
entry points: ${skeleton.entryPoints.join(', ')}
working: ${skeleton.workingModules.join(', ')}
broken: ${skeleton.brokenModules.join(', ')}

DONORS (one per organ):
${donors.map((d) => donorBlock(d, maxInterfaces)).join('\n')}

Return JSON: {"creatureConcept": string, "runtime": "sandpack" | "webcontainers",
 "files": [{"path": string, "organ": Organ, "donorId": string, "donorFilePaths": string[]}],
 "smokeCheck": string}
Rules:
- ${MIN_PLAN_FILES}–${MAX_PLAN_FILES} files; every organ (${ORGANS.join(', ')}) owns at least one file, and each
  file's donorId is that organ's donor repo exactly as listed.
- donorFilePaths: the donor files the generated file adapts.
- "sandpack" = a browser-only Vite + React app: needs package.json, index.html and src/main.tsx.
- "webcontainers" = a Node server plus a client: needs package.json, a server entry (server.js
  or server/index.js) and client files under client/ or public/.
- Prefer sandpack unless the creature truly needs a server.
- No external API keys or paid services; any network call must have an offline fallback.
- creatureConcept: two or three sentences naming what the creature is and does.
- smokeCheck: one automated check proving it is alive (e.g. "the page renders a heading containing …").`;
}

export class FusionPlanner {
  constructor(private readonly llm: PipelineLlm) {}

  async plan(skeleton: SkeletonSpec, donors: DonorSpec[]): Promise<FusionPlan> {
    const budget = charBudget(this.llm.contextWindow('fusion.plan'));
    let prompt = planPrompt(skeleton, donors);
    for (const n of [10, 5, 2, 0]) {
      if (prompt.length <= budget) break;
      prompt = planPrompt(skeleton, donors, n);
    }
    if (prompt.length > budget) throw new StageLlmError('context_overflow', 'fusion.plan');
    return ask(this.llm, 'fusion.plan', prompt, {
      schema: planSchemaFor(donors),
      promptVersion: PLAN_PROMPT_VERSION,
      inputs: {
        skeleton: { ...skeleton, embedding: undefined },
        donors: donors.map((d) => ({ ...d, embedding: undefined })),
      },
    });
  }
}
