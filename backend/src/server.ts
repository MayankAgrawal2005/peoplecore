import { createApp } from './app';
import { env } from './config/env';
import { logger } from './config/logger';
import { prisma } from './config/prisma';
import { closeRedis } from './config/redis';
import { startWorker } from './workers';

const app = createApp();

const server = app.listen(env.PORT, '0.0.0.0', () => {
  logger.info({ port: env.PORT, env: env.NODE_ENV }, 'PeopleCore API listening');
  startWorker().catch((err) => logger.warn({ err }, 'Worker startup warning'));
});

async function shutdown(signal: string) {
  logger.info({ signal }, 'Shutting down PeopleCore API');
  server.close(async () => {
    await closeRedis();
    await prisma.$disconnect();
    process.exit(0);
  });
}

process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
