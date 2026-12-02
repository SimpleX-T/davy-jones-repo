// Daily per-provider budget guard. Rows are keyed by UTC date, so the reset is implicit.
// Spec: .kiro/specs/llm-router/requirements.md § 9.
import type Database from 'better-sqlite3';
import type { BudgetState, ProviderName } from '@djr/shared';

interface Row {
  tokens_used: number;
  requests_used: number;
}

export function utcDate(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

export class BudgetGuard {
  private readonly readStmt;
  private readonly recordStmt;

  constructor(
    db: Database.Database,
    private readonly env: Record<string, unknown>,
    private readonly now: () => number = Date.now,
  ) {
    this.readStmt = db.prepare<[string, string], Row>(
      'SELECT tokens_used, requests_used FROM llm_budget_state WHERE provider = ? AND date = ?',
    );
    this.recordStmt = db.prepare(
      `INSERT INTO llm_budget_state (provider, date, tokens_used, requests_used, daily_token_limit, daily_request_limit)
       VALUES (@provider, @date, @tokens, 1, @tokenLimit, @requestLimit)
       ON CONFLICT(provider, date) DO UPDATE SET
         tokens_used = tokens_used + @tokens, requests_used = requests_used + 1,
         daily_token_limit = @tokenLimit, daily_request_limit = @requestLimit`,
    );
  }

  /** `{PROVIDER}_DAILY_TOKEN_LIMIT` / `_REQUEST_LIMIT`; absent = unlimited. */
  limits(provider: ProviderName): { tokens: number | null; requests: number | null } {
    const p = provider.toUpperCase();
    const read = (k: string) => {
      const v = this.env[k];
      return typeof v === 'number' && Number.isFinite(v) ? v : null;
    };
    return { tokens: read(`${p}_DAILY_TOKEN_LIMIT`), requests: read(`${p}_DAILY_REQUEST_LIMIT`) };
  }

  getState(provider: ProviderName): BudgetState {
    const date = utcDate(this.now());
    const row = this.readStmt.get(provider, date);
    const { tokens, requests } = this.limits(provider);
    return {
      provider,
      date,
      tokensUsed: row?.tokens_used ?? 0,
      requestsUsed: row?.requests_used ?? 0,
      dailyTokenLimit: tokens,
      dailyRequestLimit: requests,
    };
  }

  isExhausted(provider: ProviderName, estimatedTokens: number): boolean {
    const s = this.getState(provider);
    if (s.dailyTokenLimit !== null && s.tokensUsed + estimatedTokens > s.dailyTokenLimit)
      return true;
    if (s.dailyRequestLimit !== null && s.requestsUsed + 1 > s.dailyRequestLimit) return true;
    return false;
  }

  record(provider: ProviderName, inputTokens: number, outputTokens: number): void {
    const { tokens, requests } = this.limits(provider);
    this.recordStmt.run({
      provider,
      date: utcDate(this.now()),
      tokens: inputTokens + outputTokens,
      tokenLimit: tokens,
      requestLimit: requests,
    });
  }
}
