import Fastify from 'fastify';
import fastifyMultipart from '@fastify/multipart';
import fastifyCors from '@fastify/cors';
import fastifyRateLimit from '@fastify/rate-limit';
import type { Config } from './config.js';
import { createDatabase } from './storage/database.js';
import { Chain } from './blockchain/chain.js';
import { NotaryService } from './services/notary.js';
import { VerificationService } from './services/verification.js';
import { registerNotarizeRoutes } from './routes/notarize.js';
import { registerVerifyRoutes } from './routes/verify.js';
import { registerChainRoutes } from './routes/chain.js';

export async function buildServer(config: Config) {
  const app = Fastify({
    logger: {
      level: process.env['LOG_LEVEL'] ?? 'info',
      transport: process.env['NODE_ENV'] !== 'production'
        ? { target: 'pino-pretty', options: { translateTime: 'HH:MM:ss' } }
        : undefined,
    },
    bodyLimit: config.maxFileSize,
  });

  // Plugins
  await app.register(fastifyCors, {
    origin: process.env['CORS_ORIGIN'] ?? true,
    methods: ['GET', 'POST'],
  });

  await app.register(fastifyRateLimit, {
    max: config.rateLimitMax,
    timeWindow: config.rateLimitWindow,
  });

  await app.register(fastifyMultipart, {
    limits: {
      fileSize: config.maxFileSize,
      files: 1, // One file per request
    },
  });

  // Database and services
  const db = createDatabase(config.dbPath);
  const chain = new Chain(db);
  const notary = new NotaryService(db, chain);
  const verification = new VerificationService(chain, notary);

  // Routes
  registerNotarizeRoutes(app, notary, config);
  registerVerifyRoutes(app, verification, notary);
  registerChainRoutes(app, chain);

  // Health check
  app.get('/health', async () => ({ status: 'ok', timestamp: Date.now() }));

  // Graceful shutdown — close the database cleanly
  app.addHook('onClose', () => {
    db.close();
  });

  return app;
}
