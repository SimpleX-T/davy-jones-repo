// POST /api/awaken as an event source (awakening task 13): validated events, Last-Event-ID
// tracking, reconnect after 2 s, subscribe/disconnect.
import type { AwakeningEvent, ErrorBundlePost } from '@djr/shared';
import { api } from '@/lib/api';

const RECONNECT_MS = 2000;
const MAX_RECONNECTS = 5;

export type ConsumerStatus = 'connecting' | 'open' | 'reconnecting' | 'closed' | 'lost';

export class AwakeningEventConsumer {
  private handlers = new Set<(e: AwakeningEvent) => void>();
  private statusHandlers = new Set<(s: ConsumerStatus) => void>();
  private abort = new AbortController();
  private lastEventId: string | undefined;
  private finished = false;

  constructor(private readonly req: { sessionId: string; creatureId: string }) {}

  onEvent(handler: (e: AwakeningEvent) => void): () => void {
    this.handlers.add(handler);
    return () => this.handlers.delete(handler);
  }

  onStatus(handler: (s: ConsumerStatus) => void): () => void {
    this.statusHandlers.add(handler);
    return () => this.statusHandlers.delete(handler);
  }

  private status(s: ConsumerStatus) {
    this.statusHandlers.forEach((h) => h(s));
  }

  async connect(): Promise<void> {
    for (let attempt = 0; attempt <= MAX_RECONNECTS && !this.abort.signal.aborted; attempt++) {
      try {
        this.status(attempt ? 'reconnecting' : 'connecting');
        for await (const { event, id } of api.awaken(
          this.req,
          this.abort.signal,
          this.lastEventId,
        )) {
          this.status('open');
          if (id) this.lastEventId = id;
          if (
            event.type === 'awakening_complete' ||
            event.type === 'awakening_capped' ||
            event.type === 'awakening_failed'
          ) {
            this.finished = true;
          }
          this.handlers.forEach((h) => h(event));
        }
        if (this.finished || this.abort.signal.aborted) break;
        throw new Error('stream ended early');
      } catch (err) {
        if (this.abort.signal.aborted) return;
        console.warn('[awaken] connection lost, reconnecting', err);
        this.status('reconnecting');
        await new Promise((r) => setTimeout(r, RECONNECT_MS));
      }
    }
    // 'lost' = gave up reconnecting before a terminal event (shown as a failure by the act).
    if (!this.abort.signal.aborted) this.status(this.finished ? 'closed' : 'lost');
  }

  async postErrors(body: ErrorBundlePost): Promise<void> {
    try {
      await api.postErrors(body);
    } catch (err) {
      console.error('[awaken] could not post the error bundle', err);
    }
  }

  disconnect(): void {
    this.abort.abort();
    this.handlers.clear();
    this.statusHandlers.clear();
  }
}
