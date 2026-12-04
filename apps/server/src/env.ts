// Environment variables — validated once at startup. Every variable is listed in .env.example.
import { z } from 'zod';

const optionalString = z
  .string()
  .optional()
  .transform((v) => (v === undefined || v.trim() === '' ? undefined : v));

const optionalInt = z
  .string()
  .optional()
  .transform((v, ctx) => {
    if (v === undefined || v.trim() === '') return undefined;
    const n = Number(v);
    if (!Number.isInteger(n) || n < 0) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'expected a non-negative integer' });
      return z.NEVER;
    }
    return n;
  });

export const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(8787),
  HOST: z.string().default('0.0.0.0'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),

  /** Comma-separated list of allowed browser origins (the static site). */
  WEB_ORIGIN: z.string().default('http://localhost:5173'),

  DATABASE_PATH: z.string().default('./data/djr.db'),

  // LLM providers (llm-router). All optional: a missing key disables that provider.
  HUGGINGFACE_API_KEY: optionalString,
  HF_TOKEN: optionalString,
  GEMINI_API_KEY: optionalString,
  GROQ_API_KEY: optionalString,
  CEREBRAS_API_KEY: optionalString,
  OPENROUTER_API_KEY: optionalString,
  CUSTOM_BASE_URL: optionalString,
  CUSTOM_API_KEY: optionalString,

  // Per-provider daily budgets (llm-router budget guard). Unset = unlimited.
  HUGGINGFACE_DAILY_TOKEN_LIMIT: optionalInt,
  HUGGINGFACE_DAILY_REQUEST_LIMIT: optionalInt,
  GEMINI_DAILY_TOKEN_LIMIT: optionalInt,
  GEMINI_DAILY_REQUEST_LIMIT: optionalInt,
  GROQ_DAILY_TOKEN_LIMIT: optionalInt,
  GROQ_DAILY_REQUEST_LIMIT: optionalInt,
  CEREBRAS_DAILY_TOKEN_LIMIT: optionalInt,
  CEREBRAS_DAILY_REQUEST_LIMIT: optionalInt,
  OPENROUTER_DAILY_TOKEN_LIMIT: optionalInt,
  OPENROUTER_DAILY_REQUEST_LIMIT: optionalInt,
  CUSTOM_DAILY_TOKEN_LIMIT: optionalInt,
  CUSTOM_DAILY_REQUEST_LIMIT: optionalInt,

  /**
   * Overrides the `local` embeddings model named in config/models.json. Must produce
   * EMBEDDING_DIMENSIONS (384) vectors — there is one vector space.
   */
  XENOVA_MODEL: optionalString,

  /** Bearer secret for /admin/usage in production (dev needs no auth). Unset in production = 401. */
  ADMIN_SECRET: optionalString,

  // GitHub
  GITHUB_TOKEN: optionalString,
  GITHUB_OAUTH_CLIENT_ID: optionalString,
  GITHUB_OAUTH_CLIENT_SECRET: optionalString,
  GITHUB_OAUTH_CALLBACK_URL: optionalString,
  SESSION_SECRET: optionalString,

  // Optional cloud TTS (captain/creature voices fall back to Web Speech API).
  TTS_PROVIDER: z.enum(['webspeech', 'cloud']).default('webspeech'),
  TTS_API_KEY: optionalString,

  // Awakening loop
  AWAKENING_MAX_ROUNDS: z.coerce.number().int().min(1).default(5),
});

export type Env = z.infer<typeof EnvSchema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = EnvSchema.safeParse(source);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Invalid environment:\n${issues}`);
  }
  return parsed.data;
}

export function webOrigins(env: Env): string[] {
  return env.WEB_ORIGIN.split(',')
    .map((o) => o.trim())
    .filter(Boolean);
}
