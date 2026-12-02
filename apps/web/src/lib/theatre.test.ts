import { describe, expect, it, vi } from 'vitest';
import { CameraDirector } from '@/scenes/stage/camera-director';
import { tierForFps } from '@/scenes/stage/QualitySampler';
import { loadActProject, shotLength, staticValues, type ShotSpec } from './theatre';

const shots: ShotSpec[] = [
  {
    id: 'establishing',
    letterboxed: true,
    keys: [{ t: 0, pos: [0, 5, 20], target: [0, 0, 0], fov: 50 }],
  },
  {
    id: 'dolly',
    letterboxed: true,
    keys: [
      { t: 0, pos: [0, 2, 10], target: [0, 1, 0], ease: 'linear' },
      { t: 4, pos: [4, 2, 6], target: [0, 1, 0], fov: 30 },
    ],
  },
];

describe('theatre project state', () => {
  it('compiles shots into a state Theatre accepts and interpolates', () => {
    const { sheets } = loadActProject('test-a', shots);
    const dolly = sheets.get('dolly')!;
    dolly.sheet.sequence.position = 4;
    expect(dolly.camera.value.px).toBeCloseTo(4);
    expect(dolly.camera.value.fov).toBeCloseTo(30);
    dolly.sheet.sequence.position = 2;
    expect(dolly.camera.value.px).toBeGreaterThan(0.5);
    expect(dolly.camera.value.px).toBeLessThan(3.5);
  });

  it('shotLength and staticValues read the keys', () => {
    expect(shotLength(shots[1]!)).toBe(4);
    expect(staticValues(shots[1]!).pz).toBe(6);
    expect(staticValues(shots[1]!, 'start').pz).toBe(10);
  });
});

describe('CameraDirector', () => {
  it('drives the sequence from narration time and skips to the interaction frame', () => {
    const d = new CameraDirector({ act: 'test-b', shots, fallback: 'establishing' });
    void d.transitionTo('dolly', { play: false });
    d.advanceToTime(4);
    expect(d.values()?.px).toBeCloseTo(4);
    d.advanceToTime(0);
    d.skipToInteraction();
    expect(d.values()?.pz).toBeCloseTo(6);
  });

  it('falls back to the static establishing shot when a sequence is missing', () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    const d = new CameraDirector({ act: 'test-c', shots, fallback: 'establishing' });
    const failed = vi.fn();
    d.onSequenceFailed(failed);
    void d.transitionTo('nope');
    expect(failed).toHaveBeenCalledWith('nope');
    expect(d.values()?.pz).toBe(20);
    err.mockRestore();
  });

  it('reduced motion holds the final framing', () => {
    const d = new CameraDirector({
      act: 'test-d',
      shots,
      fallback: 'establishing',
      reducedMotion: true,
    });
    void d.transitionTo('dolly');
    expect(d.values()?.px).toBeCloseTo(4);
  });
});

describe('quality tier thresholds', () => {
  it('maps fps to tiers (low below 45, Req 1.9)', () => {
    expect(tierForFps(60)).toBe('high');
    expect(tierForFps(50)).toBe('medium');
    expect(tierForFps(45)).toBe('medium');
    expect(tierForFps(44.9)).toBe('low');
  });
});
