// Pre-emptive rate-limit tracking from provider response headers.
// Spec: .kiro/specs/llm-router/requirements.md § 5.
import type Database from 'better-sqlite3';
import type { ProviderName, RateLimitHeaders, RateLimitState } from '@djr/shared';

export const MIN_REMAINING_REQUESTS = 5;
export const MIN_REMAINING_TOKENS = 500;
/**
 * When a provider reports a low remaining count without a reset time, trust it for this long.
 * Without an expiry a stale low count would skip the provider forever (it is never called again,
 * so the state is never refreshed).
 */
export const DEFAULT_RESET_MS = 60_000;

interface Row {
  remaining_requests: number | null;
  remaining_tokens: number | null;
  reset_requests_at: number | null;
  reset_tokens_at: number | null;
  blocked_until: number | null;
}

const toDate = (ms: number | null) => (ms === null ? null : new Date(ms));

export class RateLimitTracker {
  private readonly readStmt;
  private readonly upsertStmt;

  constructor(
    db: Database.Database,
    private readonly now: () => number = Date.now,
  ) {
    this.readStmt = db.prepare<[string], Row>(
      'SELECT * FROM llm_rate_limit_state WHERE provider = ?',
    );
    this.upsertStmt = db.prepare(
      `INSERT INTO llm_rate_limit_state
         (provider, remaining_requests, remaining_tokens, reset_requests_at, reset_tokens_at, blocked_until)
       VALUES (@provider, @rr, @rt, @rra, @rta, @bu)
       ON CONFLICT(provider) DO UPDATE SET remaining_requests = @rr, remaining_tokens = @rt,
         reset_requests_at = @rra, reset_tokens_at = @rta, blocked_until = @bu`,
    );
  }

  getState(provider: ProviderName): RateLimitState {
    const r = this.readStmt.get(provider);
    return {
      provider,
      remainingRequests: r?.remaining_requests ?? null,
      remainingTokens: r?.remaining_tokens ?? null,
      resetRequestsAt: toDate(r?.reset_requests_at ?? null),
      resetTokensAt: toDate(r?.reset_tokens_at ?? null),
      blockedUntil: toDate(r?.blocked_until ?? null),
    };
  }

  shouldSkip(provider: ProviderName): boolean {
    const s = this.getState(provider);
    const now = this.now();
    if (s.blockedUntil && now < s.blockedUntil.getTime()) return true;
    const live = (reset: Date | null) => reset === null || now < reset.getTime();
    if (
      s.remainingRequests !== null &&
      s.remainingRequests < MIN_REMAINING_REQUESTS &&
      live(s.resetRequestsAt)
    ) {
      return true;
    }
    if (
      s.remainingTokens !== null &&
      s.remainingTokens < MIN_REMAINING_TOKENS &&
      live(s.resetTokensAt)
    ) {
      return true;
    }
    return false;
  }

  /** Replace the state with what the latest response reported (absent headers → unknown). */
  update(provider: ProviderName, headers: RateLimitHeaders): void {
    const now = this.now();
    const prev = this.getState(provider);
    const resetFor = (remaining: number | undefined, at: Date | undefined) =>
      remaining === undefined ? null : (at?.getTime() ?? now + DEFAULT_RESET_MS);
    const retryUntil = headers.retryAfterMs !== undefined ? now + headers.retryAfterMs : null;
    // Keep an existing block that outlasts this response.
    const prevBlock =
      prev.blockedUntil && prev.blockedUntil.getTime() > now ? prev.blockedUntil.getTime() : null;
    this.upsertStmt.run({
      provider,
      rr: headers.remainingRequests ?? null,
      rt: headers.remainingTokens ?? null,
      rra: resetFor(headers.remainingRequests, headers.resetRequestsAt),
      rta: resetFor(headers.remainingTokens, headers.resetTokensAt),
      bu: Math.max(retryUntil ?? 0, prevBlock ?? 0) || null,
    });
  }
}
