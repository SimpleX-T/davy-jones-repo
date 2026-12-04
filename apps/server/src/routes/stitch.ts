// POST /api/stitch (SSE), POST /api/stitch/select, POST /api/stitch/reroll.
// stitching-pipeline task 13.1, lab-and-reveal § Donor Reroll Route.
import type { FastifyPluginAsync, FastifyReply } from 'fastify';
import {
  StitchRequestSchema,
  StitchRerollRequestSchema,
  StitchSelectRequestSchema,
  type StitchEvent,
} from '@djr/shared';
import {
  isTerminal,
  StitchConflictError,
  type LoggedEvent,
  type StitchService,
} from '../services/fusion/service';

export const SSE_HEARTBEAT_MS = 15_000;

const sseFrame = ({ seq, event }: LoggedEvent) => `id: ${seq}\ndata: ${JSON.stringify(event)}\n\n`;

function conflict(reply: FastifyReply, err: unknown) {
  if (err instanceof StitchConflictError)
    return reply.code(err.status).send({ error: err.message });
  throw err;
}

export const stitchRoutes: FastifyPluginAsync<{
  stitch: StitchService;
  heartbeatMs?: number;
}> = async (app, { stitch, heartbeatMs = SSE_HEARTBEAT_MS }) => {
  app.post('/api/stitch', async (req, reply) => {
    const body = StitchRequestSchema.safeParse(req.body);
    if (!body.success)
      return reply.code(400).send({ error: body.error.issues.map((i) => i.message).join('; ') });
    const { sessionId, skeletonRepo, donors } = body.data;
    const header = req.headers['last-event-id'];
    const reconnect = header !== undefined;
    const lastId = Math.max(0, Number(header) || 0);

    const before = stitch.store.get(sessionId);
    const expired = before !== null && stitch.isExpired(before);
    let row;
    try {
      row = expired ? before : stitch.open(sessionId, skeletonRepo, donors);
    } catch (err) {
      return conflict(reply, err);
    }

    reply.hijack();
    const raw = reply.raw;
    raw.writeHead(200, {
      ...(reply.getHeaders() as Record<string, string>),
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
      'Cross-Origin-Resource-Policy': 'cross-origin',
    });

    let last = lastId;
    let closed = false;
    const sub: { off?: () => void } = {}; // declared early: close() may run before subscribing
    const heartbeat = setInterval(() => raw.write(': keep-alive\n\n'), heartbeatMs);
    const close = () => {
      if (closed) return;
      closed = true;
      clearInterval(heartbeat);
      sub.off?.();
      raw.end();
    };
    const send = (m: LoggedEvent) => {
      if (closed || m.seq <= last) return;
      last = m.seq;
      raw.write(sseFrame(m));
      if (isTerminal(m.event)) close();
    };
    raw.on('close', close);

    if (expired) {
      const event: StitchEvent = { type: 'stitch_failed', reason: 'session_expired' };
      raw.write(sseFrame({ seq: last + 1, event }));
      return close();
    }

    // Subscribe before replaying so nothing falls between the two; `send` de-duplicates by seq.
    sub.off = stitch.subscribe(sessionId, send);
    // A fresh POST to a failed session retries it: earlier failures are not replayed.
    const retrying = !reconnect && !!row.state.failure && !stitch.isRunning(sessionId);
    for (const m of stitch.store.eventsAfter(sessionId, lastId)) {
      if (retrying && m.event.type === 'stitch_failed') {
        last = Math.max(last, m.seq);
        continue;
      }
      send(m);
    }
    if (closed) return;

    if (row.stage === 'complete') {
      // Everything was already delivered: repeat the outcome once and close.
      raw.write(
        sseFrame({
          seq: last,
          event: { type: 'stitch_complete', sessionId, creatureId: row.creatureId! },
        }),
      );
      return close();
    }
    void stitch.ensureRunning(sessionId);
  });

  app.post('/api/stitch/select', async (req, reply) => {
    const body = StitchSelectRequestSchema.safeParse(req.body);
    if (!body.success)
      return reply.code(400).send({ error: body.error.issues.map((i) => i.message).join('; ') });
    try {
      return await stitch.select(body.data.sessionId, body.data.skeletonRepo);
    } catch (err) {
      return conflict(reply, err);
    }
  });

  app.post('/api/stitch/reroll', async (req, reply) => {
    const body = StitchRerollRequestSchema.safeParse(req.body);
    if (!body.success)
      return reply.code(400).send({ error: body.error.issues.map((i) => i.message).join('; ') });
    try {
      return stitch.reroll(body.data.sessionId, body.data.organ);
    } catch (err) {
      return conflict(reply, err);
    }
  });
};
