// SQLite connection (better-sqlite3 + Drizzle) and the app-wide `db` instance (stitching task 2.1).
// Tables are created by lib/migrations.ts, which runs when the connection opens.
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import Database from 'better-sqlite3';
import { drizzle, type BetterSQLite3Database } from 'drizzle-orm/better-sqlite3';
import { migrate } from './migrations';

export interface DbHandle {
  sqlite: Database.Database;
  db: BetterSQLite3Database;
  close: () => void;
}

export const DEFAULT_DATABASE_PATH = './data/djr.db';

/** Open (and migrate) a database. Tests use `openDb(':memory:')` for isolation. */
export function openDb(path: string): DbHandle {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const sqlite = new Database(path);
  sqlite.pragma('journal_mode = WAL');
  sqlite.pragma('foreign_keys = ON');
  sqlite.pragma('busy_timeout = 5000');
  migrate(sqlite);
  return { sqlite, db: drizzle(sqlite), close: () => sqlite.close() };
}

/** DATABASE_PATH, or an in-memory database under vitest so importing this never touches disk. */
function defaultPath(): string {
  return process.env.DATABASE_PATH || (process.env.VITEST ? ':memory:' : DEFAULT_DATABASE_PATH);
}

/** The app-wide connection, opened on first import. */
export const dbHandle: DbHandle = openDb(defaultPath());
/** The app-wide Drizzle instance. */
export const db = dbHandle.db;
/** The app-wide raw better-sqlite3 connection (synchronous API, used by the LLMRouter). */
export const sqlite = dbHandle.sqlite;
