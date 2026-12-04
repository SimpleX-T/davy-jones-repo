// Lab routes: POST /api/diagnosis, GET /api/session/:id, POST /api/session/:id/attach,
// POST /api/lab/reroll. Bridges the 3D Laboratory UI with the StitchingService donor pool.
import type Database from 'better-sqlite3';
import type { FastifyPluginAsync } from 'fastify';
import {
  DIAGNOSIS_KEY,
  DiagnosisSchema,
  ExhaustedError,
  mapTraitsFromAutopsy,
  ORGANS,
  OrganSchema,
  type Autopsy,
  type CharacterTraits,
  type Diagnosis,
  type DonorAssignment,
  type DonorMeta,
  type Organ,
} from '@djr/shared';
import { z } from 'zod';
import { repoHash } from '../lib/hash';
import type { PipelineLlm } from '../services/fusion/llm';
import { loadDonorPool } from '../services/fusion/donors';
import type { StitchService } from '../services/fusion/service';
import { findShowcaseEntry } from '../services/showcase/data';
import type { WreckService } from '../services/autopsy';

interface LabSessionRow {
  session_id: string;
  repo_id: string;
  autopsy_json: string;
  traits_json: string | null;
  diagnosis_json: string | null;
  donors_json: string;
  attachments_json: string;
  updated_at: number;
}

const DIAGNOSIS_SYSTEM = `You are a gothic software surgeon diagnosing a dead repository (skeleton) for a Frankenstein revival.
Evaluate all 7 organs:
- face: User interface
- brain: Core logic / intelligence
- heart: Persistence / state
- arms: Integrations / external APIs
- legs: Runtime / deployability
- voice: Output channel (audio, notifications, text generation)
- eyes: Input / perception (camera, file input, sensors, parsing)

Mark 2-3 organs as "present" (what the skeleton actually has) and 4-5 organs as "absent" or "broken" (so the lab has exciting donor limbs to stitch on).
Respond ONLY with valid JSON matching:
{
  "face":  { "status": "present"|"absent"|"broken", "rationale": "short 1-sentence reason" },
  "brain": { "status": "present"|"absent"|"broken", "rationale": "..." },
  "heart": { "status": "present"|"absent"|"broken", "rationale": "..." },
  "arms":  { "status": "present"|"absent"|"broken", "rationale": "..." },
  "legs":  { "status": "present"|"absent"|"broken", "rationale": "..." },
  "voice": { "status": "present"|"absent"|"broken", "rationale": "..." },
  "eyes":  { "status": "present"|"absent"|"broken", "rationale": "..." }
}`;

const LlmDiagnosisBodySchema = z.object({
  face: z.object({ status: z.enum(['present', 'absent', 'broken']), rationale: z.string() }),
  brain: z.object({ status: z.enum(['present', 'absent', 'broken']), rationale: z.string() }),
  heart: z.object({ status: z.enum(['present', 'absent', 'broken']), rationale: z.string() }),
  arms: z.object({ status: z.enum(['present', 'absent', 'broken']), rationale: z.string() }),
  legs: z.object({ status: z.enum(['present', 'absent', 'broken']), rationale: z.string() }),
  voice: z.object({ status: z.enum(['present', 'absent', 'broken']), rationale: z.string() }),
  eyes: z.object({ status: z.enum(['present', 'absent', 'broken']), rationale: z.string() }),
});

function deterministicDiagnosis(repoId: string, lastCommitSha: string): Diagnosis {
  const isStartup = repoId.startsWith('startup/');
  return {
    repoId,
    lastCommitSha,
    face: isStartup
      ? { status: 'absent', rationale: 'Only a pitch deck remains; no living interface survived.' }
      : { status: 'absent', rationale: 'No modern interactive front-end survived the wreck.' },
    brain: {
      status: 'present',
      rationale: isStartup
        ? 'The core product concept still flickers in the ledger.'
        : 'Core algorithmic spine is salvageable from the wreck.',
    },
    heart: { status: 'absent', rationale: 'No state or persistence layer beats inside the hull.' },
    arms: { status: 'broken', rationale: 'External integrations rotted when upstream APIs shifted.' },
    legs: { status: 'present', rationale: 'Lightweight enough to stand on a fresh browser runtime.' },
    voice: { status: 'absent', rationale: 'Silent to the world — no audio, speech, or broadcast channel.' },
    eyes: { status: 'broken', rationale: 'Cannot parse or perceive fresh inputs without donor sensors.' },
  };
}

function guessLanguage(summary: string, repoId: string): string {
  const s = `${summary} ${repoId}`.toLowerCase();
  if (s.includes('typescript') || s.includes('tsx')) return 'TypeScript';
  if (s.includes('python') || s.includes('py')) return 'Python';
  if (s.includes('rust') || s.includes('cargo')) return 'Rust';
  if (s.includes('go ') || s.includes('golang')) return 'Go';
  if (s.includes('ruby')) return 'Ruby';
  if (s.includes('c++') || s.includes('cpp')) return 'C++';
  return 'JavaScript';
}

function donorMetaToAssignment(meta: DonorMeta): DonorAssignment {
  const hash = repoHash(meta.repoId, meta.organ);
  const lang = guessLanguage(meta.summary, meta.repoId);
  const year = 2016 + (parseInt(hash.slice(0, 2), 16) % 7);
  const syntheticAutopsy: Autopsy = {
    repoId: meta.repoId,
    lastCommitSha: hash,
    hash,
    cause: 'LoneSailor',
    contributingFactors: [],
    seaMetaphor: 'Starved alone at the wheel',
    evidence: [],
    dates: {
      created: `${year - 2}-03-14T00:00:00.000Z`,
      lastPush: `${year}-09-21T00:00:00.000Z`,
      lastCommit: `${year}-09-21T00:00:00.000Z`,
    },
    confidence: 'high',
  };
  return {
    organ: meta.organ,
    repoId: meta.repoId,
    repoName: meta.repoId.split('/')[1] ?? meta.repoId,
    primaryLanguage: lang,
    lastCommitYear: year,
    spdxLicense: meta.license,
    semanticDistance: Math.min(1, Math.max(0.05, Number((meta.cosineDistance / 2).toFixed(2)))),
    characterTraits: mapTraitsFromAutopsy({
      autopsy: syntheticAutopsy,
      language: lang,
      stars: 120 + (parseInt(hash.slice(2, 4), 16) % 800),
      contributors: 2 + (parseInt(hash.slice(4, 6), 16) % 12),
    }),
  };
}

function pickPoolDonors(skeletonRepo: string, exclude: Set<string> = new Set()): DonorAssignment[] {
  let pool: ReturnType<typeof loadDonorPool> = [];
  try {
    pool = loadDonorPool();
  } catch {
    pool = [];
  }
  const seed = parseInt(repoHash(skeletonRepo, 'donors').slice(0, 8), 16);
  const usedRepos = new Set<string>([skeletonRepo.toLowerCase(), ...exclude]);
  const out: DonorAssignment[] = [];

  for (const organ of ORGANS) {
    const candidates = pool.filter(
      (e) => e.capability === organ && !usedRepos.has(e.repo.toLowerCase()),
    );
    const chosen = candidates.length
      ? candidates[(seed + ORGANS.indexOf(organ) * 7) % candidates.length]!
      : null;
    if (chosen) {
      usedRepos.add(chosen.repo.toLowerCase());
      out.push(
        donorMetaToAssignment({
          organ,
          repoId: chosen.repo,
          license: chosen.license,
          cosineDistance: 1.5 + ((seed + out.length * 13) % 42) / 100,
          summary: chosen.summary,
        }),
      );
    } else {
      const fallbackRepo = `djr-morgue/${organ.toLowerCase()}-graft`;
      out.push(
        donorMetaToAssignment({
          organ,
          repoId: fallbackRepo,
          license: 'MIT',
          cosineDistance: 1.72,
          summary: `Salvaged ${organ} module`,
        }),
      );
    }
  }
  return out;
}

export const labRoutes: FastifyPluginAsync<{
  sqlite: Database.Database;
  stitch: StitchService;
  wrecks: WreckService;
  llm?: PipelineLlm;
}> = async (app, { sqlite, stitch, wrecks, llm }) => {
  const getSession = sqlite.prepare<[string], LabSessionRow>(
    'SELECT * FROM lab_sessions WHERE session_id = ?',
  );
  const upsertSession = sqlite.prepare(
    `INSERT OR REPLACE INTO lab_sessions
       (session_id, repo_id, autopsy_json, traits_json, diagnosis_json, donors_json, attachments_json, updated_at)
     VALUES (@sessionId, @repoId, @autopsyJson, @traitsJson, @diagnosisJson, @donorsJson, @attachmentsJson, @updatedAt)`,
  );

  async function resolveAutopsyAndTraits(repoId: string): Promise<{
    autopsy: Autopsy;
    traits: CharacterTraits;
  }> {
    const showcase = findShowcaseEntry(repoId);
    if (showcase) return { autopsy: showcase.autopsy, traits: showcase.traits };
    try {
      const r = await wrecks.autopsy(repoId);
      if ('cause' in r) {
        return { autopsy: r, traits: mapTraitsFromAutopsy({ autopsy: r }) };
      }
    } catch {
      // fall through to minimal autopsy record
    }
    const hash = repoHash(repoId, 'lab');
    const fallback: Autopsy = {
      repoId,
      lastCommitSha: hash,
      hash,
      cause: 'Storm',
      contributingFactors: [],
      seaMetaphor: 'Sunk in a storm before landfall',
      evidence: [{ label: 'Repository', value: repoId, sourceUrl: `https://github.com/${repoId}` }],
      dates: {
        created: '2018-01-01T00:00:00.000Z',
        lastPush: '2021-01-01T00:00:00.000Z',
        lastCommit: '2021-01-01T00:00:00.000Z',
      },
      confidence: 'medium',
    };
    return { autopsy: fallback, traits: mapTraitsFromAutopsy({ autopsy: fallback }) };
  }

  app.post('/api/diagnosis', async (req, reply) => {
    const body = z
      .object({
        sessionId: z.string().min(1),
        repoId: z.string().min(1),
        lastCommitSha: z.string().min(1),
      })
      .safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'bad_input', message: body.error.message });

    const { sessionId, repoId, lastCommitSha } = body.data;
    const existing = getSession.get(sessionId);
    if (existing?.diagnosis_json) {
      const parsed = DiagnosisSchema.safeParse(JSON.parse(existing.diagnosis_json));
      if (parsed.success) return parsed.data;
    }

    const { autopsy, traits } = await resolveAutopsyAndTraits(repoId);
    let diagnosis: Diagnosis = deterministicDiagnosis(repoId, lastCommitSha);

    if (llm) {
      try {
        const res = await llm.call(
          'diagnosis',
          [
            { role: 'system', content: DIAGNOSIS_SYSTEM },
            {
              role: 'user',
              content: `Diagnose this dead project:\n${JSON.stringify({
                repoId: autopsy.repoId,
                cause: autopsy.cause,
                seaMetaphor: autopsy.seaMetaphor,
                evidence: autopsy.evidence.map(({ label, value }) => ({ label, value })),
              })}`,
            },
          ],
          {
            schema: LlmDiagnosisBodySchema,
            promptVersion: 'diagnosis-v1',
            repoId,
            lastCommitSha,
            inputs: { repoId, lastCommitSha },
            timeoutMs: 25_000,
          },
        );
        if (!(res instanceof ExhaustedError)) {
          diagnosis = { repoId, lastCommitSha, ...res };
        }
      } catch (err) {
        app.log.warn({ err, repoId }, 'diagnosis LLM failed; using deterministic diagnosis');
      }
    }

    // Pre-select donors so GET /api/session/:id is immediate and consistent.
    let donors: DonorAssignment[] = [];
    if (existing?.donors_json) {
      try {
        donors = JSON.parse(existing.donors_json) as DonorAssignment[];
      } catch {
        donors = [];
      }
    }
    if (!donors.length) {
      if (!repoId.startsWith('startup/')) {
        try {
          const sel = await stitch.select(sessionId, repoId);
          donors = sel.donors.map(donorMetaToAssignment);
        } catch {
          donors = pickPoolDonors(repoId);
        }
      } else {
        donors = pickPoolDonors(repoId);
      }
    }

    upsertSession.run({
      sessionId,
      repoId,
      autopsyJson: JSON.stringify(autopsy),
      traitsJson: JSON.stringify(traits),
      diagnosisJson: JSON.stringify(diagnosis),
      donorsJson: JSON.stringify(donors),
      attachmentsJson: existing?.attachments_json ?? '[]',
      updatedAt: Date.now(),
    });

    return diagnosis;
  });

  app.get<{ Params: { id: string } }>('/api/session/:id', async (req, reply) => {
    const row = getSession.get(req.params.id);
    if (!row) {
      return reply
        .code(404)
        .send({ error: 'not_found', message: `No lab session found for ${req.params.id}.` });
    }
    let donors = JSON.parse(row.donors_json) as DonorAssignment[];
    if (!donors.length) {
      donors = pickPoolDonors(row.repo_id);
      upsertSession.run({
        sessionId: row.session_id,
        repoId: row.repo_id,
        autopsyJson: row.autopsy_json,
        traitsJson: row.traits_json,
        diagnosisJson: row.diagnosis_json,
        donorsJson: JSON.stringify(donors),
        attachmentsJson: row.attachments_json,
        updatedAt: Date.now(),
      });
    }
    return {
      sessionId: row.session_id,
      autopsy: JSON.parse(row.autopsy_json) as Autopsy,
      characterTraits: row.traits_json ? (JSON.parse(row.traits_json) as CharacterTraits) : null,
      donors,
      attachments: JSON.parse(row.attachments_json) as Organ[],
    };
  });

  app.post<{ Params: { id: string } }>('/api/session/:id/attach', async (req, reply) => {
    const body = z.object({ organ: OrganSchema }).safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'bad_input', message: body.error.message });
    const row = getSession.get(req.params.id);
    if (!row) return reply.code(404).send({ error: 'not_found', message: 'Session not found.' });
    const attachments = new Set(JSON.parse(row.attachments_json) as Organ[]);
    attachments.add(body.data.organ);
    upsertSession.run({
      sessionId: row.session_id,
      repoId: row.repo_id,
      autopsyJson: row.autopsy_json,
      traitsJson: row.traits_json,
      diagnosisJson: row.diagnosis_json,
      donorsJson: row.donors_json,
      attachmentsJson: JSON.stringify([...attachments]),
      updatedAt: Date.now(),
    });
    return { ok: true, attachments: [...attachments] };
  });

  app.post('/api/lab/reroll', async (req, reply) => {
    const body = z.object({ sessionId: z.string().min(1), organ: OrganSchema }).safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'bad_input', message: body.error.message });
    const { sessionId, organ } = body.data;
    const row = getSession.get(sessionId);
    if (!row) return reply.code(404).send({ error: 'not_found', message: 'Lab session not found.' });

    const currentDonors = JSON.parse(row.donors_json) as DonorAssignment[];
    let nextDonor: DonorAssignment | null = null;

    // Try StitchService reroll first if a stitch session exists.
    try {
      const r = stitch.reroll(sessionId, organ);
      nextDonor = donorMetaToAssignment(r.donor);
    } catch {
      const used = new Set(currentDonors.map((d) => d.repoId.toLowerCase()));
      let pool: ReturnType<typeof loadDonorPool> = [];
      try {
        pool = loadDonorPool();
      } catch {
        pool = [];
      }
      const alt = pool.find(
        (e) => e.capability === organ && !used.has(e.repo.toLowerCase()),
      );
      if (alt) {
        nextDonor = donorMetaToAssignment({
          organ,
          repoId: alt.repo,
          license: alt.license,
          cosineDistance: 1.68,
          summary: alt.summary,
        });
      }
    }

    if (!nextDonor) {
      return reply.code(409).send({ error: 'exhausted', message: `No other ${organ} donors left in the morgue.` });
    }

    const updated = currentDonors.map((d) => (d.organ === organ ? nextDonor! : d));
    if (!updated.some((d) => d.organ === organ)) updated.push(nextDonor);
    upsertSession.run({
      sessionId: row.session_id,
      repoId: row.repo_id,
      autopsyJson: row.autopsy_json,
      traitsJson: row.traits_json,
      diagnosisJson: row.diagnosis_json,
      donorsJson: JSON.stringify(updated),
      attachmentsJson: row.attachments_json,
      updatedAt: Date.now(),
    });
    return { donor: nextDonor };
  });

  // Helper route so Act III can also trigger a fast fallback creature if live stitch fails or for startups.
  app.post('/api/lab/synthesize-startup', async (req, reply) => {
    const body = z
      .object({
        sessionId: z.string().min(1),
        repoId: z.string().min(1),
      })
      .safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'bad_input', message: body.error.message });
    const row = getSession.get(body.data.sessionId);
    const diag = row?.diagnosis_json ? (JSON.parse(row.diagnosis_json) as Diagnosis) : null;
    const missing = diag ? ORGANS.filter((o) => diag[DIAGNOSIS_KEY[o]].status !== 'present') : ORGANS;
    return { ok: true, missing };
  });
};
