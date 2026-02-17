import type Database from 'better-sqlite3';
import type { Block, Hash } from '../types/index.js';
import { hashBlock } from '../crypto/hash.js';
import { buildMerkleRoot, generateMerkleProof } from '../crypto/merkle.js';

interface BlockRow {
  height: number;
  previous_hash: string;
  merkle_root: string;
  timestamp: number;
  hash: string;
  notarization_count: number;
}

/**
 * Manages the append-only chain of blocks.
 * Each block seals a set of content hashes with a Merkle root.
 * Blocks are hash-linked: tampering with any block invalidates everything after it.
 */
export class Chain {
  // Prepared statements — compiled once, reused
  private stmtGetLatest: Database.Statement;
  private stmtGetByHeight: Database.Statement;
  private stmtGetByHash: Database.Statement;
  private stmtInsertBlock: Database.Statement;
  private stmtCountNotarizations: Database.Statement;

  constructor(db: Database.Database) {
    this.stmtGetLatest = db.prepare(
      'SELECT * FROM blocks ORDER BY height DESC LIMIT 1'
    );
    this.stmtGetByHeight = db.prepare(
      'SELECT * FROM blocks WHERE height = ?'
    );
    this.stmtGetByHash = db.prepare(
      'SELECT * FROM blocks WHERE hash = ?'
    );
    this.stmtInsertBlock = db.prepare(`
      INSERT INTO blocks (height, previous_hash, merkle_root, timestamp, hash, notarization_count)
      VALUES ($height, $previousHash, $merkleRoot, $timestamp, $hash, $notarizationCount)
    `);
    this.stmtCountNotarizations = db.prepare(
      'SELECT COUNT(*) as count FROM notarizations'
    );
  }

  /** Get the latest (highest) block. */
  getLatestBlock(): Block {
    return this.rowToBlock(this.stmtGetLatest.get() as BlockRow);
  }

  /** Get block by height. */
  getBlock(height: number): Block | null {
    const row = this.stmtGetByHeight.get(height) as BlockRow | undefined;
    return row ? this.rowToBlock(row) : null;
  }

  /** Get block by its hash. */
  getBlockByHash(hash: Hash): Block | null {
    const row = this.stmtGetByHash.get(hash) as BlockRow | undefined;
    return row ? this.rowToBlock(row) : null;
  }

  /** Total notarizations across all blocks. */
  getTotalNotarizations(): number {
    const row = this.stmtCountNotarizations.get() as { count: number };
    return row.count;
  }

  /**
   * Seal a new block containing the given content hashes.
   * Returns the block and per-hash Merkle proofs.
   *
   * This is atomic — either the entire block is written or nothing is.
   */
  sealBlock(contentHashes: Hash[]): {
    block: Block;
    merkleProofs: { index: number; proof: ReturnType<typeof generateMerkleProof> }[];
  } {
    if (contentHashes.length === 0) {
      throw new Error('Cannot seal an empty block');
    }

    const latest = this.getLatestBlock();
    const height = latest.height + 1;
    const timestamp = Date.now();
    const merkleRoot = buildMerkleRoot(contentHashes);
    const blockHash = hashBlock(height, latest.hash, merkleRoot, timestamp);

    // Generate Merkle proofs for each leaf
    const merkleProofs = contentHashes.map((_, index) => ({
      index,
      proof: generateMerkleProof(contentHashes, index),
    }));

    this.stmtInsertBlock.run({
      height,
      previousHash: latest.hash,
      merkleRoot,
      timestamp,
      hash: blockHash,
      notarizationCount: contentHashes.length,
    });

    const block: Block = {
      height,
      previousHash: latest.hash,
      merkleRoot,
      timestamp,
      hash: blockHash,
      notarizationCount: contentHashes.length,
    };

    return { block, merkleProofs };
  }

  /**
   * Verify the integrity of the entire chain.
   * Returns the first invalid block height, or null if chain is valid.
   */
  verifyChainIntegrity(): { valid: boolean; invalidAtHeight?: number; reason?: string } {
    const latest = this.getLatestBlock();

    for (let h = 1; h <= latest.height; h++) {
      const block = this.getBlock(h);
      const prev = this.getBlock(h - 1);

      if (!block || !prev) {
        return { valid: false, invalidAtHeight: h, reason: 'Missing block' };
      }

      // Verify hash chain link
      if (block.previousHash !== prev.hash) {
        return { valid: false, invalidAtHeight: h, reason: 'Previous hash mismatch' };
      }

      // Verify block hash is correct
      const expectedHash = hashBlock(block.height, block.previousHash, block.merkleRoot, block.timestamp);
      if (block.hash !== expectedHash) {
        return { valid: false, invalidAtHeight: h, reason: 'Block hash mismatch' };
      }
    }

    return { valid: true };
  }

  private rowToBlock(row: BlockRow): Block {
    return {
      height: row.height,
      previousHash: row.previous_hash,
      merkleRoot: row.merkle_root,
      timestamp: row.timestamp,
      hash: row.hash,
      notarizationCount: row.notarization_count,
    };
  }
}
