import { Database } from "bun:sqlite";
import { join, resolve } from "path";
import { mkdirSync, existsSync } from "fs";

export function dataDir(): string {
  return resolve(process.env.RATFORGE_DATA_DIR || join(import.meta.dir, "../../data"));
}

// Cache of open database connections per user
const userDbCache = new Map<string, Database>();

export function ensureDataDir(): void {
  mkdirSync(dataDir(), { recursive: true });
}

export function getUserDataDir(userId: string): string {
  const userDir = join(dataDir(), userId);
  if (!existsSync(userDir)) {
    mkdirSync(userDir, { recursive: true });
  }
  return userDir;
}

export function getUserDb(userId: string): Database {
  // Keep separate data roots isolated even for identical user IDs.
  const dbPath = join(dataDir(), userId, "events.db");
  const cached = userDbCache.get(dbPath);
  if (cached) {
    return cached;
  }

  // Create user directory and database
  getUserDataDir(userId);
  const db = new Database(dbPath);
  
  // Initialize schema
  initUserSchema(db);
  
  // Cache and return
  userDbCache.set(dbPath, db);
  return db;
}

function initUserSchema(db: Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      timestamp TEXT NOT NULL DEFAULT (datetime('now')),
      event_type TEXT NOT NULL,
      payload TEXT NOT NULL,
      version INTEGER NOT NULL DEFAULT 1
    );

    CREATE INDEX IF NOT EXISTS idx_events_type ON events(event_type);
    CREATE INDEX IF NOT EXISTS idx_events_timestamp ON events(timestamp);
  `);
}

export function closeUserDb(userId: string): void {
  const dbPath = join(dataDir(), userId, "events.db");
  const db = userDbCache.get(dbPath);
  if (db) {
    db.close();
    userDbCache.delete(dbPath);
  }
}

export function closeAllDbs(): void {
  for (const db of userDbCache.values()) {
    db.close();
  }
  userDbCache.clear();
}
