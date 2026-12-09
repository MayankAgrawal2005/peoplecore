import { Worker, Queue } from 'bullmq';
import { env } from '../config/env';
import { logger } from '../config/logger';
import { createBullMQConnection } from '../config/redis';
import { prisma } from '../config/prisma';
import { processPendingOutboxEvents } from '../services/outbox.service';

const QUEUE_NAME = `${env.REDIS_KEY_PREFIX}-jobs`;

export async function startWorker(): Promise<void> {
  if (!env.ENABLE_WORKER) {
    logger.info('Background worker disabled via ENABLE_WORKER=false');
    return;
  }

  const connection = createBullMQConnection();
  if (!connection) {
    logger.warn('Redis unavailable; running outbox poller in database-only fallback mode');
  } else {
    try {
      await connection.connect();
      const queue = new Queue(QUEUE_NAME, { connection, prefix: env.REDIS_KEY_PREFIX });
      const worker = new Worker(
        QUEUE_NAME,
        async (job) => {
          const exec = await prisma.jobExecution.create({
            data: {
              queueName: QUEUE_NAME,
              jobName: job.name,
              jobId: job.id ?? null,
              status: 'RUNNING',
              startedAt: new Date(),
            },
          });
          try {
            if (job.name === 'outbox:process') {
              await processPendingOutboxEvents(25);
            }
            await prisma.jobExecution.update({
              where: { id: exec.id },
              data: { status: 'COMPLETED', completedAt: new Date() },
            });
          } catch (err) {
            await prisma.jobExecution.update({
              where: { id: exec.id },
              data: {
                status: job.attemptsMade >= 3 ? 'DEAD_LETTER' : 'FAILED',
                attempts: job.attemptsMade + 1,
                error: err instanceof Error ? err.message : 'Job error',
              },
            });
            throw err;
          }
        },
        { connection, prefix: env.REDIS_KEY_PREFIX, concurrency: 2 }
      );

      worker.on('failed', (job, err) => {
        logger.error({ jobId: job?.id, err: err.message }, 'BullMQ job failed');
      });

      if (env.ENABLE_SCHEDULER) {
        await queue.add(
          'outbox:process',
          {},
          { repeat: { every: 30000 }, removeOnComplete: 20, removeOnFail: 20 }
        );
      }
      logger.info({ queue: QUEUE_NAME }, 'BullMQ worker started');
    } catch (err) {
      logger.warn({ err }, 'BullMQ failed to start; falling back to outbox interval');
    }
  }

  if (env.ENABLE_SCHEDULER) {
    setInterval(() => {
      processPendingOutboxEvents(20).catch((err) => {
        logger.error({ err }, 'Outbox recovery tick failed');
      });
    }, 30000);
  }
}

if (require.main === module) {
  startWorker().catch((err) => {
    logger.fatal({ err }, 'Worker crashed on startup');
    process.exit(1);
  });
}
