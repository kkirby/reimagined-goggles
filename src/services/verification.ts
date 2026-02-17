import type {
  Certificate,
  Hash,
  VerificationResult,
} from '../types/index.js';
import { hashBuffer, hashString, hashBlock } from '../crypto/hash.js';
import { verifyMerkleProof } from '../crypto/merkle.js';
import { Chain } from '../blockchain/chain.js';
import { NotaryService } from './notary.js';

/**
 * Verification service. Two modes:
 *
 * 1. Online: verify content against the chain (needs server)
 * 2. Offline: verify a certificate independently (zero-trust)
 *
 * Mode 2 is the whole point — anyone can verify without trusting us.
 */
export class VerificationService {
  private chain: Chain;
  private notary: NotaryService;

  constructor(chain: Chain, notary: NotaryService) {
    this.chain = chain;
    this.notary = notary;
  }

  /**
   * Verify text content exists in the chain.
   * Returns the earliest notarization if found.
   */
  verifyText(text: string): VerificationResult {
    const contentHash = hashString(text);
    return this.verifyHash(contentHash);
  }

  /**
   * Verify file content exists in the chain.
   */
  verifyFile(buffer: Buffer): VerificationResult {
    const contentHash = hashBuffer(buffer);
    return this.verifyHash(contentHash);
  }

  /**
   * Verify a content hash exists in the chain.
   * Returns the earliest registration.
   */
  verifyHash(contentHash: Hash): VerificationResult {
    const notarizations = this.notary.getNotarizationsByHash(contentHash);

    if (notarizations.length === 0) {
      return {
        valid: false,
        contentHash,
        timestamp: null,
        blockHeight: null,
        certificate: null,
        error: 'Content hash not found in chain',
      };
    }

    // Return the earliest notarization — this is what matters for "I had it first"
    const earliest = notarizations[0];
    const certificate = this.notary.buildCertificate(earliest);

    return {
      valid: true,
      contentHash,
      timestamp: earliest.createdAt,
      blockHeight: earliest.blockHeight,
      certificate,
    };
  }

  /**
   * Verify a certificate independently — the zero-trust verification.
   *
   * This checks:
   * 1. The Merkle proof is valid (leaf hash → root)
   * 2. The block hash is valid for the block's contents
   * 3. The block exists in our chain (optional — for online verification)
   *
   * The caller can also verify step 1 and 2 completely offline
   * without any access to the server.
   */
  verifyCertificate(cert: Certificate): {
    valid: boolean;
    checks: {
      merkleProofValid: boolean;
      blockHashValid: boolean;
      blockExistsInChain: boolean;
      chainLinkValid: boolean;
    };
    error?: string;
  } {
    // Check 1: Merkle proof reconstructs the root
    const merkleProofValid = verifyMerkleProof(
      cert.contentHash,
      cert.merkleProof,
      cert.merkleRoot
    );

    // Check 2: Block hash is valid for the block's contents
    const expectedBlockHash = hashBlock(
      cert.block.height,
      cert.block.previousHash,
      cert.merkleRoot,
      cert.block.timestamp
    );
    const blockHashValid = cert.block.hash === expectedBlockHash;

    // Check 3: Block exists in our chain (online check)
    const chainBlock = this.chain.getBlock(cert.block.height);
    const blockExistsInChain = chainBlock !== null && chainBlock.hash === cert.block.hash;

    // Check 4: Chain link — previous block exists and hash matches
    let chainLinkValid = false;
    if (cert.block.height > 0) {
      const prevBlock = this.chain.getBlock(cert.block.height - 1);
      chainLinkValid = prevBlock !== null && prevBlock.hash === cert.block.previousHash;
    } else {
      chainLinkValid = true; // Genesis block
    }

    const valid = merkleProofValid && blockHashValid && blockExistsInChain && chainLinkValid;

    return {
      valid,
      checks: {
        merkleProofValid,
        blockHashValid,
        blockExistsInChain,
        chainLinkValid,
      },
      error: valid ? undefined : 'One or more verification checks failed',
    };
  }
}

/**
 * Standalone offline verification — doesn't need any server or database.
 * This is what you give to a third party to verify your claim.
 *
 * Returns true if the certificate's internal math checks out:
 * - Content hash + Merkle proof = Merkle root
 * - Block contents hash to block.hash
 *
 * This does NOT verify the block is in a chain — that requires
 * access to the chain. But it proves the mathematical relationship
 * between the content and the block is valid.
 */
export function offlineVerifyCertificate(
  cert: Certificate,
  contentToVerify?: Buffer | string
): { valid: boolean; error?: string } {
  // If content provided, verify it hashes to the certificate's contentHash
  if (contentToVerify !== undefined) {
    const actualHash = typeof contentToVerify === 'string'
      ? hashString(contentToVerify)
      : hashBuffer(contentToVerify);

    if (actualHash !== cert.contentHash) {
      return { valid: false, error: 'Content does not match certificate hash' };
    }
  }

  // Verify Merkle proof
  const merkleValid = verifyMerkleProof(
    cert.contentHash,
    cert.merkleProof,
    cert.merkleRoot
  );
  if (!merkleValid) {
    return { valid: false, error: 'Merkle proof verification failed' };
  }

  // Verify block hash
  const expectedBlockHash = hashBlock(
    cert.block.height,
    cert.block.previousHash,
    cert.merkleRoot,
    cert.block.timestamp
  );
  if (cert.block.hash !== expectedBlockHash) {
    return { valid: false, error: 'Block hash verification failed' };
  }

  return { valid: true };
}
