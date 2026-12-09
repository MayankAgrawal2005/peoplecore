import { OutboxStatus, Prisma } from '@prisma/client';
import { prisma } from '../config/prisma';
import { logger } from '../config/logger';
import { sendTransactionalEmail } from '../integrations/brevo';

export async function enqueueOutboxEvent(
  tx: Prisma.TransactionClient,
  params: {
    organizationId?: string | null;
    eventType: string;
    payload: Record<string, unknown>;
  }
) {
  return tx.outboxEvent.create({
    data: {
      organizationId: params.organizationId ?? null,
      eventType: params.eventType,
      payload: params.payload as Prisma.InputJsonValue,
      status: OutboxStatus.PENDING,
    },
  });
}

export async function processPendingOutboxEvents(limit = 20): Promise<number> {
  const events = await prisma.outboxEvent.findMany({
    where: {
      status: { in: [OutboxStatus.PENDING, OutboxStatus.FAILED] },
      nextAttemptAt: { lte: new Date() },
    },
    orderBy: { createdAt: 'asc' },
    take: limit,
  });

  let processed = 0;
  for (const event of events) {
    const claimed = await prisma.outboxEvent.updateMany({
      where: { id: event.id, status: event.status },
      data: { status: OutboxStatus.PROCESSING },
    });
    if (claimed.count === 0) continue;

    try {
      if (event.eventType === 'SEND_EMAIL') {
        const payload = event.payload as {
          toEmail: string;
          toName?: string;
          subject: string;
          templateName: string;
          htmlContent: string;
        };
        const result = await sendTransactionalEmail({
          organizationId: event.organizationId,
          ...payload,
        });
        if (result.status === 'DELIVERY_FAILED') {
          throw new Error(result.errorMessage || 'Email delivery failed');
        }
      }

      await prisma.outboxEvent.update({
        where: { id: event.id },
        data: { status: OutboxStatus.COMPLETED },
      });
      processed++;
    } catch (err) {
      const nextAttempts = event.attempts + 1;
      const isDead = nextAttempts >= event.maxAttempts;
      const backoffMs = Math.min(60000, 2000 * Math.pow(2, nextAttempts));
      await prisma.outboxEvent.update({
        where: { id: event.id },
        data: {
          status: isDead ? OutboxStatus.DEAD_LETTER : OutboxStatus.FAILED,
          attempts: nextAttempts,
          lastError: err instanceof Error ? err.message : 'Outbox processing error',
          nextAttemptAt: new Date(Date.now() + backoffMs),
        },
      });
      logger.warn({ eventId: event.id, nextAttempts, isDead }, 'Outbox event failed');
    }
  }
  return processed;
}
