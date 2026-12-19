// POST /api/tts: expressive neural speech for Captain & Creature.
// Primary (when HUGGINGFACE_API_KEY / HF_TOKEN is set): Hugging Face Kokoro neural TTS
//   - Captain: `am_fenrir` (deep, gravelly, theatrical fantasy narrator, speed 0.90)
//   - Creature: `am_puck` (halting, eerie, expressive newly-awakened voice, speed 0.78)
// Fallback (zero key): Microsoft Edge Neural TTS (`en-GB-RyanNeural` / `en-US-AnaNeural`).
// Cached in memory so repeat lines play with zero latency.
import type { FastifyPluginAsync } from 'fastify';
import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';
import { z } from 'zod';
import type { Env } from '../env';

const TtsRequestSchema = z.object({
  text: z.string().min(1).max(600),
  voice: z.enum(['captain', 'creature']).default('captain'),
});

const KOKORO_URL = 'https://router.huggingface.co/fal-ai/fal-ai/kokoro/american-english';
const KOKORO_PROFILES = {
  captain: { voice: 'am_fenrir', speed: 0.9 },
  creature: { voice: 'am_puck', speed: 0.78 },
} as const;

const EDGE_PROFILES = {
  captain: { name: 'en-GB-RyanNeural', pitch: '-14Hz', rate: '-6%' },
  creature: { name: 'en-US-AnaNeural', pitch: '+6Hz', rate: '-16%' },
} as const;

interface CachedAudio {
  data: Buffer;
  contentType: string;
}

const audioCache = new Map<string, CachedAudio>();
const MAX_CACHE_ITEMS = 160;
let kokoroCooldownUntil = 0;
const KOKORO_COOLDOWN_MS = 5 * 60_000;

function cacheSet(key: string, entry: CachedAudio) {
  if (audioCache.size >= MAX_CACHE_ITEMS) {
    const oldest = audioCache.keys().next().value;
    if (oldest) audioCache.delete(oldest);
  }
  audioCache.set(key, entry);
}

async function synthesizeKokoro(
  text: string,
  voice: 'captain' | 'creature',
  hfToken: string,
): Promise<CachedAudio> {
  const profile = KOKORO_PROFILES[voice];
  const res = await fetch(KOKORO_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${hfToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      prompt: text,
      voice: profile.voice,
      speed: profile.speed,
    }),
    signal: AbortSignal.timeout(4_500),
  });
  if (!res.ok) throw new Error(`Kokoro HTTP ${res.status}`);
  const body = (await res.json()) as { audio?: { url?: string; content_type?: string } };
  const audioUrl = body.audio?.url;
  if (!audioUrl) throw new Error('Kokoro returned no audio URL');
  const wavRes = await fetch(audioUrl, { signal: AbortSignal.timeout(6_000) });
  if (!wavRes.ok) throw new Error(`Kokoro audio fetch HTTP ${wavRes.status}`);
  const data = Buffer.from(await wavRes.arrayBuffer());
  return { data, contentType: body.audio?.content_type ?? 'audio/wav' };
}

async function synthesizeEdge(text: string, voice: 'captain' | 'creature'): Promise<CachedAudio> {
  const profile = EDGE_PROFILES[voice];
  const engine = new MsEdgeTTS();
  await engine.setMetadata(profile.name, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
  const { audioStream } = engine.toStream(text, {
    pitch: profile.pitch,
    rate: profile.rate,
  });

  const chunks: Buffer[] = [];
  await new Promise<void>((resolve, reject) => {
    audioStream.on('data', (chunk: Buffer | Uint8Array) => chunks.push(Buffer.from(chunk)));
    audioStream.on('end', resolve);
    audioStream.on('error', reject);
  });

  return { data: Buffer.concat(chunks), contentType: 'audio/mpeg' };
}

export const ttsRoutes: FastifyPluginAsync<{ env?: Env }> = async (app, { env }) => {
  const hfToken = env?.HUGGINGFACE_API_KEY ?? env?.HF_TOKEN;

  app.post('/api/tts', async (req, reply) => {
    const parsed = TtsRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: 'bad_input',
        message: parsed.error.issues.map((i) => i.message).join('; '),
      });
    }

    const text = parsed.data.text.trim();
    const voice = parsed.data.voice;
    const key = `${hfToken ? 'kokoro' : 'edge'}:${voice}:${text}`;
    const hit = audioCache.get(key);
    if (hit) {
      reply.header('Content-Type', hit.contentType);
      reply.header('Cache-Control', 'public, max-age=86400');
      return reply.send(hit.data);
    }

    let result: CachedAudio | null = null;
    if (hfToken && Date.now() >= kokoroCooldownUntil) {
      try {
        result = await synthesizeKokoro(text, voice, hfToken);
      } catch (err) {
        kokoroCooldownUntil = Date.now() + KOKORO_COOLDOWN_MS;
        app.log.warn({ err }, 'Kokoro HF TTS failed; cooling down 5m and using Edge Neural TTS');
      }
    }

    if (!result) {
      try {
        result = await synthesizeEdge(text, voice);
      } catch (err) {
        app.log.warn({ err }, 'Edge Neural TTS failed; client will fall back to Web Speech');
        return reply
          .code(503)
          .send({ error: 'tts_unavailable', message: 'Voice engine unavailable.' });
      }
    }

    if (!result.data.length) return reply.code(204).send();
    cacheSet(key, result);
    reply.header('Content-Type', result.contentType);
    reply.header('Cache-Control', 'public, max-age=86400');
    return reply.send(result.data);
  });
};
