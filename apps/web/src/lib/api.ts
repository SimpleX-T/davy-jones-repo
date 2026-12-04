// Typed API client. Every response is validated against the @djr/shared schemas.
// Defaults to the real Fastify server (/api/* proxied in dev, VITE_API_URL in production).
// Set VITE_MOCK_API=true for offline/mocked E2E test runs.
import {
  AwakeningEventSchema,
  CreatureDataSchema,
  DiagnosisSchema,
  DonorAssignmentSchema,
  FleetResponseSchema,
  mapTraitsFromAutopsy,
  NarrationEventSchema,
  NotDeadSchema,
  OrganSchema,
  StitchEventSchema,
  AutopsySchema,
  CharacterTraitsSchema,
  type Autopsy,
  type AwakeningEvent,
  type CharacterTraits,
  type CreatureData,
  type Diagnosis,
  type DonorAssignment,
  type ErrorBundlePost,
  type FleetResponse,
  type NarrationEvent,
  type NarrationRequest,
  type Organ,
  type StitchEvent,
  type StitchRequest,
  ORGANS,
} from '@djr/shared';
import { z, type ZodType, type ZodTypeDef } from 'zod';
import { mockApi } from './mock/mock-api';
import { parseSSE } from './sse';

const API_BASE = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') ?? '';

export const USE_MOCKS = import.meta.env.VITE_MOCK_API === 'true';

export function apiUrl(path: string): string {
  return `${API_BASE}${path}`;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly body: unknown = null,
  ) {
    super(message);
  }
}

async function request<T>(
  path: string,
  schema: ZodType<T, ZodTypeDef, unknown>,
  init?: RequestInit,
): Promise<T> {
  const res = await fetch(apiUrl(path), {
    credentials: 'include',
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
  });
  const body: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const b = (body ?? {}) as { error?: string; message?: string };
    throw new ApiError(
      res.status,
      b.error ?? `HTTP_${res.status}`,
      b.message ?? `${init?.method ?? 'GET'} ${path} → ${res.status}`,
      body,
    );
  }
  return schema.parse(body);
}

export async function getJson<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(apiUrl(path), { credentials: 'include', ...init });
  if (!res.ok) throw new Error(`${init?.method ?? 'GET'} ${path} → ${res.status}`);
  return (await res.json()) as T;
}

/** POST an SSE endpoint and yield schema-validated events (invalid events are logged and skipped). */
async function* postStream<T>(
  path: string,
  body: unknown,
  schema: ZodType<T, ZodTypeDef, unknown>,
  signal?: AbortSignal,
  lastEventId?: string,
): AsyncGenerator<{ event: T; id: string | null }> {
  const res = await fetch(apiUrl(path), {
    method: 'POST',
    credentials: 'include',
    signal,
    headers: {
      'Content-Type': 'application/json',
      Accept: 'text/event-stream',
      ...(lastEventId ? { 'Last-Event-ID': lastEventId } : {}),
    },
    body: JSON.stringify(body),
  });
  if (!res.ok || !res.body)
    throw new ApiError(res.status, `HTTP_${res.status}`, `POST ${path} → ${res.status}`);
  for await (const msg of parseSSE(res.body, signal)) {
    let json: unknown;
    try {
      json = JSON.parse(msg.data);
    } catch {
      console.warn(`[api] ${path}: non-JSON SSE data skipped`);
      continue;
    }
    const parsed = schema.safeParse(json);
    if (!parsed.success) {
      console.warn(`[api] ${path}: invalid event skipped`, parsed.error.issues);
      continue;
    }
    yield { event: parsed.data, id: msg.id };
  }
}

// ─── Contracts ───────────────────────────────────────────────────────────────

export const ShowcaseItemSchema = z.object({
  owner: z.string(),
  repo: z.string(),
  title: z.string().optional(),
  tagline: z.string().optional(),
  kind: z.enum(['wreck', 'startup']).optional(),
  language: z.string().optional(),
  stars: z.number().optional(),
  years: z.string().optional(),
  cause: z.string().optional(),
  seaMetaphor: z.string().optional(),
});
export type ShowcaseItem = z.infer<typeof ShowcaseItemSchema>;

export const AuthMeSchema = z.object({
  authenticated: z.boolean(),
  oauthConfigured: z.boolean().default(false),
  user: z
    .object({
      login: z.string(),
      avatarUrl: z.string(),
      scopes: z.array(z.string()),
    })
    .nullable(),
});
export type AuthMe = z.infer<typeof AuthMeSchema>;

export type WreckResult =
  | {
      kind: 'dead';
      autopsy: Autopsy;
      traits: CharacterTraits | null;
      audioPath?: string;
      owned?: boolean;
    }
  | { kind: 'not-dead'; message: string };

const WrappedWreckSchema = z.object({
  autopsy: AutopsySchema,
  traits: CharacterTraitsSchema.nullable().optional(),
  audioPath: z.string().optional(),
  owned: z.boolean().optional(),
});

const DirectExtrasSchema = z.object({
  traits: CharacterTraitsSchema.nullable().optional(),
  audioPath: z.string().optional(),
  owned: z.boolean().optional(),
});

export const LabSessionSchema = z.object({
  sessionId: z.string(),
  autopsy: AutopsySchema.optional(),
  characterTraits: CharacterTraitsSchema.nullable().optional(),
  donors: z
    .union([z.array(DonorAssignmentSchema), z.record(z.string(), DonorAssignmentSchema)])
    .transform((d) => (Array.isArray(d) ? d : Object.values(d))),
  attachments: z.array(OrganSchema).default([]),
});
export type LabSession = z.output<typeof LabSessionSchema>;

export function buildStitchRequest(
  sessionId: string,
  skeletonRepo: string,
  donors: Partial<Record<Organ, DonorAssignment>>,
  skeletonLicense = 'NOASSERTION',
): StitchRequest {
  return {
    sessionId,
    skeletonRepo,
    donors: ORGANS.map((organ) => {
      const d = donors[organ];
      return d
        ? {
            organ,
            repoId: d.repoId,
            cosineDistance: d.semanticDistance,
            license: d.spdxLicense,
            embedding: [],
          }
        : {
            organ,
            repoId: skeletonRepo,
            cosineDistance: 0,
            license: skeletonLicense,
            embedding: [],
          };
    }),
  };
}

export type RerollResult = { kind: 'ok'; donor: DonorAssignment } | { kind: 'exhausted' };

export interface PushRequest {
  repoName: string;
  description: string;
  isPrivate: boolean;
}

export const BuryResultSchema = z.object({
  success: z.literal(true),
  commitSha: z.string(),
  tombstoneUrl: z.string(),
});
export type BuryResult = z.infer<typeof BuryResultSchema>;
export const WreathResultSchema = z.object({
  cardUrl: z.string().min(1),
  shareUrl: z.string().min(1),
});
export type WreathResult = z.infer<typeof WreathResultSchema>;
export interface RestRequest {
  sessionId: string;
  repoId: string;
}

export function oauthUpgradeUrl(scope: string, returnTo: string): string {
  return apiUrl(
    `/api/auth/github?scope=${encodeURIComponent(scope)}&returnTo=${encodeURIComponent(returnTo)}`,
  );
}

export interface Api {
  showcase(): Promise<ShowcaseItem[]>;
  showcaseStartups?(): Promise<ShowcaseItem[]>;
  authMe?(): Promise<AuthMe>;
  authLogout?(): Promise<void>;
  fleet?(username: string): Promise<FleetResponse>;
  fleetMe?(): Promise<FleetResponse>;
  wreck(owner: string, repo: string): Promise<WreckResult>;
  narration(req: NarrationRequest, signal?: AbortSignal): AsyncIterable<NarrationEvent>;
  diagnosis(req: { sessionId: string; repoId: string; lastCommitSha: string }): Promise<Diagnosis>;
  labSession(sessionId: string, init?: { repoId: string; missing: Organ[] }): Promise<LabSession>;
  reroll(sessionId: string, organ: Organ): Promise<RerollResult>;
  stitch(
    req: StitchRequest,
    signal?: AbortSignal,
    lastEventId?: string,
  ): AsyncIterable<{ event: StitchEvent; id: string | null }>;
  awaken(
    req: { sessionId: string; creatureId: string },
    signal?: AbortSignal,
    lastEventId?: string,
  ): AsyncIterable<{ event: AwakeningEvent; id: string | null }>;
  postErrors(body: ErrorBundlePost): Promise<void>;
  creature(creatureId: string): Promise<CreatureData>;
  creatureZip(creatureId: string): Promise<Blob>;
  push(creatureId: string, req: PushRequest): Promise<{ repoUrl: string }>;
  bury(req: RestRequest): Promise<BuryResult>;
  burn(req: RestRequest & { typedConfirmation: string }): Promise<{ success: true }>;
  wreath(req: RestRequest): Promise<WreathResult>;
}

const realApi: Api = {
  showcase: () => request('/api/showcase/wrecks', z.array(ShowcaseItemSchema)),
  showcaseStartups: () => request('/api/showcase/startups', z.array(ShowcaseItemSchema)),
  authMe: () => request('/api/auth/me', AuthMeSchema),
  async authLogout() {
    await fetch(apiUrl('/api/auth/logout'), { method: 'POST', credentials: 'include' });
  },
  fleet: (username) =>
    request(`/api/fleet/${encodeURIComponent(username)}`, FleetResponseSchema),
  fleetMe: () => request('/api/fleet/me', FleetResponseSchema),

  async wreck(owner, repo) {
    const path =
      owner === 'startup'
        ? `/api/wreck/startup/${encodeURIComponent(repo)}`
        : `/api/wreck/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
    try {
      const res = await fetch(apiUrl(path), { credentials: 'include' });
      const body: unknown = await res.json().catch(() => null);
      if (!res.ok) {
        const b = (body ?? {}) as { error?: string; message?: string };
        if (b.error === 'NOT_DEAD') {
          return {
            kind: 'not-dead',
            message:
              b.message ??
              'That ship is still sailing. I deal in wrecks, not the living. Bring me something dead.',
          };
        }
        throw new ApiError(
          res.status,
          b.error ?? `HTTP_${res.status}`,
          b.message ?? `GET ${path} → ${res.status}`,
          body,
        );
      }

      // Handle NotDead response from server's WreckService
      const notDead = NotDeadSchema.safeParse(body);
      if (notDead.success) {
        return {
          kind: 'not-dead',
          message: `That ship is still sailing! ${notDead.data.repoId} was pushed recently. I deal in wrecks, not the living — bring me something dead.`,
        };
      }

      // Handle wrapped { autopsy, traits, owned }
      const wrapped = WrappedWreckSchema.safeParse(body);
      if (wrapped.success) {
        return {
          kind: 'dead',
          autopsy: wrapped.data.autopsy,
          traits: wrapped.data.traits ?? mapTraitsFromAutopsy({ autopsy: wrapped.data.autopsy }),
          audioPath: wrapped.data.audioPath,
          owned: wrapped.data.owned,
        };
      }

      // Handle bare Autopsy (+ optional traits/owned)
      const autopsy = AutopsySchema.parse(body);
      const extras = DirectExtrasSchema.safeParse(body);
      return {
        kind: 'dead',
        autopsy,
        traits: (extras.success ? extras.data.traits : null) ?? mapTraitsFromAutopsy({ autopsy }),
        audioPath: extras.success ? extras.data.audioPath : undefined,
        owned: extras.success ? extras.data.owned : undefined,
      };
    } catch (err) {
      if (err instanceof ApiError && err.code === 'NOT_DEAD')
        return { kind: 'not-dead', message: err.message };
      throw err;
    }
  },

  async *narration(req, signal) {
    for await (const { event } of postStream('/api/narration', req, NarrationEventSchema, signal))
      yield event;
  },

  diagnosis: (req) =>
    request('/api/diagnosis', DiagnosisSchema, { method: 'POST', body: JSON.stringify(req) }),

  labSession: (sessionId) =>
    request(`/api/session/${encodeURIComponent(sessionId)}`, LabSessionSchema),

  async reroll(sessionId, organ) {
    try {
      const r = await request('/api/lab/reroll', z.object({ donor: DonorAssignmentSchema }), {
        method: 'POST',
        body: JSON.stringify({ sessionId, organ }),
      });
      return { kind: 'ok', donor: r.donor };
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) return { kind: 'exhausted' };
      throw err;
    }
  },

  stitch: (req, signal, lastEventId) =>
    postStream('/api/stitch', req, StitchEventSchema, signal, lastEventId),
  awaken: (req, signal, lastEventId) =>
    postStream('/api/awaken', req, AwakeningEventSchema, signal, lastEventId),

  async postErrors(body) {
    await request('/api/awaken/errors', z.unknown(), {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },

  creature: (id) => request(`/api/creature/${encodeURIComponent(id)}`, CreatureDataSchema),

  async creatureZip(id) {
    const res = await fetch(apiUrl(`/api/creature/${encodeURIComponent(id)}/zip`), {
      credentials: 'include',
    });
    if (!res.ok) {
      const b = (await res.json().catch(() => ({}))) as { message?: string };
      throw new ApiError(
        res.status,
        `HTTP_${res.status}`,
        b.message ?? `ZIP export failed (${res.status})`,
      );
    }
    return res.blob();
  },

  push: (id, req) =>
    request(
      `/api/creature/${encodeURIComponent(id)}/push`,
      z.object({ repoUrl: z.string().url() }),
      {
        method: 'POST',
        body: JSON.stringify(req),
      },
    ),

  bury: (req) =>
    request('/api/rest/bury', BuryResultSchema, { method: 'POST', body: JSON.stringify(req) }),
  burn: (req) =>
    request('/api/rest/burn', z.object({ success: z.literal(true) }), {
      method: 'POST',
      body: JSON.stringify(req),
    }),
  async wreath(req) {
    const r = await request('/api/rest/wreath', WreathResultSchema, {
      method: 'POST',
      body: JSON.stringify(req),
    });
    return { cardUrl: apiUrl(r.cardUrl), shareUrl: apiUrl(r.shareUrl) };
  },
};

export const api: Api = USE_MOCKS ? mockApi : realApi;
