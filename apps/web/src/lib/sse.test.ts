import { describe, expect, it } from 'vitest';
import { parseSSE } from './sse';

function stream(chunks: string[]): ReadableStream<Uint8Array> {
  const enc = new TextEncoder();
  return new ReadableStream({
    start(c) {
      chunks.forEach((s) => c.enqueue(enc.encode(s)));
      c.close();
    },
  });
}

describe('parseSSE', () => {
  it('parses events split across chunks, ids, comments and multi-line data', async () => {
    const out = [];
    for await (const m of parseSSE(
      stream(['id: 1\ndata: {"a"', ':1}\n\n: ping\n\nevent: x\ndata: l1\r\ndata: l2\n\n']),
    ))
      out.push(m);
    expect(out).toEqual([
      { event: 'message', data: '{"a":1}', id: '1' },
      { event: 'x', data: 'l1\nl2', id: '1' },
    ]);
  });
});
