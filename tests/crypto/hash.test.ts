import { describe, it, expect } from 'vitest';
import { hashBuffer, hashString, hashPair, hashBlock } from '../../src/crypto/hash.js';

describe('hash', () => {
  it('produces consistent SHA-256 for the same string', () => {
    const h1 = hashString('hello world');
    const h2 = hashString('hello world');
    expect(h1).toBe(h2);
    expect(h1).toHaveLength(64);
    expect(h1).toMatch(/^[a-f0-9]{64}$/);
  });

  it('produces different hashes for different strings', () => {
    const h1 = hashString('hello');
    const h2 = hashString('world');
    expect(h1).not.toBe(h2);
  });

  it('hashBuffer matches hashString for same content', () => {
    const text = 'test content';
    const bufHash = hashBuffer(Buffer.from(text, 'utf8'));
    const strHash = hashString(text);
    expect(bufHash).toBe(strHash);
  });

  it('hashPair is deterministic and order-dependent', () => {
    const a = hashString('a');
    const b = hashString('b');
    const ab = hashPair(a, b);
    const ba = hashPair(b, a);
    expect(ab).not.toBe(ba); // Order matters
    expect(hashPair(a, b)).toBe(ab); // Deterministic
  });

  it('hashBlock produces valid hash from block components', () => {
    const h = hashBlock(1, 'prev', 'root', 1234567890);
    expect(h).toHaveLength(64);
    expect(h).toMatch(/^[a-f0-9]{64}$/);
    // Same inputs = same hash
    expect(hashBlock(1, 'prev', 'root', 1234567890)).toBe(h);
    // Different input = different hash
    expect(hashBlock(2, 'prev', 'root', 1234567890)).not.toBe(h);
  });
});
