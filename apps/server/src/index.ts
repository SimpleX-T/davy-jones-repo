import { buildApp } from './app';
import { loadEnv } from './env';
import { dbHandle as db } from './lib/db';
import { initRouter } from './services/llm/router';

const env = loadEnv();
// Throws a startup error if config/models.json is missing or invalid (llm-router Req 2.3–2.5).
const router = initRouter(db.sqlite, { env });
const app = await buildApp({ env, db, llm: router });
app.log.info(
  { enabledProviders: router.enabledProviders() },
  router.enabledProviders().length
    ? 'LLMRouter ready'
    : 'LLMRouter ready — no provider keys set; LLM calls will return ExhaustedError',
);

const shutdown = async (signal: string) => {
  app.log.info({ signal }, 'shutting down');
  await app.close();
  process.exit(0);
};
process.once('SIGINT', () => void shutdown('SIGINT'));
process.once('SIGTERM', () => void shutdown('SIGTERM'));

try {
  await app.listen({ port: env.PORT, host: env.HOST });
} catch (err) {
  app.log.error(err);
  process.exit(1);
}
