import Redis from 'ioredis';
import { env } from './env';
import { logger } from './logger';

let redisClient: Redis | null = null;
let redisAvailable = false;

export function createBullMQConnection(): Redis | null {
  try {
    const isTls = env.REDIS_URL.startsWith('rediss://');
    return new Redis(env.REDIS_URL, {
      maxRetriesPerRequest: null,
      enableReadyCheck: true,
      lazyConnect: true,
      tls: isTls ? { rejectUnauthorized: true } : undefined,
    });
  } catch (err) {
    logger.warn({ err }, 'Failed to create BullMQ Redis connection');
    return null;
  }
}

export function getRedisClient(): Redis | null {
  if (redisClient) return redisClient;

  try {
    const isTls = env.REDIS_URL.startsWith('rediss://');
    redisClient = new Redis(env.REDIS_URL, {
      keyPrefix: `${env.REDIS_KEY_PREFIX}:`,
      maxRetriesPerRequest: null,
      enableReadyCheck: true,
      lazyConnect: true,
      tls: isTls ? { rejectUnauthorized: true } : undefined,
      retryStrategy(times) {
        if (times > 3) return null;
        return Math.min(times * 200, 2000);
      },
    });

    redisClient.on('ready', () => {
      redisAvailable = true;
    });

    redisClient.on('error', (err) => {
      redisAvailable = false;
      logger.warn({ err: err.message }, 'Redis connection error');
    });

    return redisClient;
  } catch (err) {
    logger.warn({ err }, 'Failed to initialize Redis client');
    return null;
  }
}

export function isRedisAvailable(): boolean {
  return redisAvailable;
}

export async function checkRedisHealth(): Promise<{ status: 'up' | 'down'; latencyMs?: number }> {
  const client = getRedisClient();
  if (!client) return { status: 'down' };
  const start = Date.now();
  try {
    await client.connect().catch(() => undefined);
    const pong = await client.ping();
    if (pong === 'PONG') {
      redisAvailable = true;
      return { status: 'up', latencyMs: Date.now() - start };
    }
    return { status: 'down' };
  } catch {
    redisAvailable = false;
    return { status: 'down' };
  }
}

export async function closeRedis(): Promise<void> {
  if (redisClient) {
    await redisClient.quit().catch(() => undefined);
    redisClient = null;
    redisAvailable = false;
  }
}
