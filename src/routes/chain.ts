import type { FastifyInstance } from 'fastify';
import type { ChainStatus } from '../types/index.js';
import { Chain } from '../blockchain/chain.js';

export function registerChainRoutes(
  app: FastifyInstance,
  chain: Chain
): void {
  /**
   * GET /api/v1/chain/status
   * Public chain status — height, latest block, total notarizations.
   */
  app.get('/api/v1/chain/status', async (_request, reply) => {
    const latest = chain.getLatestBlock();
    const genesis = chain.getBlock(0);

    const status: ChainStatus = {
      height: latest.height,
      latestBlockHash: latest.hash,
      totalNotarizations: chain.getTotalNotarizations(),
      genesisTimestamp: genesis?.timestamp ?? 0,
      latestBlockTimestamp: latest.timestamp,
    };

    return reply.send(status);
  });

  /**
   * GET /api/v1/chain/block/:height
   * Get a specific block by height.
   */
  app.get<{
    Params: { height: string };
  }>('/api/v1/chain/block/:height', async (request, reply) => {
    const height = parseInt(request.params.height, 10);
    if (isNaN(height) || height < 0) {
      return reply.code(400).send({ error: 'Invalid block height', code: 'INVALID_HEIGHT' });
    }

    const block = chain.getBlock(height);
    if (!block) {
      return reply.code(404).send({ error: 'Block not found', code: 'BLOCK_NOT_FOUND' });
    }

    return reply.send(block);
  });

  /**
   * GET /api/v1/chain/verify
   * Verify the entire chain's integrity — walks every block
   * and confirms hash links are valid.
   */
  app.get('/api/v1/chain/verify', async (_request, reply) => {
    const result = chain.verifyChainIntegrity();
    return reply.code(result.valid ? 200 : 500).send(result);
  });
}
