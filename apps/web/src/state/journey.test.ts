import { describe, expect, it, vi } from 'vitest';
import type { Autopsy, DonorAssignment } from '@djr/shared';
import { WRECK_FIXTURES } from '@/lib/mock/wrecks';
import { DONOR_POOL } from '@/lib/mock/lab';
import {
  INITIAL_JOURNEY,
  journeyReducer,
  parseRoute,
  routeToEvent,
  urlForState,
  type JourneyEvent,
  type JourneyState,
} from './journey';

const w = WRECK_FIXTURES;
const targets = w.map((x) => ({ owner: x.owner, repo: x.repo, autopsy: null, traits: null }));
const run = (events: JourneyEvent[], s: JourneyState = INITIAL_JOURNEY) =>
  events.reduce(journeyReducer, s);
const arrive = (i: number): JourneyEvent => ({
  type: 'WRECK_ARRIVED',
  autopsy: w[i]!.autopsy as Autopsy,
  traits: w[i]!.traits,
});

describe('journey reducer', () => {
  it('harbor → voyage → wreck → pass on to the next wreck, then back to harbor', () => {
    let s = run([{ type: 'VOYAGE_START', wrecks: targets }, arrive(0)]);
    expect(s.current).toBe('wreck');
    expect(s.wrecks[0]!.autopsy?.repoId).toBe('drowned-fleet/lantern-cms');
    s = journeyReducer(s, { type: 'PASS_ON' });
    expect(s).toMatchObject({ current: 'voyage', currentIndex: 1, lastEmitted: 'voyage:pass' });
    s = run([arrive(1), { type: 'PASS_ON' }, arrive(2), { type: 'PASS_ON' }], s);
    expect(s.current).toBe('harbor');
  });

  it('put to rest keeps the autopsy and returns to the voyage at the next wreck', () => {
    let s = run([{ type: 'VOYAGE_START', wrecks: targets }, arrive(0), { type: 'PUT_TO_REST' }]);
    expect(s.current).toBe('rest');
    expect(s.wrecks[0]!.autopsy).not.toBeNull();
    s = journeyReducer(s, { type: 'REST_CANCEL' });
    expect(s.current).toBe('wreck');
    s = run([{ type: 'PUT_TO_REST' }, { type: 'REST_COMPLETE' }], s);
    expect(s).toMatchObject({ current: 'voyage', currentIndex: 1 });
  });

  it('revive → lab → awakening → reveal, with donors and attachments', () => {
    const brain = DONOR_POOL.Brain![0] as DonorAssignment;
    let s = run([
      { type: 'VOYAGE_START', wrecks: targets },
      arrive(0),
      { type: 'REVIVE', sessionId: 'lab-1' },
    ]);
    expect(s.current).toBe('lab');
    expect(s.lab.sessionId).toBe('lab-1');
    s = run(
      [
        { type: 'LAB_DONORS', donors: [brain] },
        { type: 'ORGAN_ATTACHED', organ: 'Brain' },
        { type: 'ORGAN_ATTACHED', organ: 'Brain' },
      ],
      s,
    );
    expect(s.lab.attachedOrgans).toEqual(['Brain']);
    // An attached donor can no longer be rerolled.
    s = journeyReducer(s, { type: 'DONOR_REPLACED', donor: DONOR_POOL.Brain![1]! });
    expect(s.lab.donors.Brain?.repoId).toBe(brain.repoId);
    s = run([{ type: 'STITCH_STARTED' }, { type: 'LAB_COMPLETE', creatureId: 'c-1' }], s);
    expect(s.current).toBe('awakening');
    expect(urlForState(s)).toBe('/lab/lab-1/awakening/c-1');
    s = journeyReducer(s, { type: 'AWAKENING_COMPLETE', creatureId: 'c-1' });
    expect(s.current).toBe('reveal');
    expect(urlForState(s)).toBe('/creature/c-1');
  });

  it('ignores invalid transitions (e.g. harbor → reveal)', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(journeyReducer(INITIAL_JOURNEY, { type: 'AWAKENING_COMPLETE', creatureId: 'x' })).toBe(
      INITIAL_JOURNEY,
    );
    expect(journeyReducer(INITIAL_JOURNEY, { type: 'REVIVE' })).toBe(INITIAL_JOURNEY);
    warn.mockRestore();
  });

  it('awakening retry preserves the session and returns to the lab', () => {
    let s = run([{ type: 'RESTORE_AWAKENING', sessionId: 'lab-9', creatureId: 'c' }]);
    s = journeyReducer(s, { type: 'AWAKENING_RETRY' });
    expect(s).toMatchObject({ current: 'lab', sessionId: 'lab-9' });
    expect(s.lab.skipCinematic).toBe(true);
  });
});

describe('routes', () => {
  it('parses and restores every linkable state', () => {
    expect(parseRoute('/wreck/a/b')).toEqual({ kind: 'wreck', owner: 'a', repo: 'b' });
    expect(parseRoute('/lab/s1')).toEqual({ kind: 'lab', sessionId: 's1' });
    expect(parseRoute('/lab/s1/awakening/c1')).toEqual({
      kind: 'awakening',
      sessionId: 's1',
      creatureId: 'c1',
    });
    expect(parseRoute('/creature/c1')).toEqual({ kind: 'creature', creatureId: 'c1' });
    expect(parseRoute('/nope')).toEqual({ kind: 'harbor' });
    const s = run([routeToEvent(parseRoute('/wreck/a/b'))!]);
    expect(s).toMatchObject({ current: 'voyage', wrecks: [{ owner: 'a', repo: 'b' }] });
    const c = run([routeToEvent(parseRoute('/creature/c1'))!]);
    expect(c.reveal).toMatchObject({ creatureId: 'c1', skipCinematic: true });
  });
});
