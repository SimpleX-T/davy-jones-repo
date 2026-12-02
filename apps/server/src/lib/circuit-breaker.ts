// Per-provider circuit breaker, in memory and persisted to llm_circuit_state.
// Spec: .kiro/specs/llm-router/design.md § Circuit Breaker State Machine, requirements § 4.
//
//   closed ──5 consecutive failures within 60 s──▶ open ──120 s──▶ half-open
//   half-open ──probe succeeds──▶ closed     half-open ──probe fails──▶ open (timer reset)
//   any success resets consecutiveFailures to 0.
import type Database from 'better-sqlite3';
import type { CircuitBreakerState, CircuitState, ProviderName } from '@djr/shared';

export const FAILURE_THRESHOLD = 5;
export const FAILURE_WINDOW_MS = 60_000;
export const OPEN_DURATION_MS = 120_000;

interface Internal extends CircuitBreakerState {
  /** When the current run of consecutive failures started (for the 60 s window). */
  windowStartedAt: Date | null;
  /** In-memory only: a half-open probe is in flight; block everything else. */
  probeInFlight: boolean;
}

interface Row {
  provider: string;
  state: string;
  consecutive_failures: number;
  window_started_at: number | null;
  last_failure_at: number | null;
  opened_at: number | null;
  half_open_at: number | null;
}

const toDate = (ms: number | null) => (ms === null ? null : new Date(ms));
const toMs = (d: Date | null) => (d === null ? null : d.getTime());

export class CircuitBreaker {
  private readonly states = new Map<ProviderName, Internal>();
  private readonly upsert;

  constructor(
    private readonly db: Database.Database,
    private readonly now: () => number = Date.now,
  ) {
    this.upsert = db.prepare(
      `INSERT INTO llm_circuit_state
         (provider, state, consecutive_failures, window_started_at, last_failure_at, opened_at, half_open_at)
       VALUES (@provider, @state, @consecutive_failures, @window_started_at, @last_failure_at, @opened_at, @half_open_at)
       ON CONFLICT(provider) DO UPDATE SET state = excluded.state,
         consecutive_failures = excluded.consecutive_failures,
         window_started_at = excluded.window_started_at, last_failure_at = excluded.last_failure_at,
         opened_at = excluded.opened_at, half_open_at = excluded.half_open_at`,
    );
    // Restore persisted state so an open circuit survives a restart.
    for (const r of db.prepare('SELECT * FROM llm_circuit_state').all() as Row[]) {
      this.states.set(r.provider as ProviderName, {
        provider: r.provider as ProviderName,
        state: r.state as CircuitState,
        consecutiveFailures: r.consecutive_failures,
        windowStartedAt: toDate(r.window_started_at),
        lastFailureAt: toDate(r.last_failure_at),
        openedAt: toDate(r.opened_at),
        halfOpenAt: toDate(r.half_open_at),
        probeInFlight: false,
      });
    }
  }

  private internal(provider: ProviderName): Internal {
    let s = this.states.get(provider);
    if (!s) {
      s = {
        provider,
        state: 'closed',
        consecutiveFailures: 0,
        windowStartedAt: null,
        lastFailureAt: null,
        openedAt: null,
        halfOpenAt: null,
        probeInFlight: false,
      };
      this.states.set(provider, s);
    }
    return s;
  }

  private persist(s: Internal): void {
    this.upsert.run({
      provider: s.provider,
      state: s.state,
      consecutive_failures: s.consecutiveFailures,
      window_started_at: toMs(s.windowStartedAt),
      last_failure_at: toMs(s.lastFailureAt),
      opened_at: toMs(s.openedAt),
      half_open_at: toMs(s.halfOpenAt),
    });
  }

  getState(provider: ProviderName): CircuitBreakerState {
    const s = this.internal(provider);
    // Report the time-based open → half-open transition without consuming the probe.
    const state: CircuitState =
      s.state === 'open' && s.halfOpenAt && this.now() >= s.halfOpenAt.getTime()
        ? 'half-open'
        : s.state;
    return {
      provider,
      state,
      consecutiveFailures: s.consecutiveFailures,
      lastFailureAt: s.lastFailureAt,
      openedAt: s.openedAt,
      halfOpenAt: s.halfOpenAt,
    };
  }

  /**
   * Side-effect-free version of isCallAllowed. The router checks this in its pre-flight and only
   * claims the call (consuming the half-open probe) once rate-limit and context checks pass, so a
   * probe is never claimed and then abandoned.
   */
  wouldAllow(provider: ProviderName): boolean {
    const s = this.internal(provider);
    if (s.state === 'closed') return true;
    if (s.state === 'open') return Boolean(s.halfOpenAt && this.now() >= s.halfOpenAt.getTime());
    return !s.probeInFlight;
  }

  /**
   * False while open (before halfOpenAt) or while a half-open probe is in flight.
   * The first call after halfOpenAt becomes the single probe.
   */
  isCallAllowed(provider: ProviderName): boolean {
    const s = this.internal(provider);
    if (s.state === 'closed') return true;
    if (s.state === 'open') {
      if (!s.halfOpenAt || this.now() < s.halfOpenAt.getTime()) return false;
      s.state = 'half-open';
      s.probeInFlight = true;
      this.persist(s);
      return true;
    }
    // half-open
    if (s.probeInFlight) return false;
    s.probeInFlight = true;
    return true;
  }

  recordSuccess(provider: ProviderName): void {
    const s = this.internal(provider);
    s.state = 'closed';
    s.consecutiveFailures = 0;
    s.windowStartedAt = null;
    s.openedAt = null;
    s.halfOpenAt = null;
    s.probeInFlight = false;
    this.persist(s);
  }

  recordFailure(provider: ProviderName): void {
    const s = this.internal(provider);
    const now = this.now();
    s.lastFailureAt = new Date(now);

    if (s.state === 'half-open') {
      this.open(s, now);
      return;
    }
    if (s.state === 'open') {
      // A failure reported while open (should not happen — calls are blocked) keeps it open.
      this.persist(s);
      return;
    }

    if (!s.windowStartedAt || now - s.windowStartedAt.getTime() > FAILURE_WINDOW_MS) {
      s.windowStartedAt = new Date(now);
      s.consecutiveFailures = 1;
    } else {
      s.consecutiveFailures += 1;
    }
    if (s.consecutiveFailures >= FAILURE_THRESHOLD) this.open(s, now);
    else this.persist(s);
  }

  private open(s: Internal, now: number): void {
    s.state = 'open';
    s.openedAt = new Date(now);
    s.halfOpenAt = new Date(now + OPEN_DURATION_MS);
    s.probeInFlight = false;
    this.persist(s);
  }
}
