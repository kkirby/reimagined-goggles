import type { FastifyInstance } from 'fastify';
import type { Certificate } from '../types/index.js';
import { VerificationService, offlineVerifyCertificate } from '../services/verification.js';
import { NotaryService } from '../services/notary.js';

export function registerVerifyRoutes(
  app: FastifyInstance,
  verification: VerificationService,
  notary: NotaryService
): void {
  /**
   * GET /api/v1/verify/hash/:hash
   * Check if a content hash has been notarized.
   * Returns the earliest notarization — the one that proves "first."
   */
  app.get<{
    Params: { hash: string };
  }>('/api/v1/verify/hash/:hash', {
    schema: {
      params: {
        type: 'object',
        required: ['hash'],
        properties: {
          hash: { type: 'string', pattern: '^[a-f0-9]{64}$' },
        },
      },
    },
  }, async (request, reply) => {
    const result = verification.verifyHash(request.params.hash);
    return reply.code(result.valid ? 200 : 404).send(result);
  });

  /**
   * POST /api/v1/verify/text
   * Verify text content was notarized.
   * Body: { content: string }
   */
  app.post<{
    Body: { content: string };
  }>('/api/v1/verify/text', {
    schema: {
      body: {
        type: 'object',
        required: ['content'],
        properties: {
          content: { type: 'string', minLength: 1 },
        },
      },
    },
  }, async (request, reply) => {
    const result = verification.verifyText(request.body.content);
    return reply.code(result.valid ? 200 : 404).send(result);
  });

  /**
   * POST /api/v1/verify/file
   * Verify a file was notarized. Upload the file, we hash it and check.
   */
  app.post('/api/v1/verify/file', async (request, reply) => {
    const data = await request.file();
    if (!data) {
      return reply.code(400).send({ error: 'No file provided', code: 'NO_FILE' });
    }

    const chunks: Buffer[] = [];
    for await (const chunk of data.file) {
      chunks.push(chunk);
    }
    const buffer = Buffer.concat(chunks);

    const result = verification.verifyFile(buffer);
    return reply.code(result.valid ? 200 : 404).send(result);
  });

  /**
   * POST /api/v1/verify/certificate
   * Verify a self-contained certificate against the chain.
   * This is the full trust verification — checks Merkle proof,
   * block hash, chain existence, and chain link.
   */
  app.post<{
    Body: Certificate;
  }>('/api/v1/verify/certificate', async (request, reply) => {
    const cert = request.body as Certificate;

    if (!cert || !cert.contentHash || !cert.block) {
      return reply.code(400).send({ error: 'Invalid certificate format', code: 'INVALID_CERT' });
    }

    const result = verification.verifyCertificate(cert);
    return reply.code(result.valid ? 200 : 400).send(result);
  });

  /**
   * POST /api/v1/verify/certificate/offline
   * Verify a certificate without chain access — pure math check.
   * Proves the hash-to-block relationship is valid.
   * Anyone can do this locally, but we offer it as a convenience.
   */
  app.post<{
    Body: { certificate: Certificate; content?: string };
  }>('/api/v1/verify/certificate/offline', async (request, reply) => {
    const { certificate, content } = request.body;

    if (!certificate || !certificate.contentHash || !certificate.block) {
      return reply.code(400).send({ error: 'Invalid certificate format', code: 'INVALID_CERT' });
    }

    const result = offlineVerifyCertificate(certificate, content);
    return reply.code(result.valid ? 200 : 400).send(result);
  });

  /**
   * GET /api/v1/notarization/:id
   * Get a specific notarization by ID, with its certificate.
   */
  app.get<{
    Params: { id: string };
  }>('/api/v1/notarization/:id', async (request, reply) => {
    const notarization = notary.getNotarization(request.params.id);
    if (!notarization) {
      return reply.code(404).send({ error: 'Notarization not found', code: 'NOT_FOUND' });
    }

    const certificate = notary.buildCertificate(notarization);
    return reply.send({ notarization, certificate });
  });
}
