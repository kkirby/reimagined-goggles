import type { Hash, MerkleProofNode } from '../types/index.js';
import { hashPair } from './hash.js';

/**
 * Build a Merkle tree from leaf hashes and return the root.
 *
 * Why Merkle trees: they let you prove a specific hash is part of a set
 * without revealing the entire set. The proof is O(log n) in size.
 * This is how you prove your content was notarized in a block without
 * downloading every notarization in that block.
 *
 * If odd number of leaves, the last leaf is duplicated (standard practice).
 */
export function buildMerkleRoot(leaves: Hash[]): Hash {
  if (leaves.length === 0) {
    throw new Error('Cannot build Merkle tree from empty leaves');
  }

  if (leaves.length === 1) {
    return leaves[0];
  }

  let level = [...leaves];

  while (level.length > 1) {
    const nextLevel: Hash[] = [];

    for (let i = 0; i < level.length; i += 2) {
      const left = level[i];
      // Duplicate last node if odd count
      const right = i + 1 < level.length ? level[i + 1] : level[i];
      nextLevel.push(hashPair(left, right));
    }

    level = nextLevel;
  }

  return level[0];
}

/**
 * Generate a Merkle proof for the leaf at `index`.
 * Returns the sibling hashes needed to reconstruct the root.
 */
export function generateMerkleProof(
  leaves: Hash[],
  index: number
): MerkleProofNode[] {
  if (index < 0 || index >= leaves.length) {
    throw new Error(`Index ${index} out of range [0, ${leaves.length})`);
  }

  if (leaves.length === 1) {
    return []; // Single leaf IS the root — no proof needed
  }

  const proof: MerkleProofNode[] = [];
  let level = [...leaves];
  let currentIndex = index;

  while (level.length > 1) {
    const nextLevel: Hash[] = [];

    for (let i = 0; i < level.length; i += 2) {
      const left = level[i];
      const right = i + 1 < level.length ? level[i + 1] : level[i];

      // If current index is in this pair, record the sibling
      if (i === currentIndex || i + 1 === currentIndex) {
        if (currentIndex % 2 === 0) {
          // Current is left, sibling is right
          const siblingHash = i + 1 < level.length ? level[i + 1] : level[i];
          proof.push({ hash: siblingHash, position: 'right' });
        } else {
          // Current is right, sibling is left
          proof.push({ hash: level[i], position: 'left' });
        }
      }

      nextLevel.push(hashPair(left, right));
    }

    level = nextLevel;
    currentIndex = Math.floor(currentIndex / 2);
  }

  return proof;
}

/**
 * Verify a Merkle proof: given a leaf hash and proof nodes,
 * reconstruct the root and compare.
 *
 * This is the zero-trust part — anyone can run this independently.
 */
export function verifyMerkleProof(
  leafHash: Hash,
  proof: MerkleProofNode[],
  expectedRoot: Hash
): boolean {
  let currentHash = leafHash;

  for (const node of proof) {
    if (node.position === 'left') {
      currentHash = hashPair(node.hash, currentHash);
    } else {
      currentHash = hashPair(currentHash, node.hash);
    }
  }

  return currentHash === expectedRoot;
}
