import Database from 'better-sqlite3';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export function createDatabase(dbPath: string): Database.Database {
  // Ensure data directory exists
  mkdirSync(dirname(dbPath), { recursive: true });

  const db = new Database(dbPath);

  // WAL mode for concurrent reads during writes
  db.pragma('journal_mode = WAL');
  db.pragma('synchronous = NORMAL');
  db.pragma('foreign_keys = ON');

  runMigrations(db);

  return db;
}

function runMigrations(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS blocks (
      height INTEGER PRIMARY KEY,
      previous_hash TEXT NOT NULL,
      merkle_root TEXT NOT NULL,
      timestamp INTEGER NOT NULL,
      hash TEXT NOT NULL UNIQUE,
      notarization_count INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS notarizations (
      id TEXT PRIMARY KEY,
      content_hash TEXT NOT NULL,
      content_type TEXT,
      original_filename TEXT,
      metadata TEXT,
      block_height INTEGER NOT NULL REFERENCES blocks(height),
      merkle_index INTEGER NOT NULL,
      merkle_proof TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_notarizations_content_hash
      ON notarizations(content_hash);
    CREATE INDEX IF NOT EXISTS idx_notarizations_block_height
      ON notarizations(block_height);
    CREATE INDEX IF NOT EXISTS idx_blocks_hash
      ON blocks(hash);
  `);

  // Genesis block — the anchor of the chain
  const genesis = db.prepare('SELECT height FROM blocks WHERE height = 0').get();
  if (!genesis) {
    const genesisHash = '0'.repeat(64);
    db.prepare(`
      INSERT INTO blocks (height, previous_hash, merkle_root, timestamp, hash, notarization_count)
      VALUES (0, $prevHash, $merkleRoot, $timestamp, $hash, 0)
    `).run({
      prevHash: genesisHash,
      merkleRoot: genesisHash,
      timestamp: Date.now(),
      hash: genesisHash,
    });
  }
}
