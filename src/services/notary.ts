import type Database from 'better-sqlite3';
import { v4 as uuid } from 'uuid';
import type {
  Certificate,
  Hash,
  MerkleProofNode,
  Notarization,
  NotarizationId,
  NotarizeResponse,
} from '../types/index.js';
import { hashBuffer, hashString } from '../crypto/hash.js';
import { Chain } from '../blockchain/chain.js';

interface NotarizationRow {
  id: string;
  content_hash: string;
  content_type: string | null;
  original_filename: string | null;
  metadata: string | null;
  block_height: number;
  merkle_index: number;
  merkle_proof: string;
  created_at: number;
}

export class NotaryService {
  private chain: Chain;
  private db: Database.Database;
  private stmtInsert: Database.Statement;
  private stmtGetById: Database.Statement;
  private stmtGetByHash: Database.Statement;

  constructor(db: Database.Database, chain: Chain) {
    this.db = db;
    this.chain = chain;

    this.stmtInsert = db.prepare(`
      INSERT INTO notarizations (id, content_hash, content_type, original_filename, metadata, block_height, merkle_index, merkle_proof, created_at)
      VALUES ($id, $contentHash, $contentType, $originalFilename, $metadata, $blockHeight, $merkleIndex, $merkleProof, $createdAt)
    `);

    this.stmtGetById = db.prepare('SELECT * FROM notarizations WHERE id = ?');
    this.stmtGetByHash = db.prepare(
      'SELECT * FROM notarizations WHERE content_hash = ? ORDER BY created_at ASC'
    );
  }

  /**
   * Notarize text content. Returns a self-contained certificate.
   */
  notarizeText(
    text: string,
    metadata?: Record<string, unknown>
  ): NotarizeResponse {
    const contentHash = hashString(text);
    return this.notarize(contentHash, 'text/plain', null, metadata ?? null);
  }

  /**
   * Notarize a file (binary content). Returns a self-contained certificate.
   * We never store the file — only its hash. The user keeps their content.
   */
  notarizeFile(
    buffer: Buffer,
    contentType: string | null,
    filename: string | null,
    metadata?: Record<string, unknown>
  ): NotarizeResponse {
    const contentHash = hashBuffer(buffer);
    return this.notarize(contentHash, contentType, filename, metadata ?? null);
  }

  /**
   * Notarize a pre-computed hash. For clients that want to hash locally
   * and never send the content to the server at all (maximum privacy).
   */
  notarizeHash(
    contentHash: Hash,
    metadata?: Record<string, unknown>
  ): NotarizeResponse {
    if (!/^[a-f0-9]{64}$/.test(contentHash)) {
      throw new NotaryError('INVALID_HASH', 'Content hash must be a valid SHA-256 hex string (64 chars)');
    }
    return this.notarize(contentHash, null, null, metadata ?? null);
  }

  /** Get a notarization by its ID. */
  getNotarization(id: NotarizationId): Notarization | null {
    const row = this.stmtGetById.get(id) as NotarizationRow | undefined;
    return row ? this.rowToNotarization(row) : null;
  }

  /** Get all notarizations for a content hash (earliest first). */
  getNotarizationsByHash(contentHash: Hash): Notarization[] {
    const rows = this.stmtGetByHash.all(contentHash) as NotarizationRow[];
    return rows.map((r) => this.rowToNotarization(r));
  }

  /** Build a self-contained certificate for a notarization. */
  buildCertificate(notarization: Notarization): Certificate {
    const block = this.chain.getBlock(notarization.blockHeight);
    if (!block) {
      throw new NotaryError('BLOCK_NOT_FOUND', `Block ${notarization.blockHeight} not found`);
    }

    return {
      version: 1,
      notarizationId: notarization.id,
      contentHash: notarization.contentHash,
      timestamp: notarization.createdAt,
      merkleRoot: block.merkleRoot,
      merkleProof: notarization.merkleProof,
      block: {
        height: block.height,
        hash: block.hash,
        previousHash: block.previousHash,
        timestamp: block.timestamp,
      },
    };
  }

  /**
   * Core notarization logic. Atomic: seals a block and records the notarization
   * in a single transaction.
   */
  private notarize(
    contentHash: Hash,
    contentType: string | null,
    filename: string | null,
    metadata: Record<string, unknown> | null
  ): NotarizeResponse {
    const id = uuid();
    const createdAt = Date.now();

    // Seal a block with this hash. Transaction ensures atomicity.
    const result = this.db.transaction(() => {
      const { block, merkleProofs } = this.chain.sealBlock([contentHash]);
      const proof = merkleProofs[0];

      this.stmtInsert.run({
        id,
        contentHash,
        contentType,
        originalFilename: filename,
        metadata: metadata ? JSON.stringify(metadata) : null,
        blockHeight: block.height,
        merkleIndex: proof.index,
        merkleProof: JSON.stringify(proof.proof),
        createdAt,
      });

      return { block, proof };
    })();

    const notarization: Notarization = {
      id,
      contentHash,
      contentType,
      originalFilename: filename,
      metadata,
      blockHeight: result.block.height,
      merkleIndex: result.proof.index,
      merkleProof: result.proof.proof,
      createdAt,
    };

    const certificate = this.buildCertificate(notarization);

    return {
      notarizationId: id,
      contentHash,
      blockHeight: result.block.height,
      timestamp: createdAt,
      certificate,
    };
  }

  private rowToNotarization(row: NotarizationRow): Notarization {
    return {
      id: row.id,
      contentHash: row.content_hash,
      contentType: row.content_type,
      originalFilename: row.original_filename,
      metadata: row.metadata ? JSON.parse(row.metadata) as Record<string, unknown> : null,
      blockHeight: row.block_height,
      merkleIndex: row.merkle_index,
      merkleProof: JSON.parse(row.merkle_proof) as MerkleProofNode[],
      createdAt: row.created_at,
    };
  }
}

export class NotaryError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
    this.name = 'NotaryError';
  }
}
