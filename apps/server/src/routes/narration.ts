// POST /api/narration (SSE): streams grounded captain narration sentences with evidence highlights.
import type { FastifyPluginAsync } from 'fastify';
import { NarrationRequestSchema, type NarrationEvent } from '@djr/shared';
import type { PipelineLlm } from '../services/fusion/llm';
import { generateCaptainNarration } from '../services/narration/captain';

const frame = (e: NarrationEvent) => `data: ${JSON.stringify(e)}\n\n`;

export const narrationRoutes: FastifyPluginAsync<{ llm?: PipelineLlm }> = async (app, { llm }) => {
  app.post('/api/narration', async (req, reply) => {
    const parsed = NarrationRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply
        .code(400)
        .send({ error: 'bad_input', message: parsed.error.issues.map((i) => i.message).join('; ') });
    }

    const { autopsy, promptVersion } = parsed.data;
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

    try {
      const lines = await generateCaptainNarration(autopsy, promptVersion, llm);
      for (const line of lines) {
        if (raw.destroyed) break;
        raw.write(
          frame({
            type: 'sentence',
            index: line.index,
            text: line.text,
            evidenceLabels: line.evidenceLabels,
          }),
        );
      }
      if (!raw.destroyed) {
        raw.write(frame({ type: 'complete', total: lines.length }));
      }
    } catch (err) {
      app.log.warn({ err }, 'narration failed');
      if (!raw.destroyed) {
        raw.write(
          frame({
            type: 'error',
            message: 'The fog swallowed the captain’s voice.',
          }),
        );
      }
    } finally {
      raw.end();
    }
  });
};
