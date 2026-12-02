import { beforeEach, describe, expect, it } from 'vitest';
import { CircuitBreaker, FAILURE_THRESHOLD, OPEN_DURATION_MS } from '@/lib/circuit-breaker';
import { openDb } from '@/lib/db';
import { migrate } from '@/lib/migrations';

let t: number;
let sqlite: ReturnType<typeof openDb>['sqlite'];
let cb: CircuitBreaker;

beforeEach(() => {
  t = 1_000_000;
  sqlite = openDb(':memory:').sqlite;
  migrate(sqlite);
  cb = new CircuitBreaker(sqlite, () => t);
});

const fail = (n: number, stepMs = 1_000) => {
  for (let i = 0; i < n; i++) {
    cb.recordFailure('groq');
    t += stepMs;
  }
};

const openIt = () => {
  fail(FAILURE_THRESHOLD);
  expect(cb.getState('groq').state).toBe('open');
};

describe('CircuitBreaker', () => {
  // 16.1
  it('opens after exactly 5 consecutive failures within 60 s', () => {
    fail(4);
    expect(cb.getState('groq').state).toBe('closed');
    fail(1);
    expect(cb.getState('groq')).toMatchObject({ state: 'open', consecutiveFailures: 5 });
  });

  it('does not open when the failures are spread over more than 60 s', () => {
    fail(4, 20_000); // 4 failures across 80 s — the window restarts
    fail(1);
    expect(cb.getState('groq').state).toBe('closed');
  });

  // 16.2
  it('blocks every call while open, before the half-open window', () => {
    openIt();
    for (let i = 0; i < 10; i++) {
      expect(cb.isCallAllowed('groq')).toBe(false);
      t += 10_000;
    }
    // other providers are unaffected
    expect(cb.isCallAllowed('gemini')).toBe(true);
  });

  // 16.3
  it('becomes half-open after 120 s and lets exactly one probe through', () => {
    openIt();
    const opened = cb.getState('groq').openedAt!.getTime();
    t = opened + OPEN_DURATION_MS - 1;
    expect(cb.isCallAllowed('groq')).toBe(false);
    t = opened + OPEN_DURATION_MS;
    expect(cb.getState('groq').state).toBe('half-open');
    expect(cb.isCallAllowed('groq')).toBe(true);
    expect(cb.isCallAllowed('groq')).toBe(false); // probe in flight
  });

  // 16.4
  it('a successful probe closes the circuit and resets the failure count', () => {
    openIt();
    t += OPEN_DURATION_MS;
    expect(cb.isCallAllowed('groq')).toBe(true);
    cb.recordSuccess('groq');
    expect(cb.getState('groq')).toMatchObject({ state: 'closed', consecutiveFailures: 0 });
    expect(cb.isCallAllowed('groq')).toBe(true);
  });

  // 16.5
  it('a failed probe reopens the circuit and restarts the 120 s timer', () => {
    openIt();
    t += OPEN_DURATION_MS + 5_000;
    expect(cb.isCallAllowed('groq')).toBe(true);
    cb.recordFailure('groq');
    const s = cb.getState('groq');
    expect(s.state).toBe('open');
    expect(s.openedAt!.getTime()).toBe(t);
    expect(s.halfOpenAt!.getTime()).toBe(t + OPEN_DURATION_MS);
    t += OPEN_DURATION_MS - 1;
    expect(cb.isCallAllowed('groq')).toBe(false);
  });

  // 16.6
  it('a single success while closed resets consecutiveFailures to 0', () => {
    fail(4);
    cb.recordSuccess('groq');
    expect(cb.getState('groq').consecutiveFailures).toBe(0);
    fail(4);
    expect(cb.getState('groq').state).toBe('closed');
  });

  it('wouldAllow never consumes the half-open probe', () => {
    openIt();
    t += OPEN_DURATION_MS;
    expect(cb.wouldAllow('groq')).toBe(true);
    expect(cb.wouldAllow('groq')).toBe(true);
    expect(cb.isCallAllowed('groq')).toBe(true);
    expect(cb.wouldAllow('groq')).toBe(false);
  });

  it('persists state so an open circuit survives a restart', () => {
    openIt();
    const restarted = new CircuitBreaker(sqlite, () => t);
    expect(restarted.getState('groq').state).toBe('open');
    expect(restarted.isCallAllowed('groq')).toBe(false);
  });
});
