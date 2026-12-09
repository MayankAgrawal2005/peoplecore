import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { OrgStatus, Role } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { env } from '../../config/env';
import { requireAuth, requireRole } from '../../middleware/auth';
import { BadRequestError, NotFoundError } from '../../utils/errors';
import { recordAudit } from '../../services/audit.service';
import { checkRedisHealth } from '../../config/redis';

export const platformRouter = Router();

platformRouter.use(requireAuth, requireRole(Role.SUPER_ADMIN));

platformRouter.get('/overview', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const [
      totalOrgs,
      customerOrgs,
      activeOrgs,
      pendingOrgs,
      suspendedOrgs,
      totalUsers,
      totalEmployees,
      failedJobs,
      completedJobs,
      aiLogs,
      fallbackCount,
      recentOrgs,
      recentAudits,
    ] = await Promise.all([
      prisma.organization.count(),
      prisma.organization.count({ where: { slug: { not: 'peoplecore-platform' } } }),
      prisma.organization.count({ where: { status: OrgStatus.ACTIVE, slug: { not: 'peoplecore-platform' } } }),
      prisma.organization.count({ where: { status: OrgStatus.PENDING_VERIFICATION } }),
      prisma.organization.count({ where: { status: OrgStatus.SUSPENDED } }),
      prisma.user.count(),
      prisma.employee.count(),
      prisma.jobExecution.count({ where: { status: { in: ['FAILED', 'DEAD_LETTER'] } } }),
      prisma.jobExecution.count({ where: { status: 'COMPLETED' } }),
      prisma.aIRequestLog.aggregate({
        _count: true,
        _sum: { inputTokens: true, outputTokens: true },
        _avg: { latencyMs: true },
      }),
      prisma.aIRequestLog.count({ where: { wasFallback: true } }),
      prisma.organization.findMany({
        orderBy: { createdAt: 'desc' },
        take: 6,
        select: { id: true, name: true, slug: true, status: true, industry: true, createdAt: true },
      }),
      prisma.auditLog.findMany({
        orderBy: { createdAt: 'desc' },
        take: 8,
        select: { id: true, action: true, resourceType: true, actorRole: true, createdAt: true },
      }),
    ]);

    res.json({
      organizations: {
        total: totalOrgs,
        customerTotal: customerOrgs,
        active: activeOrgs,
        pendingVerification: pendingOrgs,
        suspended: suspendedOrgs,
      },
      totalUsers,
      totalEmployees,
      jobs: { completed: completedJobs, failed: failedJobs },
      aiMetrics: {
        totalRequests: aiLogs._count,
        totalTokens: (aiLogs._sum.inputTokens ?? 0) + (aiLogs._sum.outputTokens ?? 0),
        avgLatencyMs: Math.round(aiLogs._avg.latencyMs ?? 0),
        fallbackCount,
      },
      recentOrgs,
      recentAudits,
    });
  } catch (err) {
    next(err);
  }
});

platformRouter.get('/organizations', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const status = typeof req.query.status === 'string' && req.query.status ? (req.query.status as OrgStatus) : undefined;
    const page = Math.max(1, Number(req.query.page) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(req.query.pageSize) || 25));

    const where: Record<string, unknown> = {};
    if (status) where.status = status;
    if (search) {
      where.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { slug: { contains: search, mode: 'insensitive' } },
        { industry: { contains: search, mode: 'insensitive' } },
      ];
    }

    const [total, rawOrgs] = await Promise.all([
      prisma.organization.count({ where }),
      prisma.organization.findMany({
        where,
        skip: (page - 1) * pageSize,
        take: pageSize,
        orderBy: { createdAt: 'desc' },
        include: {
          _count: { select: { memberships: true, employees: true } },
          memberships: {
            where: { role: { in: [Role.COMPANY_ADMIN, Role.SUPER_ADMIN] } },
            take: 1,
            include: { user: { select: { fullName: true, email: true } } },
          },
        },
      }),
    ]);

    const organizations = rawOrgs.map((o) => ({
      id: o.id,
      name: o.name,
      slug: o.slug,
      industry: o.industry,
      companySize: o.companySize,
      country: o.country,
      timezone: o.timezone,
      currency: o.currency,
      status: o.status,
      isInternal: o.slug === 'peoplecore-platform',
      createdAt: o.createdAt,
      companyAdmin: o.memberships[0]?.user ?? null,
      _count: o._count,
    }));

    res.json({
      organizations,
      pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
    });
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
    if (org.slug === 'peoplecore-platform' && status === 'SUSPENDED') {
      throw new BadRequestError('The internal PeopleCore Platform organization cannot be suspended.');
    }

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

platformRouter.get('/users', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const role = typeof req.query.role === 'string' && req.query.role ? (req.query.role as Role) : undefined;
    const organizationId = typeof req.query.organizationId === 'string' && req.query.organizationId ? req.query.organizationId : undefined;

    const where: Record<string, unknown> = {};
    if (search) {
      where.OR = [
        { fullName: { contains: search, mode: 'insensitive' } },
        { email: { contains: search, mode: 'insensitive' } },
      ];
    }
    if (role || organizationId) {
      where.memberships = {
        some: {
          ...(role ? { role } : {}),
          ...(organizationId ? { organizationId } : {}),
        },
      };
    }

    const users = await prisma.user.findMany({
      where,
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
            id: true,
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

platformRouter.patch('/users/:id/status', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { isActive } = z.object({ isActive: z.boolean() }).parse(req.body);
    const targetId = String(req.params.id);
    if (targetId === req.auth!.userId && !isActive) {
      throw new BadRequestError('You cannot deactivate your own Super Admin account.');
    }
    const updated = await prisma.user.update({
      where: { id: targetId },
      data: { isActive },
      select: { id: true, email: true, fullName: true, isActive: true },
    });
    await recordAudit({
      actorUserId: req.auth!.userId,
      actorRole: req.auth!.role,
      action: isActive ? 'PLATFORM_USER_ACTIVATED' : 'PLATFORM_USER_DEACTIVATED',
      resourceType: 'User',
      resourceId: targetId,
      requestId: req.requestId,
      ipAddress: req.ip,
    });
    res.json({ user: updated });
  } catch (err) {
    next(err);
  }
});

platformRouter.get('/integrations', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const [events, emailLogs, redisHealth] = await Promise.all([
      prisma.integrationEvent.findMany({ orderBy: { createdAt: 'desc' }, take: 50 }),
      prisma.emailDeliveryLog.findMany({
        orderBy: { createdAt: 'desc' },
        take: 50,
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
      checkRedisHealth(),
    ]);

    let pyStatus = 'UNAVAILABLE';
    try {
      const r = await fetch(`${env.PYTHON_SERVICE_URL}/health`, { signal: AbortSignal.timeout(3000) });
      if (r.ok) pyStatus = 'CONNECTED';
    } catch {
      pyStatus = 'UNAVAILABLE';
    }

    const statuses = [
      { name: 'Supabase PostgreSQL', category: 'Database', status: 'CONNECTED', detail: 'TLS verified session pooler' },
      { name: 'Supabase Storage', category: 'Object Storage', status: env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY ? 'CONFIGURED' : 'UNCONFIGURED', detail: '3 private buckets' },
      { name: 'Brevo Email API', category: 'Transactional Email', status: env.BREVO_API_KEY ? 'CONFIGURED' : 'UNCONFIGURED', detail: `Sender: ${env.EMAIL_FROM}` },
      { name: 'Redis & BullMQ', category: 'Cache & Queues', status: redisHealth.status === 'up' ? 'CONNECTED' : 'UNAVAILABLE', detail: redisHealth.latencyMs ? `${redisHealth.latencyMs}ms` : 'Offline' },
      { name: 'Python FastAPI', category: 'Payroll & AI Engine', status: pyStatus, detail: 'Decimal payroll & analytics' },
      { name: 'Razorpay Test Mode', category: 'Sandbox Payments', status: env.RAZORPAY_ENABLED ? 'CONFIGURED' : 'DISABLED', detail: 'Simulation only (test mode)' },
      { name: 'AI Provider', category: 'HR Assistant', status: env.AI_ENABLED ? 'CONFIGURED' : 'DISABLED', detail: `${env.AI_PROVIDER} (${env.AI_MODEL})` },
    ];

    res.json({ statuses, events, emailLogs, checkedAt: new Date().toISOString() });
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

platformRouter.post('/outbox/:id/retry', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const item = await prisma.outboxEvent.findUnique({ where: { id: String(req.params.id) } });
    if (!item) throw new NotFoundError('Outbox event not found');
    const updated = await prisma.outboxEvent.update({
      where: { id: item.id },
      data: { status: 'PENDING', nextAttemptAt: new Date() },
    });
    res.json({ outboxEvent: updated });
  } catch (err) {
    next(err);
  }
});

platformRouter.get('/audit-logs', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const action = typeof req.query.action === 'string' && req.query.action ? req.query.action : undefined;
    const where: Record<string, unknown> = {};
    if (action) where.action = action;
    if (search) {
      where.OR = [
        { action: { contains: search, mode: 'insensitive' } },
        { resourceType: { contains: search, mode: 'insensitive' } },
        { requestId: { contains: search, mode: 'insensitive' } },
      ];
    }

    const logs = await prisma.auditLog.findMany({
      where,
      include: { organization: { select: { name: true, slug: true } } },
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
    const dbStart = Date.now();
    await prisma.$queryRaw`SELECT 1`;
    const dbLatencyMs = Date.now() - dbStart;
    const redis = await checkRedisHealth();

    let pythonStatus = 'down';
    let pythonLatencyMs: number | null = null;
    try {
      const pyStart = Date.now();
      const r = await fetch(`${env.PYTHON_SERVICE_URL}/health`, { signal: AbortSignal.timeout(3000) });
      if (r.ok) {
        pythonStatus = 'up';
        pythonLatencyMs = Date.now() - pyStart;
      }
    } catch {
      pythonStatus = 'down';
    }

    res.json({
      api: 'up',
      database: 'up',
      databaseLatencyMs: dbLatencyMs,
      redis: redis.status,
      redisLatencyMs: redis.latencyMs ?? null,
      python: pythonStatus,
      pythonLatencyMs,
      worker: env.ENABLE_WORKER ? (redis.status === 'up' ? 'up' : 'degraded') : 'disabled',
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    next(err);
  }
});

platformRouter.get('/ai-metrics', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const [logs, executions, aggregate, fallbackCount] = await Promise.all([
      prisma.aIRequestLog.findMany({ orderBy: { createdAt: 'desc' }, take: 100 }),
      prisma.agentExecution.findMany({ orderBy: { createdAt: 'desc' }, take: 30 }),
      prisma.aIRequestLog.aggregate({
        _count: true,
        _sum: { inputTokens: true, outputTokens: true },
        _avg: { latencyMs: true },
      }),
      prisma.aIRequestLog.count({ where: { wasFallback: true } }),
    ]);

    res.json({
      summary: {
        totalRequests: aggregate._count,
        totalTokens: (aggregate._sum.inputTokens ?? 0) + (aggregate._sum.outputTokens ?? 0),
        avgLatencyMs: Math.round(aggregate._avg.latencyMs ?? 0),
        fallbackCount,
        provider: env.AI_PROVIDER,
        model: env.AI_MODEL,
        aiEnabled: env.AI_ENABLED,
      },
      logs,
      executions,
    });
  } catch (err) {
    next(err);
  }
});
