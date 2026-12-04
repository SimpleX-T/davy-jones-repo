// Mock transport: serves fixtures through the Api interface with realistic latency.
// `?mockSpeed=10` (or window.__DJR_MOCK_SPEED) speeds every delay up, for tests.
import {
  AwakeningEventSchema,
  CreatureDataSchema,
  DiagnosisSchema,
  NarrationEventSchema,
  StitchEventSchema,
  DIAGNOSIS_KEY,
  ORGANS,
  type AwakeningEvent,
  type DonorAssignment,
  type Organ,
  type StitchEvent,
} from '@djr/shared';
import { ApiError, type Api, type LabSession, type RerollResult, type WreckResult } from '../api';
import { drawEpitaphCard } from './epitaph';
import { buildCreatureZip, slugify } from '../zip';
import { awakeningScript, fixtureCreature, FIXTURE_CREATURE_ID } from './creature';
import { diagnosisFor, DONOR_POOL, SKELETON_REPO, stitchScript } from './lab';
import { findWreck, narrationEvents, WRECK_FIXTURES } from './wrecks';

function speed(): number {
  if (typeof window === 'undefined') return 1000;
  const w = window as unknown as { __DJR_MOCK_SPEED?: number };
  const q = Number(new URLSearchParams(window.location.search).get('mockSpeed'));
  return w.__DJR_MOCK_SPEED ?? (q > 0 ? q : 1);
}

function delay(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(resolve, ms / speed());
    signal?.addEventListener('abort', () => {
      clearTimeout(t);
      reject(new DOMException('aborted', 'AbortError'));
    });
  });
}

interface MockSession {
  donors: Map<Organ, DonorAssignment>;
  cursor: Map<Organ, number>;
  attachments: Organ[];
  replay: StitchEvent[];
}

const sessions = new Map<string, MockSession>();

function session(sessionId: string, missing: Organ[] = []): MockSession {
  let s = sessions.get(sessionId);
  if (!s) {
    s = { donors: new Map(), cursor: new Map(), attachments: [], replay: [] };
    for (const organ of missing) {
      const pick = DONOR_POOL[organ]?.[0];
      if (pick) {
        s.donors.set(organ, pick);
        s.cursor.set(organ, 0);
      }
    }
    sessions.set(sessionId, s);
  }
  return s;
}

export const mockApi: Api = {
  async showcase() {
    await delay(250);
    return WRECK_FIXTURES.map(({ owner, repo }) => ({ owner, repo }));
  },

  async wreck(owner, repo): Promise<WreckResult> {
    await delay(500);
    const w = findWreck(owner, repo);
    if (!w) {
      return {
        kind: 'not-dead',
        message: "That ship's still sailing, or it never existed. Bring me something dead.",
      };
    }
    return { kind: 'dead', autopsy: w.autopsy, traits: w.traits, owned: w.owned };
  },

  async *narration(req, signal) {
    const [owner = '', repo = ''] = req.repoId.split('/');
    const w = findWreck(owner, repo);
    await delay(400, signal);
    if (!w) {
      yield NarrationEventSchema.parse({
        type: 'error',
        message: 'unknown wreck',
        fallback: `${req.autopsy.seaMetaphor}.`,
      });
      return;
    }
    for (const e of narrationEvents(w)) {
      await delay(180, signal);
      yield NarrationEventSchema.parse(e);
    }
  },

  async diagnosis(req) {
    await delay(1400);
    return DiagnosisSchema.parse(diagnosisFor(req.repoId, req.lastCommitSha));
  },

  async labSession(sessionId, init): Promise<LabSession> {
    await delay(300);
    // A restored link has no init: fall back to the fixture skeleton and its diagnosis.
    const repoId = init?.repoId ?? SKELETON_REPO;
    const missing =
      init?.missing ??
      ORGANS.filter((o) => diagnosisFor(repoId, 'x')[DIAGNOSIS_KEY[o]].status !== 'present');
    const s = session(sessionId, missing);
    const [owner = '', repo = ''] = repoId.split('/');
    const w = findWreck(owner, repo);
    return {
      sessionId,
      autopsy: w?.autopsy,
      characterTraits: w?.traits ?? null,
      donors: [...s.donors.values()],
      attachments: s.attachments,
    };
  },

  async reroll(sessionId, organ): Promise<RerollResult> {
    await delay(500);
    const s = session(sessionId);
    const pool = DONOR_POOL[organ] ?? [];
    const next = (s.cursor.get(organ) ?? 0) + 1;
    const donor = pool[next];
    if (!donor) return { kind: 'exhausted' };
    s.cursor.set(organ, next);
    s.donors.set(organ, donor);
    return { kind: 'ok', donor };
  },

  async *stitch(req, signal, lastEventId) {
    const s = session(req.sessionId);
    // Organs donated by someone other than the skeleton are the ones stitched on.
    const organs = (req.donors ?? [])
      .filter((d) => d.repoId !== req.skeletonRepo)
      .map((d) => d.organ);
    s.attachments = organs;
    if (!s.replay.length)
      s.replay = stitchScript(req.sessionId, FIXTURE_CREATURE_ID, organs, s.donors);
    // Reconnect: replay everything after the last id the client saw (Req 7.8).
    const from = lastEventId ? Number(lastEventId) + 1 : 0;
    await delay(600, signal);
    for (let i = from; i < s.replay.length; i++) {
      const e = s.replay[i]!;
      await delay(
        e.type === 'file_started' ? 260 : e.type === 'organ_attached' ? 520 : 380,
        signal,
      );
      yield { event: StitchEventSchema.parse(e), id: String(i) };
    }
  },

  async *awaken(req, signal, lastEventId) {
    const script: AwakeningEvent[] = awakeningScript(req.sessionId, req.creatureId);
    const from = lastEventId ? Number(lastEventId) + 1 : 0;
    await delay(800, signal);
    for (let i = from; i < script.length; i++) {
      const e = script[i]!;
      const wait =
        e.type === 'creature_narration'
          ? 900 + e.text.length * 45
          : e.type === 'creature_milestone'
            ? 2600
            : e.type === 'round_started'
              ? 900
              : 500;
      await delay(wait, signal);
      yield { event: AwakeningEventSchema.parse(e), id: String(i) };
    }
  },

  async postErrors() {
    await delay(100);
  },

  async creature(creatureId) {
    await delay(400);
    const s = [...sessions.values()].find((x) => x.donors.size);
    const donors = s ? [...s.donors.values()] : undefined;
    return CreatureDataSchema.parse(fixtureCreature(creatureId, donors));
  },

  async creatureZip(creatureId) {
    await delay(500);
    return buildCreatureZip(await mockApi.creature(creatureId));
  },

  async push(_creatureId, req) {
    await delay(1200);
    return { repoUrl: `https://github.com/mock-harbour/${slugify(req.repoName)}` };
  },

  // ?mockFail=bury|burn|wreath makes that call fail like a GitHub error would.
  async bury(req) {
    await delay(1400);
    failIfAsked('bury');
    return {
      success: true,
      commitSha: 'b0a710ad' + req.repoId.length.toString(16).padStart(8, '0'),
      tombstoneUrl: `https://github.com/${req.repoId}/blob/HEAD/TOMBSTONE.md`,
    };
  },
  async burn(req) {
    await delay(1400);
    if (req.typedConfirmation !== req.repoId)
      throw new ApiError(
        422,
        'CONFIRMATION_MISMATCH',
        'The typed name does not match the repository.',
      );
    failIfAsked('burn');
    return { success: true };
  },
  async wreath(req) {
    await delay(1200);
    failIfAsked('wreath');
    const [owner = '', repo = ''] = req.repoId.split('/');
    const w = findWreck(owner, repo);
    if (!w) throw new ApiError(404, 'NOT_FOUND', `No wreck ${req.repoId}`);
    return {
      cardUrl: await drawEpitaphCard(w.autopsy),
      shareUrl: `${window.location.origin}/epitaph/${owner}/${repo}`,
    };
  },
};

function failIfAsked(call: string): void {
  if (new URLSearchParams(window.location.search).get('mockFail') === call)
    throw new ApiError(
      502,
      'GITHUB_ERROR',
      'GitHub refused: Resource not accessible by integration',
    );
}
