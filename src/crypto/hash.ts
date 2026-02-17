import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import type { Hash } from '../types/index.js';

/**
 * SHA-256 hash of a buffer. Deterministic, no salt — same input always
 * produces the same hash. This is intentional: the hash IS the identity
 * of the content.
 */
export function hashBuffer(data: Buffer): Hash {
  return createHash('sha256').update(data).digest('hex');
}

/** SHA-256 hash of a UTF-8 string. */
export function hashString(data: string): Hash {
  return createHash('sha256').update(data, 'utf8').digest('hex');
}

/** SHA-256 hash of two concatenated hashes. Used for Merkle tree construction. */
export function hashPair(left: Hash, right: Hash): Hash {
  return createHash('sha256').update(left + right).digest('hex');
}

/**
 * Stream-hash a file from disk. Doesn't load the whole file into memory.
 * Critical for large files (videos, datasets, etc).
 */
export function hashFile(filePath: string): Promise<Hash> {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256');
    const stream = createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex')));
    stream.on('error', reject);
  });
}

/**
 * Hash arbitrary block data for chain integrity.
 * Order matters — changing any field changes the hash.
 */
export function hashBlock(
  height: number,
  previousHash: Hash,
  merkleRoot: Hash,
  timestamp: number
): Hash {
  const data = `${height}:${previousHash}:${merkleRoot}:${timestamp}`;
  return createHash('sha256').update(data).digest('hex');
}
