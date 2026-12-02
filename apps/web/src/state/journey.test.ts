import { describe, expect, it } from 'vitest';
import { useJourney } from './journey';

describe('journey store skeleton', () => {
  it('starts in the harbor', () => {
    expect(useJourney.getState().current).toBe('harbor');
  });
});
