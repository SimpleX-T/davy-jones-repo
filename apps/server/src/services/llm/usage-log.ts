// One llm_usage_log row per provider attempt, skip or cache hit (requirements § 10).
import type Database from 'better-sqlite3';
import type { Outcome, ProviderName, TaskName } from '@djr/shared';

export interface UsageEntry {
  task: TaskName;
  provider: ProviderName;
  model: string;
  inputTokens?: number;
  outputTokens?: number;
  latencyMs?: number;
  outcome: Outcome;
  cacheHit?: boolean;
}

export class UsageLog {
  private readonly insert;

  constructor(
    db: Database.Database,
    private readonly now: () => number = Date.now,
  ) {
    this.insert = db.prepare(
      `INSERT INTO llm_usage_log
         (task, provider, model, input_tokens, output_tokens, latency_ms, outcome, cache_hit, created_at)
       VALUES (@task, @provider, @model, @input, @output, @latency, @outcome, @cacheHit, @createdAt)`,
    );
  }

  write(e: UsageEntry): void {
    this.insert.run({
      task: e.task,
      provider: e.provider,
      model: e.model,
      input: Math.max(0, Math.round(e.inputTokens ?? 0)),
      output: Math.max(0, Math.round(e.outputTokens ?? 0)),
      latency: Math.max(0, Math.round(e.latencyMs ?? 0)),
      outcome: e.outcome,
      cacheHit: e.cacheHit ? 1 : 0,
      createdAt: this.now(),
    });
  }
}
