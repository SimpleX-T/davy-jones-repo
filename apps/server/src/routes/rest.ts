// Put-to-Rest routes: burial (TOMBSTONE.md + archive), burn (delete_repo + typed confirm),
// wreath (star + Epitaph Card PNG + OpenGraph share page).
import { randomBytes } from 'node:crypto';
import type Database from 'better-sqlite3';
import type { FastifyPluginAsync } from 'fastify';
import type { Autopsy } from '@djr/shared';
import sharp from 'sharp';
import { z } from 'zod';
import { hasScope, type SessionStore } from '../services/auth/session';
import type { WreckService } from '../services/autopsy';
import { findShowcaseEntry } from '../services/showcase/data';

interface EpitaphRow {
  id: string;
  repo_id: string;
  title: string;
  metaphor: string;
  dates: string;
  cause: string;
  lines_json: string;
  created_at: number;
}

const escXml = (s: string) =>
  s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const fmtDate = (iso: string | null | undefined) =>
  iso
    ? new Date(iso).toLocaleDateString('en-GB', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        timeZone: 'UTC',
      })
    : 'Unknown';

function buildTombstoneMarkdown(repoId: string, autopsy: Autopsy | null): string {
  const cause = autopsy?.cause ?? 'Lost at sea';
  const metaphor = autopsy?.seaMetaphor ?? 'Claimed by the midnight tide.';
  const dates = autopsy
    ? `${fmtDate(autopsy.dates.created)} — ${fmtDate(autopsy.dates.lastCommit ?? autopsy.dates.diedAt)}`
    : 'Dates lost to the fog';
  const evidence = (autopsy?.evidence ?? [])
    .map((e) => `- **${e.label}:** ${e.value}`)
    .join('\n');

  return `# ⚓ Here Lies \`${repoId}\`

> *"${metaphor}"*

- **Voyage:** ${dates}
- **Verdict:** ${cause}

## Captain's Autopsy Ledger
${evidence || '- Claimed by silence and salt.'}

---
*Buried at sea via [Davy Jones' Repo](https://github.com) — archive reversible at any time.*
`;
}

function buildEpitaphSvg(row: EpitaphRow): string {
  const lines = (JSON.parse(row.lines_json) as string[]).slice(0, 4);
  const linesMarkup = lines
    .map(
      (line, i) =>
        `<text x="600" y="${395 + i * 38}" text-anchor="middle" fill="#a5c4d4" font-family="monospace" font-size="22">${escXml(line.slice(0, 72))}</text>`,
    )
    .join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs>
    <radialGradient id="bg" cx="50%" cy="30%" r="75%">
      <stop offset="0%" stop-color="#132238"/>
      <stop offset="100%" stop-color="#04070d"/>
    </radialGradient>
  </defs>
  <rect width="1200" height="630" fill="url(#bg)"/>
  <rect x="34" y="34" width="1132" height="562" fill="none" stroke="#b8960a" stroke-width="3" opacity="0.85"/>
  <rect x="46" y="46" width="1108" height="538" fill="none" stroke="#4dffd2" stroke-width="1" opacity="0.35"/>
  <text x="600" y="106" text-anchor="middle" fill="#4dffd2" font-family="monospace" font-size="18" letter-spacing="6">DAVY JONES' REPO · IN MEMORIAM</text>
  <text x="600" y="192" text-anchor="middle" fill="#f3ebd8" font-family="Georgia, serif" font-size="54" font-weight="bold">${escXml(row.title.slice(0, 38))}</text>
  <text x="600" y="246" text-anchor="middle" fill="#d9b45a" font-family="Georgia, serif" font-style="italic" font-size="28">“${escXml(row.metaphor.slice(0, 64))}”</text>
  <text x="600" y="302" text-anchor="middle" fill="#89a6bd" font-family="monospace" font-size="20">${escXml(row.cause)}  ·  ${escXml(row.dates)}</text>
  <line x1="220" y1="338" x2="980" y2="338" stroke="#b8960a" stroke-width="1" opacity="0.45"/>
  ${linesMarkup}
  <text x="600" y="566" text-anchor="middle" fill="#6f879e" font-family="Georgia, serif" font-size="18">A wreath laid upon the dark water.</text>
</svg>`;
}

export const restRoutes: FastifyPluginAsync<{
  sqlite: Database.Database;
  sessions: SessionStore;
  wrecks: WreckService;
}> = async (app, { sqlite, sessions, wrecks }) => {
  const insEpitaph = sqlite.prepare(
    `INSERT INTO epitaph_cards (id, repo_id, title, metaphor, dates, cause, lines_json, created_at)
     VALUES (@id, @repoId, @title, @metaphor, @dates, @cause, @linesJson, @createdAt)`,
  );
  const selEpitaph = sqlite.prepare<[string], EpitaphRow>(
    'SELECT * FROM epitaph_cards WHERE id = ?',
  );

  async function resolveAutopsy(repoId: string): Promise<Autopsy | null> {
    const hit = findShowcaseEntry(repoId);
    if (hit) return hit.autopsy;
    try {
      const r = await wrecks.autopsy(repoId);
      if ('cause' in r) return r;
    } catch {
      // ignore
    }
    return null;
  }

  app.post('/api/rest/bury', async (req, reply) => {
    const body = z
      .object({
        sessionId: z.string().optional().default('voyage'),
        repoId: z.string().regex(/^[^/]+\/[^/]+$/),
      })
      .safeParse(req.body);
    if (!body.success)
      return reply
        .code(400)
        .send({ error: 'bad_input', message: body.error.issues.map((i) => i.message).join('; ') });

    const s = sessions.fromRequest(req);
    if (!s || !hasScope(s, 'public_repo')) {
      return reply.code(401).send({
        error: 'requires_scope',
        requiresScope: 'repo',
        message: 'Sign in with GitHub repo permission to bury and archive this ship.',
      });
    }

    const { repoId } = body.data;
    const headers = {
      Authorization: `Bearer ${s.accessToken}`,
      Accept: 'application/vnd.github+json',
      'Content-Type': 'application/json',
      'User-Agent': 'davy-jones-repo',
    };

    const autopsy = await resolveAutopsy(repoId);
    const md = buildTombstoneMarkdown(repoId, autopsy);

    // Check if TOMBSTONE.md already exists to include its sha when updating.
    let existingSha: string | undefined;
    const checkRes = await fetch(`https://api.github.com/repos/${repoId}/contents/TOMBSTONE.md`, {
      headers,
    });
    if (checkRes.ok) {
      const existing = (await checkRes.json()) as { sha?: string };
      existingSha = existing.sha;
    }

    const commitRes = await fetch(`https://api.github.com/repos/${repoId}/contents/TOMBSTONE.md`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({
        message: 'chore: lay TOMBSTONE.md before burial at sea',
        content: Buffer.from(md, 'utf8').toString('base64'),
        ...(existingSha ? { sha: existingSha } : {}),
      }),
    });
    const commitJson = (await commitRes.json().catch(() => ({}))) as {
      commit?: { sha?: string };
      content?: { html_url?: string };
      message?: string;
    };
    if (!commitRes.ok) {
      return reply
        .code(commitRes.status >= 400 ? commitRes.status : 502)
        .send({ error: 'github_error', message: commitJson.message ?? 'Could not commit TOMBSTONE.md.' });
    }

    const archiveRes = await fetch(`https://api.github.com/repos/${repoId}`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ archived: true }),
    });
    if (!archiveRes.ok) {
      const archErr = (await archiveRes.json().catch(() => ({}))) as { message?: string };
      return reply
        .code(archiveRes.status >= 400 ? archiveRes.status : 502)
        .send({ error: 'github_error', message: archErr.message ?? 'Committed TOMBSTONE.md but archiving failed.' });
    }

    return {
      success: true as const,
      commitSha: commitJson.commit?.sha ?? 'buried',
      tombstoneUrl: commitJson.content?.html_url ?? `https://github.com/${repoId}/blob/HEAD/TOMBSTONE.md`,
    };
  });

  app.post('/api/rest/burn', async (req, reply) => {
    const body = z
      .object({
        sessionId: z.string().optional().default('voyage'),
        repoId: z.string().regex(/^[^/]+\/[^/]+$/),
        typedConfirmation: z.string(),
      })
      .safeParse(req.body);
    if (!body.success)
      return reply
        .code(400)
        .send({ error: 'bad_input', message: body.error.issues.map((i) => i.message).join('; ') });

    const { repoId, typedConfirmation } = body.data;
    if (typedConfirmation.trim() !== repoId) {
      return reply.code(422).send({
        error: 'confirmation_mismatch',
        message: `Type "${repoId}" verbatim to burn the ship.`,
      });
    }

    const s = sessions.fromRequest(req);
    if (!s || !hasScope(s, 'delete_repo')) {
      return reply.code(401).send({
        error: 'requires_scope',
        requiresScope: 'delete_repo',
        message: 'GitHub delete_repo permission is required to burn a ship.',
      });
    }

    const delRes = await fetch(`https://api.github.com/repos/${repoId}`, {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${s.accessToken}`,
        Accept: 'application/vnd.github+json',
        'User-Agent': 'davy-jones-repo',
      },
    });
    if (!delRes.ok) {
      const errBody = (await delRes.json().catch(() => ({}))) as { message?: string };
      return reply
        .code(delRes.status >= 400 ? delRes.status : 502)
        .send({ error: 'github_error', message: errBody.message ?? 'GitHub refused to burn the repository.' });
    }
    return { success: true as const };
  });

  app.post('/api/rest/wreath', async (req, reply) => {
    const body = z
      .object({
        sessionId: z.string().optional().default('voyage'),
        repoId: z.string().min(1),
      })
      .safeParse(req.body);
    if (!body.success)
      return reply
        .code(400)
        .send({ error: 'bad_input', message: body.error.issues.map((i) => i.message).join('; ') });

    const { repoId } = body.data;
    const s = sessions.fromRequest(req);
    // Star the repo if signed in with repo/public_repo and it is a real GitHub repo.
    if (s && !repoId.startsWith('startup/') && hasScope(s, 'public_repo')) {
      await fetch(`https://api.github.com/user/starred/${repoId}`, {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${s.accessToken}`,
          Accept: 'application/vnd.github+json',
          'Content-Length': '0',
          'User-Agent': 'davy-jones-repo',
        },
      }).catch(() => {});
    }

    const autopsy = await resolveAutopsy(repoId);
    const id = randomBytes(8).toString('hex');
    insEpitaph.run({
      id,
      repoId,
      title: repoId,
      metaphor: autopsy?.seaMetaphor ?? 'Claimed by the midnight sea.',
      dates: autopsy
        ? `${fmtDate(autopsy.dates.created)} — ${fmtDate(autopsy.dates.lastCommit ?? autopsy.dates.diedAt)}`
        : 'Lost to time',
      cause: autopsy?.cause ?? 'Storm',
      linesJson: JSON.stringify(
        (autopsy?.evidence ?? []).slice(0, 4).map((e) => `${e.label}: ${e.value}`),
      ),
      createdAt: Date.now(),
    });

    return {
      cardUrl: `/api/epitaph/${id}/card.png`,
      shareUrl: `/api/epitaph/${id}`,
    };
  });

  app.get<{ Params: { id: string } }>('/api/epitaph/:id/card.png', async (req, reply) => {
    const row = selEpitaph.get(req.params.id);
    if (!row) return reply.code(404).send({ error: 'not_found', message: 'Epitaph not found.' });
    const png = await sharp(Buffer.from(buildEpitaphSvg(row), 'utf8')).png().toBuffer();
    reply.header('Content-Type', 'image/png');
    reply.header('Cache-Control', 'public, max-age=86400');
    return reply.send(png);
  });

  app.get<{ Params: { id: string } }>('/api/epitaph/:id', async (req, reply) => {
    const row = selEpitaph.get(req.params.id);
    if (!row) return reply.code(404).send({ error: 'not_found', message: 'Epitaph not found.' });
    const cardPath = `/api/epitaph/${encodeURIComponent(row.id)}/card.png`;
    const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8"/>
  <title>In Memoriam: ${escXml(row.title)} — Davy Jones' Repo</title>
  <meta property="og:title" content="In Memoriam: ${escXml(row.title)}"/>
  <meta property="og:description" content="${escXml(row.cause)} — ${escXml(row.metaphor)} (${escXml(row.dates)})"/>
  <meta property="og:image" content="${cardPath}"/>
  <meta name="twitter:card" content="summary_large_image"/>
  <style>
    body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #04070d; color: #e8eaf0; font-family: Georgia, serif; padding: 2rem; }
    main { max-width: 900px; text-align: center; }
    img { width: 100%; border-radius: 10px; box-shadow: 0 24px 70px rgba(0,0,0,0.85); border: 1px solid #2b384e; }
    a { color: #4dffd2; text-decoration: none; display: inline-block; margin-top: 1.5rem; }
  </style>
</head>
<body>
  <main>
    <img src="${cardPath}" alt="Epitaph card for ${escXml(row.title)}"/>
    <p><a href="/">← Return to Davy Jones' Repo Harbor</a></p>
  </main>
</body>
</html>`;
    reply.header('Content-Type', 'text/html; charset=utf-8');
    return reply.send(html);
  });
};
