import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { ORGANS, type Organ, type StitchEvent } from '@djr/shared';
import { INITIAL_STITCH, stitchReducer } from './stitch-progress';

const run = (events: StitchEvent[]) => events.reduce((s, e) => stitchReducer(s, e), INITIAL_STITCH);

describe('suture state machine (lab 17.3)', () => {
  it('file_started → pulsing, file_written → dim-green, organ_attached → electric-blue', () => {
    let s = run([{ type: 'file_started', path: 'App.js', organ: 'Face' }]);
    expect(s.sutures.Face).toBe('pulsing');
    s = stitchReducer(s, { type: 'file_written', path: 'App.js', organ: 'Face', donorId: 'a/b' });
    expect(s.sutures.Face).toBe('dim-green');
    expect(s.nodes.Face).toBe(1);
    s = stitchReducer(s, { type: 'organ_attached', organ: 'Face', filePaths: ['App.js'] });
    expect(s.sutures.Face).toBe('electric-blue');
  });

  it('organ_attached for Face does not change Brain', () => {
    const s = run([
      { type: 'file_started', path: 'brain.js', organ: 'Brain' },
      { type: 'organ_attached', organ: 'Face', filePaths: [] },
    ]);
    expect(s.sutures.Brain).toBe('pulsing');
  });

  it('replayed events never move a suture backwards, and complete/failed are flagged', () => {
    const s = run([
      { type: 'organ_attached', organ: 'Arms', filePaths: [] },
      { type: 'file_started', path: 'arms.js', organ: 'Arms' },
      { type: 'stitch_failed', reason: 'donor vanished' },
    ]);
    expect(s.sutures.Arms).toBe('electric-blue');
    expect(s).toMatchObject({ isFailed: true, failureReason: 'donor vanished' });
    expect(run([{ type: 'stitch_complete', sessionId: 's', creatureId: 'c' }])).toMatchObject({
      isComplete: true,
      creatureId: 'c',
    });
  });
});

const organ = fc.constantFrom<Organ>(...ORGANS);
const event: fc.Arbitrary<StitchEvent> = fc.oneof(
  organ.map((o) => ({ type: 'file_started' as const, path: 'f', organ: o })),
  organ.map((o) => ({ type: 'file_written' as const, path: 'f', organ: o, donorId: 'd' })),
  organ.map((o) => ({ type: 'organ_attached' as const, organ: o, filePaths: [] })),
  fc.constant({ type: 'generation_complete' as const }),
);

describe('Property 2: Suture State Ordering (lab 17.2)', () => {
  it('no organ is electric-blue unless an organ_attached for it was received', () => {
    fc.assert(
      fc.property(fc.array(event, { maxLength: 60 }), (events) => {
        const s = run(events);
        for (const o of ORGANS) {
          if (s.sutures[o] === 'electric-blue') {
            expect(events.some((e) => e.type === 'organ_attached' && e.organ === o)).toBe(true);
          }
        }
      }),
    );
  });
});
