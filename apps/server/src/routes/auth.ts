// GitHub OAuth routes: minimum scope (read:user) by default, incremental escalation for
// repo (bury/push) and delete_repo (burn). Also GET /api/fleet/me for the signed-in user's repos.
import { randomBytes } from 'node:crypto';
import type { FastifyPluginAsync } from 'fastify';
import { webOrigins, type Env } from '../env';
import {
  parseCookies,
  serializeCookie,
  signValue,
  STATE_COOKIE,
  verifySignedValue,
  type SessionStore,
} from '../services/auth/session';

const DEAD_AFTER_MS = 365 * 86_400_000;

interface GhUser {
  login: string;
  avatar_url?: string;
}

interface GhRepoItem {
  full_name: string;
  description: string | null;
  language: string | null;
  stargazers_count: number;
  archived: boolean;
  fork: boolean;
  private: boolean;
  created_at: string;
  pushed_at: string | null;
}

function safeReturnTo(raw: string | undefined, env: Env): string {
  const fallback = webOrigins(env)[0] ?? 'http://localhost:5173';
  if (!raw) return fallback;
  try {
    const url = new URL(raw, fallback);
    const allowed = webOrigins(env);
    if (allowed.some((o) => url.origin === new URL(o).origin)) return url.toString();
  } catch {
    // ignore malformed URL
  }
  return fallback;
}

export const authRoutes: FastifyPluginAsync<{ env: Env; sessions: SessionStore }> = async (
  app,
  { env, sessions },
) => {
  const oauthConfigured = Boolean(env.GITHUB_OAUTH_CLIENT_ID && env.GITHUB_OAUTH_CLIENT_SECRET);

  app.get('/api/auth/me', async (req) => {
    const s = sessions.fromRequest(req);
    return {
      authenticated: Boolean(s),
      oauthConfigured,
      user: s ? { login: s.login, avatarUrl: s.avatarUrl, scopes: s.scopes } : null,
    };
  });

  app.post('/api/auth/logout', async (req, reply) => {
    reply.header('Set-Cookie', sessions.destroy(req));
    return { ok: true };
  });

  app.get<{ Querystring: { scope?: string; returnTo?: string } }>(
    '/api/auth/github',
    async (req, reply) => {
      const returnTo = safeReturnTo(req.query.returnTo, env);
      if (!oauthConfigured) {
        const sep = returnTo.includes('?') ? '&' : '?';
        return reply.redirect(`${returnTo}${sep}authError=oauth_not_configured`);
      }
      const existing = sessions.fromRequest(req);
      const requested = (req.query.scope ?? 'read:user')
        .split(/[,\s]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      const mergedScopes = [...new Set([...(existing?.scopes ?? ['read:user']), ...requested])];
      const nonce = randomBytes(16).toString('base64url');
      const payload = JSON.stringify({ nonce, returnTo });
      reply.header(
        'Set-Cookie',
        serializeCookie(STATE_COOKIE, signValue(payload, env), {
          maxAgeSec: 600,
          secure: env.NODE_ENV === 'production',
        }),
      );
      const callbackUrl =
        env.GITHUB_OAUTH_CALLBACK_URL ?? `http://localhost:${env.PORT}/api/auth/callback`;
      const params = new URLSearchParams({
        client_id: env.GITHUB_OAUTH_CLIENT_ID!,
        redirect_uri: callbackUrl,
        scope: mergedScopes.join(' '),
        state: nonce,
      });
      return reply.redirect(`https://github.com/login/oauth/authorize?${params.toString()}`);
    },
  );

  app.get<{ Querystring: { code?: string; state?: string; error?: string } }>(
    '/api/auth/callback',
    async (req, reply) => {
      const fallback = webOrigins(env)[0] ?? 'http://localhost:5173';
      const cookies = parseCookies(req.headers.cookie);
      const verified = verifySignedValue(cookies[STATE_COOKIE], env);
      const clearState = serializeCookie(STATE_COOKIE, '', {
        maxAgeSec: 0,
        secure: env.NODE_ENV === 'production',
      });

      if (!verified || req.query.error || !req.query.code) {
        reply.header('Set-Cookie', clearState);
        return reply.redirect(`${fallback}?authError=${encodeURIComponent(req.query.error ?? 'denied')}`);
      }

      let stateObj: { nonce: string; returnTo: string };
      try {
        stateObj = JSON.parse(verified) as { nonce: string; returnTo: string };
      } catch {
        reply.header('Set-Cookie', clearState);
        return reply.redirect(`${fallback}?authError=invalid_state`);
      }

      if (stateObj.nonce !== req.query.state) {
        reply.header('Set-Cookie', clearState);
        return reply.redirect(`${fallback}?authError=state_mismatch`);
      }

      const tokenRes = await fetch('https://github.com/login/oauth/access_token', {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          client_id: env.GITHUB_OAUTH_CLIENT_ID,
          client_secret: env.GITHUB_OAUTH_CLIENT_SECRET,
          code: req.query.code,
        }),
      });
      const tokenBody = (await tokenRes.json().catch(() => ({}))) as {
        access_token?: string;
        scope?: string;
        error?: string;
      };
      if (!tokenRes.ok || !tokenBody.access_token) {
        reply.header('Set-Cookie', clearState);
        return reply.redirect(
          `${stateObj.returnTo}${stateObj.returnTo.includes('?') ? '&' : '?'}authError=token_exchange_failed`,
        );
      }

      const userRes = await fetch('https://api.github.com/user', {
        headers: {
          Authorization: `Bearer ${tokenBody.access_token}`,
          Accept: 'application/vnd.github+json',
          'User-Agent': 'davy-jones-repo',
        },
      });
      if (!userRes.ok) {
        reply.header('Set-Cookie', clearState);
        return reply.redirect(
          `${stateObj.returnTo}${stateObj.returnTo.includes('?') ? '&' : '?'}authError=user_fetch_failed`,
        );
      }
      const user = (await userRes.json()) as GhUser;
      const { cookie } = sessions.create({
        accessToken: tokenBody.access_token,
        scope: tokenBody.scope ?? '',
        login: user.login,
        avatarUrl: user.avatar_url ?? '',
      });
      reply.header('Set-Cookie', [clearState, cookie]);
      return reply.redirect(stateObj.returnTo);
    },
  );

  app.get('/api/fleet/me', async (req, reply) => {
    const s = sessions.fromRequest(req);
    if (!s) return reply.code(401).send({ error: 'unauthorized', message: 'Sign in with GitHub first.' });
    const res = await fetch(
      'https://api.github.com/user/repos?affiliation=owner&sort=pushed&per_page=100',
      {
        headers: {
          Authorization: `Bearer ${s.accessToken}`,
          Accept: 'application/vnd.github+json',
          'User-Agent': 'davy-jones-repo',
        },
      },
    );
    if (!res.ok) {
      return reply.code(502).send({ error: 'upstream', message: `GitHub answered ${res.status}` });
    }
    const repos = (await res.json()) as GhRepoItem[];
    const now = Date.now();
    const list = repos.map((r) => {
      const pushedAt = r.pushed_at ?? r.created_at;
      return {
        repoId: r.full_name,
        description: r.description,
        language: r.language ?? null,
        stars: r.stargazers_count,
        archived: r.archived,
        fork: r.fork,
        createdAt: new Date(r.created_at).toISOString(),
        pushedAt: new Date(pushedAt).toISOString(),
        likelyDead: r.archived || now - new Date(pushedAt).getTime() > DEAD_AFTER_MS,
        owned: true,
      };
    });
    list.sort(
      (a, b) => Number(b.likelyDead) - Number(a.likelyDead) || b.pushedAt.localeCompare(a.pushedAt),
    );
    return { username: s.login, repos: list, truncated: false };
  });
};
