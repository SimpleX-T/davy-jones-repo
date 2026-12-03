import type { FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';
import { StitchSelectResponseSchema, type StitchEvent } from '@djr/shared';
import { stitchRoutes } from '@/routes/stitch';
import Fastify from 'fastify';
import { SKELETON_REPO, stitchHarness } from '../helpers/stitch-harness';

let app: FastifyInstance | undefined;
afterEach(async () => {
  await app?.close();
  app = undefined;
});

async function boot(now?: () => Date) {
  const h = stitchHarness(undefined, now);
  app = Fastify();
  await app.register(stitchRoutes, { stitch: h.service, heartbeatMs: 60_000 });
  return h;
}

function parseSse(payload: string): { id: number; event: StitchEvent }[] {
  return payload
    .split('\n\n')
    .filter((f) => f.startsWith('id: '))
    .map((f) => {
      const [idLine, dataLine] = f.split('\n');
      return { id: Number(idLine!.slice(4)), event: JSON.parse(dataLine!.slice(6)) as StitchEvent };
    });
}

const stitchReq = (sessionId: string, headers: Record<string, string> = {}, extra = {}) =>
  app!.inject({
    method: 'POST',
    url: '/api/stitch',
    headers,
    payload: { sessionId, skeletonRepo: SKELETON_REPO, ...extra },
  });

describe('POST /api/stitch (task 13.2)', () => {
  it('streams text/event-stream frames with sequential ids, ending at stitch_complete', async () => {
    await boot();
    const res = await stitchReq('r1');
    expect(res.headers['content-type']).toBe('text/event-stream');
    expect(res.headers['cache-control']).toBe('no-cache');
    const frames = parseSse(res.payload);
    expect(frames.map((f) => f.id)).toEqual(frames.map((_, i) => i + 1));
    expect(frames.at(-1)!.event.type).toBe('stitch_complete');
  });

  it('Last-Event-ID: 3 replays only events after 3', async () => {
    await boot();
    const all = parseSse((await stitchReq('r2')).payload);
    const again = parseSse((await stitchReq('r2', { 'last-event-id': '3' })).payload);
    expect(again[0]!.id).toBe(4);
    expect(again.map((f) => f.event)).toEqual(all.slice(3).map((f) => f.event));
  });

  it('a reconnect after 30 minutes of inactivity gets stitch_failed { reason: "session_expired" }', async () => {
    let t = Date.UTC(2026, 11, 3, 12);
    const h = await boot(() => new Date(t));
    h.store.open('r3', SKELETON_REPO); // created, never run
    t += 31 * 60_000;
    const frames = parseSse((await stitchReq('r3', { 'last-event-id': '0' })).payload);
    expect(frames.map((f) => f.event)).toEqual([
      { type: 'stitch_failed', reason: 'session_expired' },
    ]);
  });

  it('rejects a bad body and a session reused for another repo', async () => {
    await boot();
    expect(
      (await app!.inject({ method: 'POST', url: '/api/stitch', payload: { sessionId: 'x' } }))
        .statusCode,
    ).toBe(400);
    await stitchReq('r4');
    const res = await app!.inject({
      method: 'POST',
      url: '/api/stitch',
      payload: { sessionId: 'r4', skeletonRepo: 'other/repo' },
    });
    expect(res.statusCode).toBe(409);
  });
});

describe('select → reroll → stitch (lab flow)', () => {
  it('selects seven donors, rerolls one to the next-furthest, then stitches with that line-up', async () => {
    await boot();
    const sel = StitchSelectResponseSchema.parse(
      (
        await app!.inject({
          method: 'POST',
          url: '/api/stitch/select',
          payload: { sessionId: 'lab', skeletonRepo: SKELETON_REPO },
        })
      ).json(),
    );
    expect(sel.donors).toHaveLength(7);
    expect(sel.donors.every((d) => d.summary.length > 0)).toBe(true);
    const face = sel.donors.find((d) => d.organ === 'Face')!;

    const r1 = await app!.inject({
      method: 'POST',
      url: '/api/stitch/reroll',
      payload: { sessionId: 'lab', organ: 'Face' },
    });
    const swapped = r1.json().donor;
    expect(swapped.repoId).not.toBe(face.repoId);
    expect(swapped.cosineDistance).toBeLessThanOrEqual(face.cosineDistance);

    // Two Face donors are now discarded/used; the pool has three, so the next reroll still works, the one after fails.
    expect(
      (
        await app!.inject({
          method: 'POST',
          url: '/api/stitch/reroll',
          payload: { sessionId: 'lab', organ: 'Face' },
        })
      ).statusCode,
    ).toBe(200);
    const none = await app!.inject({
      method: 'POST',
      url: '/api/stitch/reroll',
      payload: { sessionId: 'lab', organ: 'Face' },
    });
    expect(none.statusCode).toBe(409);
    expect(none.json()).toEqual({ error: 'No alternative donors available for this organ' });

    const frames = parseSse((await stitchReq('lab')).payload);
    expect(frames.at(-1)!.event.type).toBe('stitch_complete');
    const reroll = await app!.inject({
      method: 'POST',
      url: '/api/stitch/reroll',
      payload: { sessionId: 'lab', organ: 'Eyes' },
    });
    expect(reroll.statusCode).toBe(409);
  });

  it('client-sent donors outside the pool (or under a bad licence) fail with invalid_donors', async () => {
    await boot();
    const sel = (
      await app!.inject({
        method: 'POST',
        url: '/api/stitch/select',
        payload: { sessionId: 'evil', skeletonRepo: SKELETON_REPO },
      })
    ).json();
    const donors = sel.donors.map(
      (d: { organ: string; repoId: string; license: string; cosineDistance: number }) => ({
        ...d,
        embedding: [],
        ...(d.organ === 'Brain' ? { repoId: 'gpl/brain', license: 'MIT' } : {}),
      }),
    );
    const frames = parseSse((await stitchReq('evil', {}, { donors })).payload);
    expect(frames.at(-1)!.event).toEqual({ type: 'stitch_failed', reason: 'invalid_donors' });
  });
});
