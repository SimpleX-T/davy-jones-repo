// The stitching stage machine (task 11.1). Each stage reads the session, does its work, emits
// events, and persists its output plus the *next* stage, so a restart resumes where it stopped.
//
//   skeleton_extraction → donor_embedding → donor_selection → fusion_planning
//     → code_generation → credits_generation → complete
import { isPermissiveLicense, ORGANS, type DonorSelection, type StitchEvent } from '@djr/shared';
import { sha256Hex16 } from '../../lib/hash';
import { RepoNotFoundError } from '../github/collector';
import { generateCredits } from './credits';
import { NoEligibleDonorError, type DonorSelector } from './donors';
import type { DonorExtractor } from './donors/extractor';
import type { CodeGenerator, StitchedFile } from './generate';
import { embed, StageLlmError, type PipelineLlm } from './llm';
import type { FusionPlanner } from './plan';
import { skeletonEmbeddingText, type SkeletonExtractor } from './skeleton';
import type { SessionRow, StitchStore } from './store';

export interface OrchestratorDeps {
  store: StitchStore;
  llm: PipelineLlm;
  skeleton: Pick<SkeletonExtractor, 'extractWithSource'>;
  selector: DonorSelector;
  donorExtractor: Pick<DonorExtractor, 'extract'>;
  planner: Pick<FusionPlanner, 'plan'>;
  generator: Pick<CodeGenerator, 'generate'>;
  log?: (msg: string, data?: Record<string, unknown>) => void;
}

export class InvalidDonorsError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidDonorsError';
  }
}

/** Session seed: hash(skeleton repo + last commit sha) — all session randomness derives from it. */
export const sessionSeed = (repoId: string, commitSha: string) =>
  sha256Hex16(`${repoId}:${commitSha || 'no-commits'}`);

/** Creature id: deterministic in the seed and the donor line-up. */
export const creatureIdFor = (seed: string, donors: DonorSelection[]) =>
  sha256Hex16(
    `creature:${seed}:${ORGANS.map((o) => donors.find((d) => d.organ === o)?.repoId ?? '').join(',')}`,
  );

/** stitch_failed.reason for an error thrown by a stage. */
export function failureReason(err: unknown): string {
  if (err instanceof StageLlmError) return err.reason;
  if (err instanceof NoEligibleDonorError) return err.message; // no_eligible_donor:<Organ>
  if (err instanceof RepoNotFoundError) return 'skeleton_not_found';
  if (err instanceof InvalidDonorsError) return 'invalid_donors';
  if (err instanceof Error && /no readable source files|cannot read/.test(err.message))
    return 'skeleton_unreadable';
  return 'internal_error';
}

export class Orchestrator {
  constructor(private readonly d: OrchestratorDeps) {}

  /**
   * Validate client-sent donors against the pool: right organ, permissive licence, one per organ,
   * no repo twice. Returns server-side selections (pool licence + embedding, recomputed distance).
   */
  resolveDonors(
    requested: DonorSelection[],
    skeletonEmbedding: number[],
    seed: string,
  ): DonorSelection[] {
    const seen = new Set<string>();
    const out: DonorSelection[] = [];
    for (const organ of ORGANS) {
      const want = requested.find((r) => r.organ === organ);
      if (!want) throw new InvalidDonorsError(`no donor for ${organ}`);
      const ranked = this.d.selector
        .rank(organ, skeletonEmbedding, seed)
        .find((r) => r.entry.repo === want.repoId);
      if (!ranked) throw new InvalidDonorsError(`${want.repoId} is not an eligible ${organ} donor`);
      if (!isPermissiveLicense(ranked.entry.license))
        throw new InvalidDonorsError(`${want.repoId} is not permissively licensed`);
      if (seen.has(want.repoId)) throw new InvalidDonorsError(`${want.repoId} is assigned twice`);
      seen.add(want.repoId);
      out.push({
        organ,
        repoId: want.repoId,
        cosineDistance: ranked.distance,
        license: ranked.entry.license,
        embedding: [...ranked.entry.embedding],
      });
    }
    return out;
  }

  /**
   * Skeleton → embedding → donor selection, and (unless `extractDonors` is false, as for
   * /api/stitch/select) donor extraction, leaving the session at `fusion_planning`.
   */
  async prepare(
    sessionId: string,
    emit: (e: StitchEvent) => void,
    { extractDonors = true }: { extractDonors?: boolean } = {},
  ): Promise<SessionRow> {
    const { store } = this.d;
    let s = store.get(sessionId)!;

    if (s.stage === 'skeleton_extraction') {
      const { spec, commitSha } = await this.d.skeleton.extractWithSource(s.skeletonRepo);
      const seed = sessionSeed(s.skeletonRepo, commitSha);
      emit({ type: 'skeleton_ready', skeletonSpec: spec });
      s = store.update(sessionId, { skeletonSpec: spec, commitSha, seed }, 'donor_embedding');
    }
    if (s.stage === 'donor_embedding') {
      const spec = s.state.skeletonSpec!;
      const embedding = spec.embedding ?? (await embed(this.d.llm, skeletonEmbeddingText(spec)));
      s = store.update(sessionId, { skeletonSpec: { ...spec, embedding } }, 'donor_selection');
    }
    if (s.stage === 'donor_selection') {
      if (s.state.requestedDonors) {
        const resolved = this.resolveDonors(
          s.state.requestedDonors,
          s.state.skeletonSpec!.embedding!,
          s.state.seed!,
        );
        const changed =
          JSON.stringify(resolved.map((d) => d.repoId)) !==
          JSON.stringify(s.state.donors?.map((d) => d.repoId));
        s = store.update(sessionId, {
          donors: resolved,
          requestedDonors: undefined,
          ...(changed ? { donorsAnnounced: false } : {}),
        });
      }
      let donors = s.state.donors;
      if (!donors) {
        donors = await this.d.selector.select(
          s.state.skeletonSpec!.embedding!,
          ORGANS,
          s.state.seed!,
        );
        s = store.update(sessionId, { donors });
      }
      if (!s.state.donorsAnnounced) {
        emit({ type: 'donors_selected', donors });
        s = store.update(sessionId, { donorsAnnounced: true });
      }
      if (extractDonors) {
        const specs = [];
        const licenseTexts: Record<string, string | null> = {};
        for (const sel of donors) {
          const { spec, licenseText } = await this.d.donorExtractor.extract(sel, sel.organ);
          specs.push(spec);
          licenseTexts[sel.repoId] = licenseText;
        }
        emit({ type: 'donors_extracted', donorSpecs: specs });
        s = store.update(sessionId, { donorSpecs: specs, licenseTexts }, 'fusion_planning');
      }
    }
    return s;
  }

  /** Drive the session to `complete`, or emit stitch_failed. Never throws. */
  async run(sessionId: string, emit: (e: StitchEvent) => void): Promise<void> {
    const { store } = this.d;
    try {
      store.update(sessionId, { failure: undefined });
      let s = await this.prepare(sessionId, emit);

      if (s.stage === 'fusion_planning') {
        const plan = await this.d.planner.plan(s.state.skeletonSpec!, s.state.donorSpecs!);
        emit({ type: 'plan_ready', fusionPlan: plan });
        s = store.update(sessionId, { plan }, 'code_generation');
      }

      if (s.stage === 'code_generation') {
        const written: StitchedFile[] = [...(s.state.files ?? [])];
        await this.d.generator.generate(s.state.plan!, s.state.donorSpecs!, emit, {
          generatedAt: s.state.generatedAt,
          existing: written,
          onFile: (f) => {
            written.push(f);
            store.update(sessionId, { files: [...written] });
          },
        });
        s = store.update(sessionId, { files: written }, 'credits_generation');
      }

      if (s.stage === 'credits_generation') {
        const files = new Map((s.state.files ?? []).map((f) => [f.path, f]));
        const credits = generateCredits(files, s.state.donorSpecs!, s.state.plan!, {
          skeletonRepo: s.skeletonRepo,
          generatedAt: s.state.generatedAt,
          licenseTexts: s.state.licenseTexts,
        });
        const creditsFile: StitchedFile = {
          path: 'CREDITS.md',
          content: credits,
          organ: 'Legs', // metadata travels with the runtime organ; header says ORGAN: metadata
          donorId: 'stitching-pipeline',
          donorFilePaths: ['internal'],
          license: 'MIT',
        };
        const allFiles = [...files.values(), creditsFile];
        const creatureId = creatureIdFor(s.state.seed!, s.state.donors!);
        store.saveCreature({
          creatureId,
          sessionId,
          skeletonRepo: s.skeletonRepo,
          fusionPlan: s.state.plan!,
          files: allFiles,
          donorSpecs: s.state.donorSpecs!,
          skeletonSpec: s.state.skeletonSpec!,
          createdAt: new Date(),
        });
        s = store.update(sessionId, { files: allFiles }, 'complete', creatureId);
      }

      if (s.stage === 'complete')
        emit({ type: 'stitch_complete', sessionId, creatureId: s.creatureId! });
    } catch (err) {
      const reason = failureReason(err);
      if (reason === 'internal_error')
        this.d.log?.('stitch stage crashed', {
          sessionId,
          error: String(err),
          stack: (err as Error)?.stack,
        });
      store.update(sessionId, { failure: reason });
      emit({ type: 'stitch_failed', reason });
    }
  }
}
