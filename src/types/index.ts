/** SHA-256 hex string */
export type Hash = string;

/** UUID v4 string */
export type NotarizationId = string;

/** Unix timestamp in milliseconds */
export type Timestamp = number;

export interface Block {
  height: number;
  previousHash: Hash;
  merkleRoot: Hash;
  timestamp: Timestamp;
  hash: Hash;
  notarizationCount: number;
}

export interface Notarization {
  id: NotarizationId;
  contentHash: Hash;
  contentType: string | null;
  originalFilename: string | null;
  metadata: Record<string, unknown> | null;
  blockHeight: number;
  merkleIndex: number;
  merkleProof: MerkleProofNode[];
  createdAt: Timestamp;
}

export interface MerkleProofNode {
  hash: Hash;
  position: 'left' | 'right';
}

/**
 * Self-contained verification certificate.
 * Anyone can independently verify this without trusting the server:
 * 1. Hash the original content → should match contentHash
 * 2. Walk the merkleProof from contentHash to reconstruct merkleRoot
 * 3. Verify merkleRoot matches the block's merkleRoot
 * 4. Verify block.hash is valid for the block's contents
 * 5. Verify block.previousHash links to the prior block
 */
export interface Certificate {
  version: 1;
  notarizationId: NotarizationId;
  contentHash: Hash;
  timestamp: Timestamp;
  merkleRoot: Hash;
  merkleProof: MerkleProofNode[];
  block: {
    height: number;
    hash: Hash;
    previousHash: Hash;
    timestamp: Timestamp;
  };
}

export interface VerificationResult {
  valid: boolean;
  contentHash: Hash;
  timestamp: Timestamp | null;
  blockHeight: number | null;
  certificate: Certificate | null;
  error?: string;
}

export interface ChainStatus {
  height: number;
  latestBlockHash: Hash;
  totalNotarizations: number;
  genesisTimestamp: Timestamp;
  latestBlockTimestamp: Timestamp;
}

export interface NotarizeRequest {
  content?: string;
  metadata?: Record<string, unknown>;
}

export interface NotarizeResponse {
  notarizationId: NotarizationId;
  contentHash: Hash;
  blockHeight: number;
  timestamp: Timestamp;
  certificate: Certificate;
}

export interface ApiError {
  error: string;
  code: string;
}
