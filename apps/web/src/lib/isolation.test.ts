import { afterEach, describe, expect, it, vi } from 'vitest';
import { isIsoPath, requireIsolation, stripIso, withIso } from './isolation';
import { parseRoute } from '@/state/journey';

const loc = (pathname: string) => ({ pathname, search: '?x=1', hash: '', replace: vi.fn() });

describe('isolation', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('strips and keeps the /iso prefix', () => {
    expect(isIsoPath('/iso/creature/c1')).toBe(true);
    expect(isIsoPath('/isolate')).toBe(false);
    expect(stripIso('/iso/creature/c1')).toBe('/creature/c1');
    expect(stripIso('/iso')).toBe('/');
    expect(withIso('/creature/c1', '/iso/lab/s')).toBe('/iso/creature/c1');
    expect(withIso('/creature/c1', '/lab/s')).toBe('/creature/c1');
  });

  it('routes parse the same with or without the prefix', () => {
    expect(parseRoute('/iso/creature/c1')).toEqual(parseRoute('/creature/c1'));
    expect(parseRoute('/iso/lab/s/awakening/c')).toEqual({
      kind: 'awakening',
      sessionId: 's',
      creatureId: 'c',
    });
  });

  it('reloads under /iso once, then reports unavailable instead of looping', () => {
    vi.stubGlobal('crossOriginIsolated', false);
    const a = loc('/creature/c1');
    expect(requireIsolation(a)).toBe('reloading');
    expect(a.replace).toHaveBeenCalledWith('/iso/creature/c1?x=1');
    const b = loc('/iso/creature/c1');
    expect(requireIsolation(b)).toBe('unavailable');
    expect(b.replace).not.toHaveBeenCalled();
    vi.stubGlobal('crossOriginIsolated', true);
    expect(requireIsolation(loc('/creature/c1'))).toBe('isolated');
  });
});
