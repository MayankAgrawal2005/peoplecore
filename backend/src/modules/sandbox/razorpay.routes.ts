import { Router, Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { env } from '../../config/env';
import { requireAuth, requirePermission, requireTenant } from '../../middleware/auth';
import { PERMISSIONS } from '../../security/permissions';
import { BadRequestError, ServiceUnavailableError } from '../../utils/errors';

export const razorpayRouter = Router();

razorpayRouter.get('/status', requireAuth, (_req: Request, res: Response) => {
  res.json({
    enabled: env.RAZORPAY_ENABLED,
    mode: env.RAZORPAY_MODE,
    simulationOnly: true,
  });
});

razorpayRouter.post(
  '/sandbox-order',
  requireAuth,
  requireTenant,
  requirePermission(PERMISSIONS.PAYROLL_PUBLISH),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      if (!env.RAZORPAY_ENABLED) {
        throw new ServiceUnavailableError('Razorpay sandbox demonstration is disabled by configuration.');
      }
      if (env.RAZORPAY_MODE !== 'test' || (env.RAZORPAY_KEY_ID && !env.RAZORPAY_KEY_ID.startsWith('rzp_test_'))) {
        throw new BadRequestError('Only Razorpay Test Mode credentials are permitted.');
      }

      const { amountPaise } = z
        .object({ amountPaise: z.number().int().min(100).max(10000000) })
        .parse(req.body);

      const orderId = `order_sim_${crypto.randomBytes(8).toString('hex')}`;
      const record = await prisma.sandboxPayment.create({
        data: {
          organizationId: req.auth!.orgId!,
          orderId,
          amountPaise,
          currency: 'INR',
          status: 'CREATED',
          isSimulated: true,
          label: 'SIMULATED_SANDBOX_ONLY',
        },
      });

      res.status(201).json({ order: record, simulationNotice: 'SIMULATED SANDBOX ORDER — NO REAL MONEY' });
    } catch (err) {
      next(err);
    }
  }
);

razorpayRouter.post(
  '/verify-payment',
  requireAuth,
  requireTenant,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      if (!env.RAZORPAY_ENABLED) {
        throw new ServiceUnavailableError('Razorpay sandbox demonstration is disabled.');
      }
      const { orderId, paymentId, signature } = z
        .object({
          orderId: z.string().min(1),
          paymentId: z.string().min(1),
          signature: z.string().min(1),
        })
        .parse(req.body);

      const expected = crypto
        .createHmac('sha256', env.RAZORPAY_KEY_SECRET || 'test_secret')
        .update(`${orderId}|${paymentId}`)
        .digest('hex');

      if (expected !== signature) {
        throw new BadRequestError('Invalid Razorpay sandbox payment signature.');
      }

      const updated = await prisma.sandboxPayment.update({
        where: { orderId },
        data: { paymentId, status: 'VERIFIED_SIMULATED' },
      });
      res.json({ payment: updated });
    } catch (err) {
      next(err);
    }
  }
);

export async function handleRazorpayWebhook(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!env.RAZORPAY_ENABLED) {
      res.status(503).json({ error: { code: 'DISABLED', message: 'Razorpay sandbox disabled' } });
      return;
    }

    const signature = req.header('x-razorpay-signature');
    const rawBody = typeof req.body === 'string' ? req.body : JSON.stringify(req.body);
    const expected = crypto
      .createHmac('sha256', env.RAZORPAY_WEBHOOK_SECRET || 'test_webhook_secret')
      .update(rawBody)
      .digest('hex');

    if (!signature || signature !== expected) {
      res.status(400).json({ error: { code: 'INVALID_SIGNATURE', message: 'Invalid webhook signature' } });
      return;
    }

    const parsed = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
    const eventId = String(parsed?.event_id || crypto.createHash('sha256').update(rawBody).digest('hex'));
    const existing = await prisma.webhookEvent.findUnique({ where: { eventId } });
    if (existing) {
      res.json({ status: 'duplicate_ignored' });
      return;
    }

    await prisma.webhookEvent.create({
      data: {
        provider: 'razorpay',
        eventId,
        eventType: String(parsed?.event || 'payment.captured'),
        payloadHash: crypto.createHash('sha256').update(rawBody).digest('hex'),
      },
    });

    res.json({ status: 'processed_simulated' });
  } catch (err) {
    next(err);
  }
}
