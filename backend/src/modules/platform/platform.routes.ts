import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { OrgStatus, Role } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { requireAuth, requireRole } from '../../middleware/auth';
import { NotFoundError } from '../../utils/errors';
import { recordAudit } from '../../services/audit.service';
import { checkRedisHealth } from '../../config/redis';

export const platformRouter = Router();

platformRouter.use(requireAuth, requireRole(Role.SUPER_ADMIN));

platformRouter.get('/overview', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const [totalOrgs, activeOrgs, suspendedOrgs, totalUsers, recentIntegrations, failedJobs, aiLogs] =
      await Promise.all([
        prisma.organization.count(),
        prisma.organization.count({ where: { status: OrgStatus.ACTIVE } }),
        prisma.organization.count({ where: { status: OrgStatus.SUSPENDED } }),
        prisma.user.count(),
        prisma.integrationEvent.count(),
        prisma.jobExecution.count({ where: { status: { in: ['FAILED', 'DEAD_LETTER'] } } }),
        prisma.aIRequestLog.aggregate({
          _count: true,
          _sum: { inputTokens: true, outputTokens: true },
          _avg: { latencyMs: true },
        }),
      ]);

    res.json({
      organizations: { total: totalOrgs, active: activeOrgs, suspended: suspendedOrgs },
      totalUsers,
      recentIntegrations,
      failedJobs,
      aiMetrics: {
        totalRequests: aiLogs._count,
        totalTokens: (aiLogs._sum.inputTokens ?? 0) + (aiLogs._sum.outputTokens ?? 0),
        avgLatencyMs: Math.round(aiLogs._avg.latencyMs ?? 0),
      },
    });
  } catch (err) {
    next(err);
  }
});

platformRouter.get('/organizations', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const organizations = await prisma.organization.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        _count: { select: { memberships: true, employees: true } },
      },
    });
    res.json({ organizations });
  } catch (err) {
    next(err);
  }
});

platformRouter.patch('/organizations/:id/status', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { status, reason } = z
      .object({
        status: z.enum(['ACTIVE', 'SUSPENDED']),
        reason: z.string().min(3).max(500).optional(),
      })
      .parse(req.body);

    const org = await prisma.organization.findUnique({ where: { id: String(req.params.id) } });
    if (!org) throw new NotFoundError('Organization not found');

    const updated = await prisma.organization.update({
      where: { id: org.id },
      data: { status: status as OrgStatus },
    });

    await recordAudit({
      organizationId: org.id,
      actorUserId: req.auth!.userId,
      actorRole: req.auth!.role,
      action: status === 'SUSPENDED' ? 'ORGANIZATION_SUSPENDED' : 'ORGANIZATION_REACTIVATED',
      resourceType: 'Organization',
      resourceId: org.id,
      requestId: req.requestId,
      ipAddress: req.ip,
      beforeState: { status: org.status },
      afterState: { status: updated.status, reason },
    });

    res.json({ organization: updated });
  } catch (err) {
    next(err);
  }
});

platformRouter.get('/users', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const users = await prisma.user.findMany({
      orderBy: { createdAt: 'desc' },
      take: 100,
      select: {
        id: true,
        email: true,
        fullName: true,
        isActive: true,
        isEmailVerified: true,
        lastLoginAt: true,
        createdAt: true,
        memberships: {
          select: {
            role: true,
            isActive: true,
            organization: { select: { id: true, name: true, slug: true } },
          },
        },
      },
    });
    res.json({ users });
  } catch (err) {
    next(err);
  }
});

platformRouter.get('/integrations', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const [events, emailLogs] = await Promise.all([
      prisma.integrationEvent.findMany({ orderBy: { createdAt: 'desc' }, take: 100 }),
      prisma.emailDeliveryLog.findMany({
        orderBy: { createdAt: 'desc' },
        take: 100,
        select: {
          id: true,
          templateName: true,
          provider: true,
          status: true,
          retryCount: true,
          errorMessage: true,
          createdAt: true,
        },
      }),
    ]);
    res.json({ events, emailLogs });
  } catch (err) {
    next(err);
  }
});

platformRouter.get('/jobs', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const [jobs, outbox] = await Promise.all([
      prisma.jobExecution.findMany({ orderBy: { createdAt: 'desc' }, take: 100 }),
      prisma.outboxEvent.findMany({ orderBy: { createdAt: 'desc' }, take: 100 }),
    ]);
    res.json({ jobs, outbox });
  } catch (err) {
    next(err);
  }
});

platformRouter.get('/audit-logs', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const logs = await prisma.auditLog.findMany({
      orderBy: { createdAt: 'desc' },
      take: 150,
    });
    res.json({ logs });
  } catch (err) {
    next(err);
  }
});

platformRouter.get('/health', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    const redis = await checkRedisHealth();
    res.json({
      database: 'up',
      redis: redis.status,
      redisLatencyMs: redis.latencyMs ?? null,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    next(err);
  }
});

platformRouter.get('/ai-metrics', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const logs = await prisma.aIRequestLog.findMany({
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    res.json({ logs });
  } catch (err) {
    next(err);
  }
});
