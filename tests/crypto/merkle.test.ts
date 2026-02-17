import { describe, it, expect } from 'vitest';
import { buildMerkleRoot, generateMerkleProof, verifyMerkleProof } from '../../src/crypto/merkle.js';
import { hashString, hashPair } from '../../src/crypto/hash.js';

describe('Merkle tree', () => {
  const leaves = ['a', 'b', 'c', 'd'].map(hashString);

  it('builds a root from leaves', () => {
    const root = buildMerkleRoot(leaves);
    expect(root).toHaveLength(64);
    expect(root).toMatch(/^[a-f0-9]{64}$/);
  });

  it('single leaf returns itself as root', () => {
    const single = [hashString('only')];
    expect(buildMerkleRoot(single)).toBe(single[0]);
  });

  it('throws on empty leaves', () => {
    expect(() => buildMerkleRoot([])).toThrow();
  });

  it('root is deterministic', () => {
    expect(buildMerkleRoot(leaves)).toBe(buildMerkleRoot(leaves));
  });

  it('root changes when any leaf changes', () => {
    const altered = [...leaves];
    altered[2] = hashString('z');
    expect(buildMerkleRoot(altered)).not.toBe(buildMerkleRoot(leaves));
  });

  it('two leaves: root = hash(left + right)', () => {
    const two = [hashString('x'), hashString('y')];
    const root = buildMerkleRoot(two);
    expect(root).toBe(hashPair(two[0], two[1]));
  });

  describe('proof generation and verification', () => {
    it('generates valid proof for every leaf in even-count tree', () => {
      const root = buildMerkleRoot(leaves);
      for (let i = 0; i < leaves.length; i++) {
        const proof = generateMerkleProof(leaves, i);
        expect(verifyMerkleProof(leaves[i], proof, root)).toBe(true);
      }
    });

    it('generates valid proof for odd-count tree', () => {
      const odd = ['a', 'b', 'c'].map(hashString);
      const root = buildMerkleRoot(odd);
      for (let i = 0; i < odd.length; i++) {
        const proof = generateMerkleProof(odd, i);
        expect(verifyMerkleProof(odd[i], proof, root)).toBe(true);
      }
    });

    it('single leaf has empty proof', () => {
      const single = [hashString('alone')];
      const proof = generateMerkleProof(single, 0);
      expect(proof).toHaveLength(0);
      expect(verifyMerkleProof(single[0], proof, single[0])).toBe(true);
    });

    it('proof fails with wrong leaf hash', () => {
      const root = buildMerkleRoot(leaves);
      const proof = generateMerkleProof(leaves, 0);
      const wrongHash = hashString('wrong');
      expect(verifyMerkleProof(wrongHash, proof, root)).toBe(false);
    });

    it('proof fails with wrong root', () => {
      const proof = generateMerkleProof(leaves, 0);
      const wrongRoot = hashString('fake_root');
      expect(verifyMerkleProof(leaves[0], proof, wrongRoot)).toBe(false);
    });

    it('proof fails with tampered proof node', () => {
      const root = buildMerkleRoot(leaves);
      const proof = generateMerkleProof(leaves, 0);
      const tampered = [...proof];
      tampered[0] = { ...tampered[0], hash: hashString('tampered') };
      expect(verifyMerkleProof(leaves[0], tampered, root)).toBe(false);
    });

    it('throws on out-of-range index', () => {
      expect(() => generateMerkleProof(leaves, -1)).toThrow();
      expect(() => generateMerkleProof(leaves, 4)).toThrow();
    });

    it('handles large tree (1000 leaves)', () => {
      const large = Array.from({ length: 1000 }, (_, i) => hashString(`leaf_${i}`));
      const root = buildMerkleRoot(large);
      // Spot check a few
      for (const idx of [0, 499, 999]) {
        const proof = generateMerkleProof(large, idx);
        expect(verifyMerkleProof(large[idx], proof, root)).toBe(true);
      }
    });
  });
});
