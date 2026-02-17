import { describe, it, expect, beforeEach } from 'vitest';
import Database from 'better-sqlite3';
import { Chain } from '../../src/blockchain/chain.js';
import { hashString } from '../../src/crypto/hash.js';

function createTestDb(): Database.Database {
  const db = new Database(':memory:');
  db.pragma('foreign_keys = ON');
  db.exec(`
    CREATE TABLE blocks (
      height INTEGER PRIMARY KEY,
      previous_hash TEXT NOT NULL,
      merkle_root TEXT NOT NULL,
      timestamp INTEGER NOT NULL,
      hash TEXT NOT NULL UNIQUE,
      notarization_count INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE notarizations (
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
    CREATE INDEX idx_notarizations_content_hash ON notarizations(content_hash);
    CREATE INDEX idx_notarizations_block_height ON notarizations(block_height);
    CREATE INDEX idx_blocks_hash ON blocks(hash);
  `);
  // Genesis block
  const genesisHash = '0'.repeat(64);
  db.prepare(`
    INSERT INTO blocks (height, previous_hash, merkle_root, timestamp, hash, notarization_count)
    VALUES (0, ?, ?, ?, ?, 0)
  `).run(genesisHash, genesisHash, Date.now(), genesisHash);
  return db;
}

describe('Chain', () => {
  let db: Database.Database;
  let chain: Chain;

  beforeEach(() => {
    db = createTestDb();
    chain = new Chain(db);
  });

  it('starts with genesis block at height 0', () => {
    const block = chain.getLatestBlock();
    expect(block.height).toBe(0);
  });

  it('seals a block and increments height', () => {
    const hash = hashString('test content');
    const { block } = chain.sealBlock([hash]);
    expect(block.height).toBe(1);
    expect(block.notarizationCount).toBe(1);

    const latest = chain.getLatestBlock();
    expect(latest.height).toBe(1);
  });

  it('blocks link via previousHash', () => {
    const { block: b1 } = chain.sealBlock([hashString('one')]);
    const { block: b2 } = chain.sealBlock([hashString('two')]);
    expect(b2.previousHash).toBe(b1.hash);
  });

  it('generates Merkle proofs for sealed content', () => {
    const hash = hashString('my content');
    const { merkleProofs } = chain.sealBlock([hash]);
    expect(merkleProofs).toHaveLength(1);
    expect(merkleProofs[0].index).toBe(0);
  });

  it('rejects empty block', () => {
    expect(() => chain.sealBlock([])).toThrow();
  });

  it('retrieves block by hash', () => {
    const { block } = chain.sealBlock([hashString('find me')]);
    const found = chain.getBlockByHash(block.hash);
    expect(found).not.toBeNull();
    expect(found!.height).toBe(block.height);
  });

  it('returns null for nonexistent block', () => {
    expect(chain.getBlock(999)).toBeNull();
    expect(chain.getBlockByHash('deadbeef')).toBeNull();
  });

  it('counts total notarizations', () => {
    // The chain itself doesn't insert notarizations — that's the NotaryService.
    // But we can test the count query works.
    expect(chain.getTotalNotarizations()).toBe(0);
  });

  it('verifies chain integrity on valid chain', () => {
    chain.sealBlock([hashString('a')]);
    chain.sealBlock([hashString('b')]);
    chain.sealBlock([hashString('c')]);
    const result = chain.verifyChainIntegrity();
    expect(result.valid).toBe(true);
  });

  it('detects tampered block', () => {
    chain.sealBlock([hashString('legit')]);
    // Tamper with the block's hash directly in the DB
    db.prepare('UPDATE blocks SET hash = ? WHERE height = 1').run('tampered_hash');
    // Need to create a new Chain instance to bypass cached statements
    const freshChain = new Chain(db);
    const result = freshChain.verifyChainIntegrity();
    expect(result.valid).toBe(false);
    expect(result.invalidAtHeight).toBe(1);
  });
});
