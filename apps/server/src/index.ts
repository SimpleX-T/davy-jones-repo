import { buildApp } from './app';
import { loadEnv } from './env';
import { openDb } from './lib/db';
import { migrate } from './lib/migrations';

const env = loadEnv();
const db = openDb(env.DATABASE_PATH);
migrate(db.sqlite);
const app = await buildApp({ env, db });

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
