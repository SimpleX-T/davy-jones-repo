// SQLite connection (better-sqlite3 + Drizzle).
// Tables are added by their specs' tasks (llm-router task 5, stitching task 2, awakening task 2,
// lab-and-reveal task 2). This module only owns the connection and pragmas.
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import Database from 'better-sqlite3';
import { drizzle, type BetterSQLite3Database } from 'drizzle-orm/better-sqlite3';

export interface DbHandle {
  sqlite: Database.Database;
  db: BetterSQLite3Database;
  close: () => void;
}

export function openDb(path: string): DbHandle {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const sqlite = new Database(path);
  sqlite.pragma('journal_mode = WAL');
  sqlite.pragma('foreign_keys = ON');
  sqlite.pragma('busy_timeout = 5000');
  return { sqlite, db: drizzle(sqlite), close: () => sqlite.close() };
}
