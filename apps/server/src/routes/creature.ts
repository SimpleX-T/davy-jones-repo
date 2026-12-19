// Creature routes: GET /api/creature/:id, GET /api/creature/:id/zip, POST /api/creature/:id/push.
import type Database from 'better-sqlite3';
import type { FastifyPluginAsync } from 'fastify';
import {
  mapTraitsFromAutopsy,
  type Autopsy,
  type AwakeningMilestone,
  type CharacterTraits,
  type CreatureData,
  type DonorAssignment,
  type DonorSpec,
  type FusionPlan,
  type GeneratedFile,
  type Organ,
  type RepairHistoryEntry,
} from '@djr/shared';
import { z } from 'zod';
import { repoHash } from '../lib/hash';
import { buildZip } from '../lib/zip';
import { hasScope, type SessionStore } from '../services/auth/session';
import { findShowcaseCreature, findShowcaseEntry } from '../services/showcase/data';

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

interface LabRow {
  autopsy_json: string;
  traits_json: string | null;
  donors_json: string;
}

interface AwakeningRow {
  status: 'active' | 'complete' | 'capped' | 'failed';
  current_round: number;
  milestone: AwakeningMilestone | null;
  max_rounds: number;
  history_json: string;
}

interface StoredStitchedFile {
  path: string;
  content: string;
  organ?: Organ;
  donorId?: string;
  donorFilePaths?: string[];
  license?: string;
}

function buildGeneratedFiles(
  raw: unknown,
  plan: FusionPlan,
  donorSpecs: DonorSpec[],
): GeneratedFile[] {
  const licenseByRepo = new Map(donorSpecs.map((d) => [d.repoId, d.license]));
  const planByPath = new Map(plan.files.map((f) => [f.path, f]));

  const entries: StoredStitchedFile[] = Array.isArray(raw)
    ? (raw as StoredStitchedFile[]).filter(
        (f): f is StoredStitchedFile => Boolean(f && typeof f.path === 'string' && typeof f.content === 'string'),
      )
    : raw && typeof raw === 'object'
      ? Object.entries(raw as Record<string, unknown>)
          .filter(([, v]) => typeof v === 'string')
          .map(([path, content]) => ({ path, content: content as string }))
      : [];

  return entries.map((item) => {
    const pf = planByPath.get(item.path);
    const primaryOrgan: Organ = item.organ ?? pf?.organ ?? 'Brain';
    const donorRepo = item.donorId ?? pf?.donorId ?? donorSpecs[0]?.repoId ?? 'skeleton';
    const donorFilePath = item.donorFilePaths?.[0] ?? pf?.donorFilePaths[0] ?? item.path;
    const spdxLicense = item.license ?? licenseByRepo.get(donorRepo) ?? 'MIT';
    const lineCount = Math.max(1, item.content.split('\n').length);

    return {
      path: item.path,
      content: item.content,
      primaryOrgan,
      provenanceRegions: [
        {
          startLine: 1,
          endLine: lineCount,
          organ: primaryOrgan,
          donorRepo,
          donorFilePath,
          spdxLicense,
        },
      ],
    };
  });
}

function buildReadme(c: CreatureData): string {
  const donorLines = c.donors
    .map((d) => `- **${d.organ}**: \`${d.repoId}\` (${d.spdxLicense})`)
    .join('\n');
  return `# ${c.creatureId}

> *Resurrected from \`${c.autopsy.repoId}\` in Davy Jones' Repo.*

## Concept
${c.fusionPlan.creatureConcept}

## Origin Autopsy
- **Cause of death:** ${c.autopsy.cause} — *${c.autopsy.seaMetaphor}*
- **Runtime:** ${c.runtime}

## Donor Organs
${donorLines || '- Harvested in the Frankenstein lab'}

## Getting Started
\`\`\`bash
npm install
npm run dev
\`\`\`
`;
}

function buildCredits(c: CreatureData): string {
  const rows = c.donors
    .map((d) => `| ${d.organ} | \`${d.repoId}\` | ${d.spdxLicense} | ${Math.round(d.semanticDistance * 100)}% |`)
    .join('\n');
  return `# CREDITS

Every organ stitched into this creature came from a permissively licensed open-source repository.

| Organ | Donor Repository | License | Semantic Distance |
| --- | --- | --- | --- |
${rows}
`;
}

export const creatureRoutes: FastifyPluginAsync<{
  sqlite: Database.Database;
  sessions: SessionStore;
}> = async (app, { sqlite, sessions }) => {
  const selCreature = sqlite.prepare<[string], CreatureRow>(
    'SELECT * FROM creatures WHERE creature_id = ?',
  );
  const selLab = sqlite.prepare<[string], LabRow>(
    'SELECT autopsy_json, traits_json, donors_json FROM lab_sessions WHERE session_id = ?',
  );
  const selAwakening = sqlite.prepare<[string], AwakeningRow>(
    'SELECT status, current_round, milestone, max_rounds, history_json FROM awakening_sessions WHERE creature_id = ?',
  );

  function loadCreature(creatureId: string): CreatureData | null {
    const showcaseCreature = findShowcaseCreature(creatureId);
    if (showcaseCreature) return showcaseCreature;

    const row = selCreature.get(creatureId);
    if (!row) return null;

    const fusionPlan = JSON.parse(row.fusion_plan) as FusionPlan;
    const rawFiles: unknown = JSON.parse(row.files);
    const donorSpecs = JSON.parse(row.donor_specs) as DonorSpec[];
    const lab = selLab.get(row.session_id);
    const aw = selAwakening.get(creatureId);

    const showcase = findShowcaseEntry(row.skeleton_repo);
    const fallbackHash = repoHash(row.skeleton_repo, row.creature_id);
    const autopsy: Autopsy = lab
      ? (JSON.parse(lab.autopsy_json) as Autopsy)
      : (showcase?.autopsy ?? {
          repoId: row.skeleton_repo,
          lastCommitSha: fallbackHash,
          hash: fallbackHash,
          cause: 'Storm',
          contributingFactors: [],
          seaMetaphor: 'Sunk in a storm before landfall',
          evidence: [],
          dates: {
            created: '2018-01-01T00:00:00.000Z',
            lastPush: '2021-01-01T00:00:00.000Z',
            lastCommit: '2021-01-01T00:00:00.000Z',
          },
          confidence: 'medium',
        });

    const characterTraits: CharacterTraits = lab?.traits_json
      ? (JSON.parse(lab.traits_json) as CharacterTraits)
      : (showcase?.traits ?? mapTraitsFromAutopsy({ autopsy }));

    const donors: DonorAssignment[] = lab
      ? (JSON.parse(lab.donors_json) as DonorAssignment[])
      : donorSpecs.map((d) => ({
          organ: d.organ,
          repoId: d.repoId,
          repoName: d.repoId.split('/')[1] ?? d.repoId,
          primaryLanguage: 'JavaScript',
          lastCommitYear: 2020,
          spdxLicense: d.license,
          semanticDistance: 0.85,
          characterTraits: mapTraitsFromAutopsy({
            autopsy: { ...autopsy, repoId: d.repoId, hash: repoHash(d.repoId, d.organ) },
          }),
        }));

    return {
      creatureId: row.creature_id,
      sessionId: row.session_id,
      fusionPlan,
      sourceFiles: buildGeneratedFiles(rawFiles, fusionPlan, donorSpecs),
      runtime: fusionPlan.runtime,
      characterTraits,
      donors,
      autopsy,
      awakeningSession: {
        sessionId: row.session_id,
        creatureId: row.creature_id,
        runtime: fusionPlan.runtime,
        currentRound: aw?.current_round ?? 1,
        currentMilestone: aw?.milestone ?? 'speaking',
        maxRounds: aw?.max_rounds ?? 5,
        status: aw?.status ?? 'complete',
        repairHistory: aw ? (JSON.parse(aw.history_json) as RepairHistoryEntry[]) : [],
      },
    };
  }

  app.get<{ Params: { id: string } }>('/api/creature/:id', async (req, reply) => {
    const c = loadCreature(req.params.id);
    if (!c) return reply.code(404).send({ error: 'not_found', message: 'Creature not found.' });
    return c;
  });

  app.get<{ Params: { id: string } }>('/api/creature/:id/zip', async (req, reply) => {
    const c = loadCreature(req.params.id);
    if (!c) return reply.code(404).send({ error: 'not_found', message: 'Creature not found.' });

    const files = c.sourceFiles.map((f) => ({ path: f.path, content: f.content }));
    if (!files.some((f) => f.path.toLowerCase() === 'readme.md')) {
      files.push({ path: 'README.md', content: buildReadme(c) });
    }
    if (!files.some((f) => f.path.toLowerCase() === 'credits.md')) {
      files.push({ path: 'CREDITS.md', content: buildCredits(c) });
    }

    const zip = buildZip(files);
    reply.header('Content-Type', 'application/zip');
    reply.header('Content-Disposition', `attachment; filename="${c.creatureId}.zip"`);
    return reply.send(zip);
  });

  app.post<{ Params: { id: string } }>('/api/creature/:id/push', async (req, reply) => {
    const c = loadCreature(req.params.id);
    if (!c) return reply.code(404).send({ error: 'not_found', message: 'Creature not found.' });

    const s = sessions.fromRequest(req);
    if (!s || !hasScope(s, 'public_repo')) {
      return reply.code(401).send({
        error: 'requires_scope',
        requiresScope: 'public_repo',
        message: 'Sign in with GitHub (public_repo scope) to push this creature to a new repository.',
      });
    }

    const body = z
      .object({
        repoName: z.string().min(1).max(100),
        description: z.string().max(300).default('Resurrected in Davy Jones Repo'),
        isPrivate: z.boolean().default(false),
      })
      .safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'bad_input', message: body.error.message });

    const headers = {
      Authorization: `Bearer ${s.accessToken}`,
      Accept: 'application/vnd.github+json',
      'Content-Type': 'application/json',
      'User-Agent': 'davy-jones-repo',
    };

    const createRes = await fetch('https://api.github.com/user/repos', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        name: body.data.repoName,
        description: body.data.description,
        private: body.data.isPrivate,
        auto_init: false,
      }),
    });
    const created = (await createRes.json().catch(() => ({}))) as {
      html_url?: string;
      full_name?: string;
      message?: string;
    };
    if (!createRes.ok || !created.full_name || !created.html_url) {
      return reply
        .code(createRes.status >= 400 ? createRes.status : 502)
        .send({ error: 'github_error', message: created.message ?? 'Could not create GitHub repo.' });
    }

    const allFiles = [
      ...c.sourceFiles.map((f) => ({ path: f.path.replace(/^\/+/, ''), content: f.content })),
      { path: 'README.md', content: buildReadme(c) },
      { path: 'CREDITS.md', content: buildCredits(c) },
    ];
    // Deduplicate paths preserving last write
    const unique = new Map(allFiles.map((f) => [f.path, f.content]));

    for (const [path, content] of unique) {
      const putRes = await fetch(
        `https://api.github.com/repos/${created.full_name}/contents/${path.split('/').map(encodeURIComponent).join('/')}`,
        {
          method: 'PUT',
          headers,
          body: JSON.stringify({
            message: `stitch: add ${path}`,
            content: Buffer.from(content, 'utf8').toString('base64'),
          }),
        },
      );
      if (!putRes.ok) {
        const errBody = (await putRes.json().catch(() => ({}))) as { message?: string };
        app.log.warn({ path, errBody }, 'push file warning');
      }
    }

    return { repoUrl: created.html_url };
  });
};
