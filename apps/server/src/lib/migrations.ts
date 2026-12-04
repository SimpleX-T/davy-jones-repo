// Idempotent schema setup, run once at startup (and on every in-memory test database).
// LLMRouter tables: .kiro/specs/llm-router/design.md § SQLite Schema, plus llm_circuit_state
// (task 5 — see the Implementation notes in that design).
import type Database from 'better-sqlite3';

const LLM_ROUTER_SCHEMA = /* sql */ `
  CREATE TABLE IF NOT EXISTS llm_cache (
    key         TEXT    NOT NULL PRIMARY KEY,
    task        TEXT    NOT NULL,
    value       TEXT    NOT NULL,
    created_at  INTEGER NOT NULL,
    expires_at  INTEGER
  );
  CREATE INDEX IF NOT EXISTS idx_llm_cache_task ON llm_cache(task);

  CREATE TABLE IF NOT EXISTS llm_usage_log (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    task            TEXT    NOT NULL,
    provider        TEXT    NOT NULL,
    model           TEXT    NOT NULL,
    input_tokens    INTEGER NOT NULL DEFAULT 0,
    output_tokens   INTEGER NOT NULL DEFAULT 0,
    latency_ms      INTEGER NOT NULL DEFAULT 0,
    outcome         TEXT    NOT NULL,
    cache_hit       INTEGER NOT NULL DEFAULT 0,
    created_at      INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_usage_log_task     ON llm_usage_log(task);
  CREATE INDEX IF NOT EXISTS idx_usage_log_provider ON llm_usage_log(provider);
  CREATE INDEX IF NOT EXISTS idx_usage_log_outcome  ON llm_usage_log(outcome);
  CREATE INDEX IF NOT EXISTS idx_usage_log_created  ON llm_usage_log(created_at);

  CREATE TABLE IF NOT EXISTS llm_budget_state (
    provider            TEXT    NOT NULL,
    date                TEXT    NOT NULL,
    tokens_used         INTEGER NOT NULL DEFAULT 0,
    requests_used       INTEGER NOT NULL DEFAULT 0,
    daily_token_limit   INTEGER,
    daily_request_limit INTEGER,
    PRIMARY KEY (provider, date)
  );

  CREATE TABLE IF NOT EXISTS llm_rate_limit_state (
    provider              TEXT    NOT NULL PRIMARY KEY,
    remaining_requests    INTEGER,
    remaining_tokens      INTEGER,
    reset_requests_at     INTEGER,
    reset_tokens_at       INTEGER,
    blocked_until         INTEGER
  );

  CREATE TABLE IF NOT EXISTS llm_circuit_state (
    provider              TEXT    NOT NULL PRIMARY KEY,
    state                 TEXT    NOT NULL,
    consecutive_failures  INTEGER NOT NULL DEFAULT 0,
    window_started_at     INTEGER,
    last_failure_at       INTEGER,
    opened_at             INTEGER,
    half_open_at          INTEGER
  );
`;

// GitHub client ETag cache and autopsy verdict cache (autopsy-engine design, Implementation notes).
const WRECK_SCHEMA = /* sql */ `
  CREATE TABLE IF NOT EXISTS github_etag_cache (
    url         TEXT    NOT NULL PRIMARY KEY,
    etag        TEXT    NOT NULL,
    body        TEXT    NOT NULL,
    fetched_at  INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS autopsies (
    hash            TEXT    NOT NULL PRIMARY KEY,
    repo_id         TEXT    NOT NULL,
    last_commit_sha TEXT    NOT NULL,
    autopsy         TEXT    NOT NULL,
    created_at      INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_autopsies_repo ON autopsies(repo_id);
`;

// Stitching pipeline (task 2.2) — mirrors src/schemas/stitch-session.schema.ts.
const STITCH_SCHEMA = /* sql */ `
  CREATE TABLE IF NOT EXISTS stitch_sessions (
    session_id    TEXT    NOT NULL PRIMARY KEY,
    skeleton_repo TEXT    NOT NULL,
    donor_ids     TEXT    NOT NULL,
    stage         TEXT    NOT NULL,
    creature_id   TEXT,
    state         TEXT    NOT NULL DEFAULT '{}',
    created_at    INTEGER NOT NULL,
    updated_at    INTEGER NOT NULL,
    expires_at    INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS stitch_events (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id  TEXT    NOT NULL REFERENCES stitch_sessions(session_id),
    seq         INTEGER NOT NULL,
    event_json  TEXT    NOT NULL,
    created_at  INTEGER NOT NULL
  );
  CREATE UNIQUE INDEX IF NOT EXISTS idx_stitch_events_session_seq ON stitch_events(session_id, seq);

  CREATE TABLE IF NOT EXISTS creatures (
    creature_id   TEXT    NOT NULL PRIMARY KEY,
    session_id    TEXT    NOT NULL,
    skeleton_repo TEXT    NOT NULL,
    fusion_plan   TEXT    NOT NULL,
    files         TEXT    NOT NULL,
    donor_specs   TEXT    NOT NULL,
    skeleton_spec TEXT    NOT NULL,
    created_at    INTEGER NOT NULL
  );
`;

const APP_EXPERIENCE_SCHEMA = /* sql */ `
  CREATE TABLE IF NOT EXISTS oauth_sessions (
    id            TEXT    NOT NULL PRIMARY KEY,
    access_token  TEXT    NOT NULL,
    scope         TEXT    NOT NULL DEFAULT '',
    github_login  TEXT    NOT NULL,
    github_avatar TEXT    NOT NULL DEFAULT '',
    created_at    INTEGER NOT NULL,
    expires_at    INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS lab_sessions (
    session_id       TEXT    NOT NULL PRIMARY KEY,
    repo_id          TEXT    NOT NULL,
    autopsy_json     TEXT    NOT NULL,
    traits_json      TEXT,
    diagnosis_json   TEXT,
    donors_json      TEXT    NOT NULL DEFAULT '[]',
    attachments_json TEXT    NOT NULL DEFAULT '[]',
    updated_at       INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS awakening_sessions (
    creature_id   TEXT    NOT NULL PRIMARY KEY,
    session_id    TEXT    NOT NULL,
    runtime       TEXT    NOT NULL DEFAULT 'sandpack',
    status        TEXT    NOT NULL DEFAULT 'active',
    current_round INTEGER NOT NULL DEFAULT 0,
    milestone     TEXT,
    max_rounds    INTEGER NOT NULL DEFAULT 5,
    first_words   TEXT,
    history_json  TEXT    NOT NULL DEFAULT '[]',
    updated_at    INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS epitaph_cards (
    id          TEXT    NOT NULL PRIMARY KEY,
    repo_id     TEXT    NOT NULL,
    title       TEXT    NOT NULL,
    metaphor    TEXT    NOT NULL,
    dates       TEXT    NOT NULL,
    cause       TEXT    NOT NULL,
    lines_json  TEXT    NOT NULL,
    created_at  INTEGER NOT NULL
  );
`;

export function migrate(sqlite: Database.Database): void {
  sqlite.exec(LLM_ROUTER_SCHEMA);
  sqlite.exec(WRECK_SCHEMA);
  sqlite.exec(STITCH_SCHEMA);
  sqlite.exec(APP_EXPERIENCE_SCHEMA);
}
