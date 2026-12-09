import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { ReviewStatus, Role } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { assertCanManageEmployee, requireAuth, requirePermission, requireTenant } from '../../middleware/auth';
import { PERMISSIONS } from '../../security/permissions';
import { BadRequestError, ForbiddenError, NotFoundError } from '../../utils/errors';

export const performanceRouter = Router();

performanceRouter.use(requireAuth, requireTenant);

performanceRouter.get('/cycles', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const cycles = await prisma.performanceCycle.findMany({
      where: { organizationId: req.auth!.orgId! },
      orderBy: { startDate: 'desc' },
    });
    res.json({ cycles });
  } catch (err) {
    next(err);
  }
});

performanceRouter.post(
  '/cycles',
  requirePermission(PERMISSIONS.PERFORMANCE_CYCLE_MANAGE),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const input = z
        .object({
          name: z.string().min(2).max(120),
          startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
          endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        })
        .parse(req.body);

      const cycle = await prisma.performanceCycle.create({
        data: {
          organizationId: req.auth!.orgId!,
          name: input.name.trim(),
          startDate: new Date(`${input.startDate}T00:00:00.000Z`),
          endDate: new Date(`${input.endDate}T00:00:00.000Z`),
        },
      });
      res.status(201).json({ cycle });
    } catch (err) {
      next(err);
    }
  }
);

performanceRouter.get('/goals', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const orgId = req.auth!.orgId!;
    const isHrOrAdmin = req.auth!.role === Role.COMPANY_ADMIN || req.auth!.role === Role.HR_OFFICER;
    const where: Record<string, unknown> = { organizationId: orgId };
    if (req.auth!.role === Role.MANAGER) {
      where.employee = { OR: [{ reportingManagerId: req.auth!.employeeId }, { id: req.auth!.employeeId }] };
    } else if (!isHrOrAdmin) {
      where.employeeId = req.auth!.employeeId;
    }

    const goals = await prisma.performanceGoal.findMany({
      where,
      include: {
        cycle: { select: { id: true, name: true } },
        employee: { select: { id: true, fullName: true, employeeCode: true } },
      },
      orderBy: { targetDate: 'asc' },
    });
    res.json({ goals });
  } catch (err) {
    next(err);
  }
});

performanceRouter.post(
  '/goals',
  requirePermission(PERMISSIONS.PERFORMANCE_GOAL_MANAGE),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const orgId = req.auth!.orgId!;
      const input = z
        .object({
          cycleId: z.string().min(1),
          employeeId: z.string().min(1),
          title: z.string().min(2).max(150),
          description: z.string().min(3).max(1000),
          targetDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        })
        .parse(req.body);

      await assertCanManageEmployee(req.auth!, input.employeeId);
      const goal = await prisma.performanceGoal.create({
        data: {
          organizationId: orgId,
          cycleId: input.cycleId,
          employeeId: input.employeeId,
          title: input.title.trim(),
          description: input.description.trim(),
          targetDate: new Date(`${input.targetDate}T00:00:00.000Z`),
          createdBy: req.auth!.userId,
        },
      });
      res.status(201).json({ goal });
    } catch (err) {
      next(err);
    }
  }
);

performanceRouter.patch('/goals/:id/progress', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const goal = await prisma.performanceGoal.findFirst({
      where: { id: String(req.params.id), organizationId: req.auth!.orgId! },
    });
    if (!goal) throw new NotFoundError('Goal not found');
    await assertCanManageEmployee(req.auth!, goal.employeeId);

    const { progressPct } = z.object({ progressPct: z.number().int().min(0).max(100) }).parse(req.body);
    const updated = await prisma.performanceGoal.update({
      where: { id: goal.id },
      data: { progressPct },
    });
    res.json({ goal: updated });
  } catch (err) {
    next(err);
  }
});

performanceRouter.get('/reviews', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const orgId = req.auth!.orgId!;
    const isHrOrAdmin = req.auth!.role === Role.COMPANY_ADMIN || req.auth!.role === Role.HR_OFFICER;
    const where: Record<string, unknown> = { organizationId: orgId };
    if (req.auth!.role === Role.MANAGER) {
      where.employee = { OR: [{ reportingManagerId: req.auth!.employeeId }, { id: req.auth!.employeeId }] };
    } else if (!isHrOrAdmin) {
      where.employeeId = req.auth!.employeeId;
    }

    const reviews = await prisma.performanceReview.findMany({
      where,
      include: {
        cycle: { select: { id: true, name: true } },
        employee: { select: { id: true, fullName: true, employeeCode: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    // Redact confidential manager/HR notes from employee unless published
    const sanitized = reviews.map((r) => {
      if (r.employeeId === req.auth!.employeeId && !isHrOrAdmin && r.status !== ReviewStatus.PUBLISHED && r.status !== ReviewStatus.ACKNOWLEDGED) {
        return { ...r, managerFeedback: null, hrNotes: null, managerRating: null, finalRating: null };
      }
      if (r.employeeId === req.auth!.employeeId && !isHrOrAdmin) {
        return { ...r, hrNotes: null };
      }
      return r;
    });

    res.json({ reviews: sanitized });
  } catch (err) {
    next(err);
  }
});

performanceRouter.post('/reviews', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const orgId = req.auth!.orgId!;
    const input = z
      .object({
        cycleId: z.string().min(1),
        employeeId: z.string().min(1),
      })
      .parse(req.body);

    const review = await prisma.performanceReview.upsert({
      where: {
        organizationId_cycleId_employeeId: {
          organizationId: orgId,
          cycleId: input.cycleId,
          employeeId: input.employeeId,
        },
      },
      create: {
        organizationId: orgId,
        cycleId: input.cycleId,
        employeeId: input.employeeId,
        status: ReviewStatus.SELF_ASSESSMENT,
      },
      update: {},
    });
    res.status(201).json({ review });
  } catch (err) {
    next(err);
  }
});

performanceRouter.patch('/reviews/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const orgId = req.auth!.orgId!;
    const review = await prisma.performanceReview.findFirst({
      where: { id: String(req.params.id), organizationId: orgId },
      include: { employee: true },
    });
    if (!review) throw new NotFoundError('Performance review not found');
    if (review.status === ReviewStatus.ACKNOWLEDGED) {
      throw new BadRequestError('Acknowledged reviews are finalized and cannot be modified.');
    }

    const input = z
      .object({
        action: z.enum(['SUBMIT_SELF', 'SUBMIT_MANAGER', 'SUBMIT_HR', 'PUBLISH', 'ACKNOWLEDGE']),
        selfAssessment: z.string().max(4000).optional(),
        selfRating: z.number().int().min(1).max(5).optional(),
        managerFeedback: z.string().max(4000).optional(),
        managerRating: z.number().int().min(1).max(5).optional(),
        hrNotes: z.string().max(4000).optional(),
        finalRating: z.number().int().min(1).max(5).optional(),
      })
      .parse(req.body);

    const data: Record<string, unknown> = {};
    if (input.action === 'SUBMIT_SELF') {
      if (review.employeeId !== req.auth!.employeeId) throw new ForbiddenError('Only the employee can submit self-assessment.');
      data.selfAssessment = input.selfAssessment;
      data.selfRating = input.selfRating;
      data.status = ReviewStatus.MANAGER_REVIEW;
    } else if (input.action === 'SUBMIT_MANAGER') {
      if (req.auth!.role !== Role.MANAGER && req.auth!.role !== Role.COMPANY_ADMIN) {
        throw new ForbiddenError('Only a manager can submit manager review.');
      }
      if (review.employee.reportingManagerId !== req.auth!.employeeId && req.auth!.role !== Role.COMPANY_ADMIN) {
        throw new ForbiddenError('You can only review your own reporting team.');
      }
      data.managerFeedback = input.managerFeedback;
      data.managerRating = input.managerRating;
      data.status = ReviewStatus.HR_REVIEW;
    } else if (input.action === 'SUBMIT_HR' || input.action === 'PUBLISH') {
      if (req.auth!.role !== Role.HR_OFFICER && req.auth!.role !== Role.COMPANY_ADMIN) {
        throw new ForbiddenError('Only HR or Company Admin can finalize or publish reviews.');
      }
      if (input.hrNotes !== undefined) data.hrNotes = input.hrNotes;
      if (input.finalRating !== undefined) data.finalRating = input.finalRating;
      data.status = input.action === 'PUBLISH' ? ReviewStatus.PUBLISHED : ReviewStatus.HR_REVIEW;
      if (input.action === 'PUBLISH') data.publishedAt = new Date();
    } else if (input.action === 'ACKNOWLEDGE') {
      if (review.employeeId !== req.auth!.employeeId) throw new ForbiddenError('Only the employee can acknowledge.');
      if (review.status !== ReviewStatus.PUBLISHED) throw new BadRequestError('Review must be published first.');
      data.status = ReviewStatus.ACKNOWLEDGED;
      data.acknowledgedAt = new Date();
    }

    const updated = await prisma.performanceReview.update({
      where: { id: review.id },
      data,
    });
    res.json({ review: updated });
  } catch (err) {
    next(err);
  }
});
