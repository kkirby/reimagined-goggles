import type { FastifyInstance } from 'fastify';
import { NotaryService, NotaryError } from '../services/notary.js';
import type { Config } from '../config.js';

export function registerNotarizeRoutes(
  app: FastifyInstance,
  notary: NotaryService,
  _config: Config
): void {
  /**
   * POST /api/v1/notarize/text
   * Notarize text content.
   * Body: { content: string, metadata?: object }
   */
  app.post<{
    Body: { content: string; metadata?: Record<string, unknown> };
  }>('/api/v1/notarize/text', {
    schema: {
      body: {
        type: 'object',
        required: ['content'],
        properties: {
          content: { type: 'string', minLength: 1, maxLength: 10_000_000 },
          metadata: { type: 'object' },
        },
      },
    },
  }, async (request, reply) => {
    try {
      const { content, metadata } = request.body;
      const result = notary.notarizeText(content, metadata);
      return reply.code(201).send(result);
    } catch (err) {
      return handleError(reply, err);
    }
  });

  /**
   * POST /api/v1/notarize/file
   * Notarize a file upload. Accepts multipart/form-data.
   * The file is hashed but never stored.
   */
  app.post('/api/v1/notarize/file', async (request, reply) => {
    try {
      const data = await request.file();
      if (!data) {
        return reply.code(400).send({ error: 'No file provided', code: 'NO_FILE' });
      }

      const chunks: Buffer[] = [];
      for await (const chunk of data.file) {
        chunks.push(chunk);
      }
      const buffer = Buffer.concat(chunks);

      if (buffer.length === 0) {
        return reply.code(400).send({ error: 'Empty file', code: 'EMPTY_FILE' });
      }

      // Parse metadata from fields if provided
      let metadata: Record<string, unknown> | undefined;
      if (data.fields['metadata']) {
        const metadataField = data.fields['metadata'];
        if (metadataField && 'value' in metadataField) {
          try {
            metadata = JSON.parse(metadataField.value as string) as Record<string, unknown>;
          } catch {
            return reply.code(400).send({ error: 'Invalid metadata JSON', code: 'INVALID_METADATA' });
          }
        }
      }

      const result = notary.notarizeFile(
        buffer,
        data.mimetype,
        data.filename,
        metadata
      );
      return reply.code(201).send(result);
    } catch (err) {
      return handleError(reply, err);
    }
  });

  /**
   * POST /api/v1/notarize/hash
   * Notarize a pre-computed SHA-256 hash.
   * For maximum privacy: client hashes locally, never sends content.
   * Body: { hash: string (64 hex chars), metadata?: object }
   */
  app.post<{
    Body: { hash: string; metadata?: Record<string, unknown> };
  }>('/api/v1/notarize/hash', {
    schema: {
      body: {
        type: 'object',
        required: ['hash'],
        properties: {
          hash: { type: 'string', pattern: '^[a-f0-9]{64}$' },
          metadata: { type: 'object' },
        },
      },
    },
  }, async (request, reply) => {
    try {
      const { hash, metadata } = request.body;
      const result = notary.notarizeHash(hash, metadata);
      return reply.code(201).send(result);
    } catch (err) {
      return handleError(reply, err);
    }
  });
}

function handleError(reply: { code: (c: number) => { send: (b: unknown) => unknown } }, err: unknown) {
  if (err instanceof NotaryError) {
    return reply.code(400).send({ error: err.message, code: err.code });
  }
  throw err;
}
