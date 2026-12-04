// Signed HTTP-only cookie + SQLite OAuth session store for GitHub sign-in and incremental scopes.
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type Database from 'better-sqlite3';
import type { FastifyRequest } from 'fastify';
import type { Env } from '../../env';

export const SESSION_COOKIE = 'djr_session';
export const STATE_COOKIE = 'djr_oauth_state';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export interface OAuthSession {
  id: string;
  accessToken: string;
  scopes: string[];
  login: string;
  avatarUrl: string;
}

interface SessionRow {
  id: string;
  access_token: string;
  scope: string;
  github_login: string;
  github_avatar: string;
  expires_at: number;
}

export function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx < 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) out[k] = decodeURIComponent(v);
  }
  return out;
}

function secretFor(env: Env): string {
  return env.SESSION_SECRET ?? 'djr-dev-session-secret-change-in-prod';
}

export function signValue(val: string, env: Env): string {
  const sig = createHmac('sha256', secretFor(env)).update(val).digest('base64url');
  return `${val}.${sig}`;
}

export function verifySignedValue(signed: string | undefined, env: Env): string | null {
  if (!signed) return null;
  const dot = signed.lastIndexOf('.');
  if (dot <= 0) return null;
  const val = signed.slice(0, dot);
  const sig = signed.slice(dot + 1);
  const expected = createHmac('sha256', secretFor(env)).update(val).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  return val;
}

export function serializeCookie(
  name: string,
  value: string,
  opts: { maxAgeSec?: number; secure?: boolean; httpOnly?: boolean } = {},
): string {
  const parts = [`${name}=${encodeURIComponent(value)}`, 'Path=/', 'SameSite=Lax'];
  if (opts.httpOnly !== false) parts.push('HttpOnly');
  if (opts.secure) parts.push('Secure');
  if (opts.maxAgeSec !== undefined) parts.push(`Max-Age=${opts.maxAgeSec}`);
  return parts.join('; ');
}

export class SessionStore {
  private readonly sel;
  private readonly ins;
  private readonly del;

  constructor(
    sqlite: Database.Database,
    private readonly env: Env,
  ) {
    this.sel = sqlite.prepare<[string], SessionRow>(
      'SELECT id, access_token, scope, github_login, github_avatar, expires_at FROM oauth_sessions WHERE id = ?',
    );
    this.ins = sqlite.prepare(
      `INSERT OR REPLACE INTO oauth_sessions (id, access_token, scope, github_login, github_avatar, created_at, expires_at)
       VALUES (@id, @accessToken, @scope, @login, @avatarUrl, @createdAt, @expiresAt)`,
    );
    this.del = sqlite.prepare('DELETE FROM oauth_sessions WHERE id = ?');
  }

  create(data: { accessToken: string; scope: string; login: string; avatarUrl: string }): {
    id: string;
    cookie: string;
  } {
    const id = randomBytes(24).toString('base64url');
    const now = Date.now();
    this.ins.run({
      id,
      accessToken: data.accessToken,
      scope: data.scope,
      login: data.login,
      avatarUrl: data.avatarUrl,
      createdAt: now,
      expiresAt: now + SESSION_TTL_MS,
    });
    const secure = this.env.NODE_ENV === 'production';
    const cookie = serializeCookie(SESSION_COOKIE, signValue(id, this.env), {
      maxAgeSec: Math.floor(SESSION_TTL_MS / 1000),
      secure,
    });
    return { id, cookie };
  }

  fromRequest(req: FastifyRequest): OAuthSession | null {
    const cookies = parseCookies(req.headers.cookie);
    const id = verifySignedValue(cookies[SESSION_COOKIE], this.env);
    if (!id) return null;
    const row = this.sel.get(id);
    if (!row) return null;
    if (row.expires_at < Date.now()) {
      this.del.run(id);
      return null;
    }
    const scopes = row.scope
      .split(/[,\s]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    return {
      id: row.id,
      accessToken: row.access_token,
      scopes,
      login: row.github_login,
      avatarUrl: row.github_avatar,
    };
  }

  destroy(req: FastifyRequest): string {
    const s = this.fromRequest(req);
    if (s) this.del.run(s.id);
    return serializeCookie(SESSION_COOKIE, '', {
      maxAgeSec: 0,
      secure: this.env.NODE_ENV === 'production',
    });
  }
}

export function hasScope(session: OAuthSession | null, required: string): boolean {
  if (!session) return false;
  if (session.scopes.includes(required)) return true;
  // `repo` implies `public_repo`
  if (required === 'public_repo' && session.scopes.includes('repo')) return true;
  return false;
}
