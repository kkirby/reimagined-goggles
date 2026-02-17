import { describe, it, expect, beforeEach } from 'vitest';
import Database from 'better-sqlite3';
import { Chain } from '../../src/blockchain/chain.js';
import { NotaryService } from '../../src/services/notary.js';
import { VerificationService, offlineVerifyCertificate } from '../../src/services/verification.js';
import { hashString, hashBuffer } from '../../src/crypto/hash.js';
import { verifyMerkleProof } from '../../src/crypto/merkle.js';

function setup() {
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
  const genesisHash = '0'.repeat(64);
  db.prepare(`
    INSERT INTO blocks (height, previous_hash, merkle_root, timestamp, hash, notarization_count)
    VALUES (0, ?, ?, ?, ?, 0)
  `).run(genesisHash, genesisHash, Date.now(), genesisHash);

  const chain = new Chain(db);
  const notary = new NotaryService(db, chain);
  const verification = new VerificationService(chain, notary);
  return { db, chain, notary, verification };
}

describe('NotaryService', () => {
  let notary: NotaryService;
  let verification: VerificationService;

  beforeEach(() => {
    ({ notary, verification } = setup());
  });

  describe('notarizeText', () => {
    it('returns a valid notarization response', () => {
      const result = notary.notarizeText('my song lyrics');
      expect(result.notarizationId).toBeTruthy();
      expect(result.contentHash).toBe(hashString('my song lyrics'));
      expect(result.blockHeight).toBe(1);
      expect(result.timestamp).toBeGreaterThan(0);
      expect(result.certificate).toBeTruthy();
    });

    it('certificate has valid Merkle proof', () => {
      const result = notary.notarizeText('proof me');
      const cert = result.certificate;
      const valid = verifyMerkleProof(cert.contentHash, cert.merkleProof, cert.merkleRoot);
      expect(valid).toBe(true);
    });

    it('stores metadata', () => {
      const meta = { author: 'me', genre: 'hip-hop' };
      const result = notary.notarizeText('lyrics', meta);
      const notarization = notary.getNotarization(result.notarizationId);
      expect(notarization?.metadata).toEqual(meta);
    });
  });

  describe('notarizeFile', () => {
    it('hashes buffer and notarizes', () => {
      const buf = Buffer.from([0x89, 0x50, 0x4e, 0x47]); // PNG magic bytes
      const result = notary.notarizeFile(buf, 'image/png', 'photo.png');
      expect(result.contentHash).toBe(hashBuffer(buf));
      expect(result.certificate).toBeTruthy();
    });
  });

  describe('notarizeHash', () => {
    it('accepts pre-computed hash', () => {
      const hash = hashString('pre-hashed content');
      const result = notary.notarizeHash(hash);
      expect(result.contentHash).toBe(hash);
    });

    it('rejects invalid hash format', () => {
      expect(() => notary.notarizeHash('not-a-hash')).toThrow();
      expect(() => notary.notarizeHash('zz' + '0'.repeat(62))).toThrow();
    });
  });

  describe('retrieval', () => {
    it('getNotarization returns stored notarization', () => {
      const result = notary.notarizeText('find me');
      const found = notary.getNotarization(result.notarizationId);
      expect(found).not.toBeNull();
      expect(found!.contentHash).toBe(result.contentHash);
    });

    it('getNotarizationsByHash returns earliest first', () => {
      const text = 'registered twice';
      notary.notarizeText(text);
      notary.notarizeText(text);
      const results = notary.getNotarizationsByHash(hashString(text));
      expect(results).toHaveLength(2);
      expect(results[0].createdAt).toBeLessThanOrEqual(results[1].createdAt);
    });

    it('returns null for nonexistent notarization', () => {
      expect(notary.getNotarization('nonexistent')).toBeNull();
    });
  });
});

describe('VerificationService', () => {
  let notary: NotaryService;
  let verification: VerificationService;

  beforeEach(() => {
    ({ notary, verification } = setup());
  });

  it('verifies text that was notarized', () => {
    notary.notarizeText('verify me');
    const result = verification.verifyText('verify me');
    expect(result.valid).toBe(true);
    expect(result.certificate).toBeTruthy();
    expect(result.timestamp).toBeGreaterThan(0);
  });

  it('returns invalid for unknown text', () => {
    const result = verification.verifyText('never registered');
    expect(result.valid).toBe(false);
    expect(result.certificate).toBeNull();
  });

  it('verifies file that was notarized', () => {
    const buf = Buffer.from('photo data');
    notary.notarizeFile(buf, 'image/jpeg', 'photo.jpg');
    const result = verification.verifyFile(buf);
    expect(result.valid).toBe(true);
  });

  it('verifies hash lookup', () => {
    const hash = hashString('hash check');
    notary.notarizeHash(hash);
    const result = verification.verifyHash(hash);
    expect(result.valid).toBe(true);
  });

  it('certificate passes full chain verification', () => {
    const response = notary.notarizeText('full verify');
    const certResult = verification.verifyCertificate(response.certificate);
    expect(certResult.valid).toBe(true);
    expect(certResult.checks.merkleProofValid).toBe(true);
    expect(certResult.checks.blockHashValid).toBe(true);
    expect(certResult.checks.blockExistsInChain).toBe(true);
    expect(certResult.checks.chainLinkValid).toBe(true);
  });
});

describe('offlineVerifyCertificate', () => {
  it('validates a certificate without server access', () => {
    const { notary } = setup();
    const response = notary.notarizeText('offline verify');
    const result = offlineVerifyCertificate(response.certificate);
    expect(result.valid).toBe(true);
  });

  it('validates certificate with matching content', () => {
    const { notary } = setup();
    const text = 'match this';
    const response = notary.notarizeText(text);
    const result = offlineVerifyCertificate(response.certificate, text);
    expect(result.valid).toBe(true);
  });

  it('rejects certificate with wrong content', () => {
    const { notary } = setup();
    const response = notary.notarizeText('original');
    const result = offlineVerifyCertificate(response.certificate, 'different');
    expect(result.valid).toBe(false);
    expect(result.error).toContain('does not match');
  });

  it('rejects tampered certificate', () => {
    const { notary } = setup();
    const response = notary.notarizeText('tamper test');
    const tampered = { ...response.certificate, contentHash: hashString('fake') };
    const result = offlineVerifyCertificate(tampered);
    expect(result.valid).toBe(false);
  });
});
