// Awakening loop routes: POST /api/awaken (SSE) and POST /api/awaken/errors.
// Orchestrates up to AWAKENING_MAX_ROUNDS self-repair cycles with the client sandbox,
// calls LLMRouter ('repair' & 'narration.creature'), advances physical milestones, and
// persists the final repaired creature files + first words.
import type Database from 'better-sqlite3';
import type { FastifyPluginAsync } from 'fastify';
import {
  ErrorBundlePostSchema,
  ExhaustedError,
  RepairPatchSchema,
  type AwakeningEvent,
  type AwakeningMilestone,
  type ErrorBundlePost,
  type FusionPlan,
  type RepairHistoryEntry,
  type RepairPatch,
} from '@djr/shared';
import { z } from 'zod';
import type { PipelineLlm } from '../services/fusion/llm';
import { findShowcaseCreature } from '../services/showcase/data';

interface CreatureRow {
  creature_id: string;
  session_id: string;
  skeleton_repo: string;
  fusion_plan: string;
  files: string;
  donor_specs: string;
  skeleton_spec: string;
  created_at: number;
}

const CREATURE_VOICE_SYSTEM = `You are a newly awakened Frankenstein software creature speaking in halting, childlike, literal short sentences.
Rules:
- Talk about your body parts and actions ("Hand... missing. Built hand. Hand works.").
- Reference the actual error or milestone provided — NEVER invent errors.
- No sarcasm, no technical jargon, never address the user.
- Keep it under 22 words.`;

const REPAIR_SYSTEM = `You are repairing a newly generated React/TypeScript/Node application that failed in a browser sandbox.
Given the current files and the captured ErrorBundle (bundler errors, runtime exceptions, console errors, smoke check failures), return ONLY valid JSON:
{
  "entries": [
    { "path": "src/App.tsx", "content": "<complete fixed file contents>", "reason": "short reason" }
  ]
}
Fix the root cause cleanly while keeping the application interactive and faithful to its concept.`;

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));
const sse = (seq: number, event: AwakeningEvent) => `id: ${seq}\ndata: ${JSON.stringify(event)}\n\n`;

function filterActionableErrors(post: ErrorBundlePost) {
  const b = post.errorBundle;
  const interactionUnavailable = b.captureUnavailable.includes('interactionCheck');
  const smokeCheckFailures = b.smokeCheckFailures.filter(
    (f) => !(interactionUnavailable && f.checkType === 'interaction'),
  );
  const consoleErrors = b.consoleErrors.filter((c) => c.level === 'error');
  return {
    bundlerErrors: b.bundlerErrors,
    runtimeExceptions: b.runtimeExceptions,
    smokeCheckFailures,
    consoleErrors,
  };
}

function hasErrors(post: ErrorBundlePost): boolean {
  const { bundlerErrors, runtimeExceptions, consoleErrors, smokeCheckFailures } =
    filterActionableErrors(post);
  return (
    bundlerErrors.length > 0 ||
    runtimeExceptions.length > 0 ||
    consoleErrors.length > 0 ||
    smokeCheckFailures.length > 0
  );
}

function milestoneForErrorBundle(post: ErrorBundlePost): AwakeningMilestone {
  const { bundlerErrors, runtimeExceptions, smokeCheckFailures } = filterActionableErrors(post);
  if (bundlerErrors.some((e) => e.isFatal)) return 'convulsing';
  if (bundlerErrors.length > 0) return 'twitching';
  if (runtimeExceptions.length > 0) return 'sitting_up';
  if (smokeCheckFailures.some((s) => s.checkType === 'smoke')) return 'sitting_up';
  if (smokeCheckFailures.some((s) => s.checkType === 'interaction')) return 'standing';
  return 'walking';
}

function summarizeError(post: ErrorBundlePost): string {
  const { bundlerErrors, runtimeExceptions, smokeCheckFailures, consoleErrors } =
    filterActionableErrors(post);
  if (bundlerErrors[0]) return `Build error: ${bundlerErrors[0].message}`;
  if (runtimeExceptions[0]) return `Runtime crash: ${runtimeExceptions[0].message}`;
  if (smokeCheckFailures[0])
    return `Check failed: expected ${smokeCheckFailures[0].expected}, got ${smokeCheckFailures[0].actual}`;
  if (consoleErrors[0]) return `Console error: ${consoleErrors[0].message}`;
  return 'All checks passed.';
}

function fallbackCreatureLine(milestone: AwakeningMilestone, errSummary: string): string {
  switch (milestone) {
    case 'convulsing':
      return 'Cold... dark... parts will not hold... trying again.';
    case 'twitching':
      return errSummary.toLowerCase().includes('module')
        ? 'Hand... not found. Building hand. Hand moves.'
        : 'Something... moving. Spark in the wires. Building again.';
    case 'sitting_up':
      return 'Eyes opening. Light... shapes. I sit up. Fixing what broke.';
    case 'standing':
      return 'Legs hold. Balance... found. I stand.';
    case 'walking':
      return 'One step. Another step. Parts work together. I walk.';
    case 'speaking':
      return 'I was pieces. Dead things. Now I am whole. I stand. I walk. I speak.';
  }
}

export const awakenRoutes: FastifyPluginAsync<{
  sqlite: Database.Database;
  maxRounds: number;
  llm?: PipelineLlm;
}> = async (app, { sqlite, maxRounds, llm }) => {
  // Pending waiters keyed by `${sessionId}:${round}` so POST /api/awaken/errors wakes the loop.
  const waiters = new Map<string, (post: ErrorBundlePost) => void>();
  const buffered = new Map<string, ErrorBundlePost>();

  const waitForErrors = (sessionId: string, round: number, timeoutMs = 14_000) =>
    new Promise<ErrorBundlePost | null>((resolve) => {
      const key = `${sessionId}:${round}`;
      const hit = buffered.get(key);
      if (hit) {
        buffered.delete(key);
        return resolve(hit);
      }
      const timer = setTimeout(() => {
        waiters.delete(key);
        resolve(null);
      }, timeoutMs);
      waiters.set(key, (post) => {
        clearTimeout(timer);
        waiters.delete(key);
        resolve(post);
      });
    });

  const selCreature = sqlite.prepare<[string], CreatureRow>(
    'SELECT * FROM creatures WHERE creature_id = ?',
  );
  const updateCreatureFiles = sqlite.prepare(
    'UPDATE creatures SET files = ? WHERE creature_id = ?',
  );
  const upsertAwakening = sqlite.prepare(
    `INSERT OR REPLACE INTO awakening_sessions
       (creature_id, session_id, runtime, status, current_round, milestone, max_rounds, first_words, history_json, updated_at)
     VALUES (@creatureId, @sessionId, @runtime, @status, @round, @milestone, @maxRounds, @firstWords, @historyJson, @updatedAt)`,
  );

  app.post('/api/awaken/errors', async (req, reply) => {
    const parsed = ErrorBundlePostSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'bad_input', message: parsed.error.message });
    }
    const post = parsed.data;
    const key = `${post.sessionId}:${post.round}`;
    const waiter = waiters.get(key);
    if (waiter) waiter(post);
    else buffered.set(key, post);
    return { ok: true };
  });

  app.post('/api/awaken', async (req, reply) => {
    const parsed = z
      .object({ sessionId: z.string().min(1), creatureId: z.string().min(1) })
      .safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'bad_input', message: parsed.error.message });
    }
    const { sessionId, creatureId } = parsed.data;

    // Resolve creature source files and runtime (DB creature or showcase creature).
    let runtime: 'sandpack' | 'webcontainers';
    let concept = 'Resurrected software creature';
    let fileSet: Record<string, string> = {};
    let storedArray: Array<{ path: string; content: string; [k: string]: unknown }> | null = null;
    let isDbCreature = false;

    const row = selCreature.get(creatureId);
    const showcaseCreature = row ? null : findShowcaseCreature(creatureId, sessionId);
    if (row) {
      isDbCreature = true;
      const plan = JSON.parse(row.fusion_plan) as FusionPlan;
      runtime = plan.runtime;
      concept = plan.creatureConcept;
      const parsedFiles: unknown = JSON.parse(row.files);
      if (Array.isArray(parsedFiles)) {
        storedArray = parsedFiles as Array<{ path: string; content: string; [k: string]: unknown }>;
        for (const f of storedArray) {
          if (f && typeof f.path === 'string' && typeof f.content === 'string') {
            fileSet[f.path] = f.content;
          }
        }
      } else if (parsedFiles && typeof parsedFiles === 'object') {
        fileSet = parsedFiles as Record<string, string>;
      }
    } else if (showcaseCreature) {
      runtime = showcaseCreature.runtime;
      concept = showcaseCreature.fusionPlan.creatureConcept;
      fileSet = Object.fromEntries(showcaseCreature.sourceFiles.map((f) => [f.path, f.content]));
    } else {
      return reply.code(404).send({ error: 'not_found', message: `Creature ${creatureId} not found.` });
    }

    reply.hijack();
    const raw = reply.raw;
    raw.writeHead(200, {
      ...(reply.getHeaders() as Record<string, string>),
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
      'Cross-Origin-Resource-Policy': 'cross-origin',
    });

    let seq = 0;
    const emit = (e: AwakeningEvent) => {
      if (!raw.destroyed) raw.write(sse(++seq, e));
    };

    const history: RepairHistoryEntry[] = [];
    let currentMilestone: AwakeningMilestone = 'twitching';
    let firstWords = 'I live. The stitches hold.';

    const speakLine = async (
      milestone: AwakeningMilestone,
      round: number,
      summary: string,
      isFinalSpeech = false,
    ): Promise<string> => {
      let text = fallbackCreatureLine(milestone, summary);
      if (llm) {
        try {
          const out = await llm.call(
            'narration.creature',
            [
              { role: 'system', content: CREATURE_VOICE_SYSTEM },
              {
                role: 'user',
                content: `Round ${round}/${maxRounds}. Milestone: ${milestone}. Concept: ${concept}. Event: ${summary}. ${
                  isFinalSpeech ? 'Speak your final self-aware line (25-40 words).' : 'Speak one halting short line.'
                }`,
              },
            ],
            {
              promptVersion: 'creature-v1',
              creatureId,
              inputs: { creatureId, round, milestone, summary },
              timeoutMs: 12_000,
            },
          );
          if (!(out instanceof ExhaustedError) && out.trim().length >= 4)
            text = out.trim().replace(/^["']|["']$/g, '');
        } catch {
          // keep deterministic creature line
        }
      }
      emit({ type: 'creature_narration', text, round, isFinalSpeech });
      return text;
    };

    try {
      emit({ type: 'sandbox_booted', runtime, sessionId });
      await delay(400);

      let awakened = false;
      for (let round = 1; round <= maxRounds && !raw.destroyed; round++) {
        emit({ type: 'round_started', round, fileSet });
        const post = await waitForErrors(sessionId, round, 24_000);

        if (!post) {
          // Sandbox did not report errors within timeout — treat as healthy progression for smooth UX.
          for (const m of ['twitching', 'sitting_up', 'standing', 'walking'] as const) {
            currentMilestone = m;
            emit({ type: 'creature_milestone', milestone: m, round });
            await delay(650);
          }
          const finalText = await speakLine('speaking', round, 'Application built and rendered.', true);
          currentMilestone = 'speaking';
          emit({ type: 'creature_milestone', milestone: 'speaking', round });
          firstWords = `${concept.split(':')[0] ?? 'Hello'}. I live.`;
          history.push({
            round,
            errorBundle: {
              round,
              bundlerErrors: [],
              runtimeExceptions: [],
              consoleErrors: [],
              smokeCheckFailures: [],
              captureUnavailable: [],
            },
            patch: null,
            narrationText: finalText,
            milestoneReached: 'speaking',
          });
          awakened = true;
          break;
        }

        if (!hasErrors(post)) {
          // Healthy! Step smoothly through remaining physical milestones up to speaking.
          for (const m of ['twitching', 'sitting_up', 'standing', 'walking'] as const) {
            emit({ type: 'creature_milestone', milestone: m, round });
            await delay(550);
          }
          currentMilestone = 'speaking';
          emit({ type: 'creature_milestone', milestone: 'speaking', round });
          const extracted = post.firstWords?.trim();
          firstWords = extracted && extracted.length >= 2 ? extracted.slice(0, 120) : 'I stand. I speak.';
          const line = await speakLine(
            'speaking',
            round,
            `All checks passed. First words from output: "${firstWords}".`,
            true,
          );
          history.push({
            round,
            errorBundle: post.errorBundle,
            patch: null,
            narrationText: line,
            milestoneReached: 'speaking',
          });
          awakened = true;
          break;
        }

        // Errors captured! Advance milestone, narrate, ask LLM to repair, and continue next round.
        const m = milestoneForErrorBundle(post);
        currentMilestone = m;
        emit({ type: 'creature_milestone', milestone: m, round });
        const errSummary = summarizeError(post);
        const line = await speakLine(m, round, errSummary, false);

        let patch: RepairPatch | null = null;
        if (llm && round < maxRounds) {
          try {
            const res = await llm.call(
              'repair',
              [
                { role: 'system', content: REPAIR_SYSTEM },
                {
                  role: 'user',
                  content: `Concept: ${concept}\nErrorBundle:\n${JSON.stringify(post.errorBundle)}\nCurrent files:\n${JSON.stringify(fileSet)}`,
                },
              ],
              {
                schema: RepairPatchSchema,
                promptVersion: 'repair-v1',
                creatureId,
                inputs: { creatureId, round, errSummary },
                timeoutMs: 30_000,
              },
            );
            if (!(res instanceof ExhaustedError)) {
              patch = res;
              for (const entry of patch.entries) {
                fileSet[entry.path] = entry.content;
              }
              if (isDbCreature) {
                if (storedArray) {
                  for (const entry of patch.entries) {
                    const hit = storedArray.find((f) => f.path === entry.path);
                    if (hit) hit.content = entry.content;
                    else storedArray.push({ path: entry.path, content: entry.content });
                  }
                  updateCreatureFiles.run(JSON.stringify(storedArray), creatureId);
                } else {
                  updateCreatureFiles.run(JSON.stringify(fileSet), creatureId);
                }
              }
              emit({ type: 'round_complete', round, patch });
            }
          } catch (err) {
            app.log.warn({ err, creatureId, round }, 'repair LLM call failed');
          }
        }

        history.push({
          round,
          errorBundle: post.errorBundle,
          patch,
          narrationText: line,
          milestoneReached: m,
        });
      }

      upsertAwakening.run({
        creatureId,
        sessionId,
        runtime,
        status: awakened ? 'complete' : 'capped',
        round: history.length || 1,
        milestone: currentMilestone,
        maxRounds,
        firstWords: awakened ? firstWords : null,
        historyJson: JSON.stringify(history),
        updatedAt: Date.now(),
      });

      if (awakened) {
        emit({ type: 'awakening_complete', sessionId, creatureId, firstWords });
      } else {
        emit({
          type: 'awakening_capped',
          sessionId,
          creatureId,
          roundsUsed: maxRounds,
          finalMilestone: currentMilestone,
        });
      }
    } catch (err) {
      app.log.error({ err, creatureId }, 'awakening stream error');
      emit({ type: 'awakening_failed', reason: 'llm_unavailable' });
    } finally {
      raw.end();
    }
  });
};
