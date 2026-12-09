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
      include: {
        _count: { select: { goals: true, reviews: true } },
      },
      orderBy: { startDate: 'desc' },
    });
    res.json({ cycles });
  } catch (err) {
    next(err);
  }
});

const cycleSchema = z.object({
  name: z.string().min(2).max(120),
  description: z.string().max(500).optional().nullable(),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  applicableDepartmentIds: z.array(z.string()).default([]),
  goalDeadline: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
  selfAssessmentDeadline: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
  managerReviewDeadline: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
  hrReviewRequired: z.boolean().default(true),
  ratingScaleMax: z.number().int().min(3).max(10).default(5),
  status: z.enum(['DRAFT', 'ACTIVE', 'IN_REVIEW', 'COMPLETED']).default('ACTIVE'),
});

performanceRouter.post(
  '/cycles',
  requirePermission(PERMISSIONS.PERFORMANCE_CYCLE_MANAGE),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const input = cycleSchema.parse(req.body);
      if (input.endDate < input.startDate) {
        throw new BadRequestError('Cycle end date must be on or after start date.');
      }
      const cycle = await prisma.performanceCycle.create({
        data: {
          organizationId: req.auth!.orgId!,
          name: input.name.trim(),
          description: input.description ?? null,
          startDate: new Date(`${input.startDate}T00:00:00.000Z`),
          endDate: new Date(`${input.endDate}T00:00:00.000Z`),
          applicableDepartmentIds: input.applicableDepartmentIds,
          goalDeadline: input.goalDeadline ? new Date(`${input.goalDeadline}T00:00:00.000Z`) : null,
          selfAssessmentDeadline: input.selfAssessmentDeadline
            ? new Date(`${input.selfAssessmentDeadline}T00:00:00.000Z`)
            : null,
          managerReviewDeadline: input.managerReviewDeadline
            ? new Date(`${input.managerReviewDeadline}T00:00:00.000Z`)
            : null,
          hrReviewRequired: input.hrReviewRequired,
          ratingScaleMax: input.ratingScaleMax,
          status: input.status,
          isActive: input.status !== 'COMPLETED',
        },
      });
      res.status(201).json({ cycle });
    } catch (err) {
      next(err);
    }
  }
);

performanceRouter.patch(
  '/cycles/:id',
  requirePermission(PERMISSIONS.PERFORMANCE_CYCLE_MANAGE),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const existing = await prisma.performanceCycle.findFirst({
        where: { id: String(req.params.id), organizationId: req.auth!.orgId! },
      });
      if (!existing) throw new NotFoundError('Performance cycle not found');
      const input = cycleSchema.partial().parse(req.body);

      const cycle = await prisma.performanceCycle.update({
        where: { id: existing.id },
        data: {
          ...(input.name ? { name: input.name.trim() } : {}),
          ...(input.description !== undefined ? { description: input.description } : {}),
          ...(input.startDate ? { startDate: new Date(`${input.startDate}T00:00:00.000Z`) } : {}),
          ...(input.endDate ? { endDate: new Date(`${input.endDate}T00:00:00.000Z`) } : {}),
          ...(input.applicableDepartmentIds !== undefined
            ? { applicableDepartmentIds: input.applicableDepartmentIds }
            : {}),
          ...(input.goalDeadline !== undefined
            ? { goalDeadline: input.goalDeadline ? new Date(`${input.goalDeadline}T00:00:00.000Z`) : null }
            : {}),
          ...(input.selfAssessmentDeadline !== undefined
            ? {
                selfAssessmentDeadline: input.selfAssessmentDeadline
                  ? new Date(`${input.selfAssessmentDeadline}T00:00:00.000Z`)
                  : null,
              }
            : {}),
          ...(input.managerReviewDeadline !== undefined
            ? {
                managerReviewDeadline: input.managerReviewDeadline
                  ? new Date(`${input.managerReviewDeadline}T00:00:00.000Z`)
                  : null,
              }
            : {}),
          ...(input.hrReviewRequired !== undefined ? { hrReviewRequired: input.hrReviewRequired } : {}),
          ...(input.ratingScaleMax !== undefined ? { ratingScaleMax: input.ratingScaleMax } : {}),
          ...(input.status ? { status: input.status, isActive: input.status !== 'COMPLETED' } : {}),
        },
      });
      res.json({ cycle });
    } catch (err) {
      next(err);
    }
  }
);

performanceRouter.delete(
  '/cycles/:id',
  requirePermission(PERMISSIONS.PERFORMANCE_CYCLE_MANAGE),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const cycle = await prisma.performanceCycle.findFirst({
        where: { id: String(req.params.id), organizationId: req.auth!.orgId! },
        include: { _count: { select: { goals: true, reviews: true } } },
      });
      if (!cycle) throw new NotFoundError('Performance cycle not found');
      if (cycle._count.goals > 0 || cycle._count.reviews > 0) {
        throw new BadRequestError('Cannot delete performance cycle that already has goals or reviews.');
      }
      await prisma.performanceCycle.delete({ where: { id: cycle.id } });
      res.json({ message: 'Performance cycle deleted.' });
    } catch (err) {
      next(err);
    }
  }
);

performanceRouter.post(
  '/cycles/:id/initiate-reviews',
  requirePermission(PERMISSIONS.PERFORMANCE_CYCLE_MANAGE),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const orgId = req.auth!.orgId!;
      const cycle = await prisma.performanceCycle.findFirst({
        where: { id: String(req.params.id), organizationId: orgId },
      });
      if (!cycle) throw new NotFoundError('Performance cycle not found');

      const body = z
        .object({
          employeeIds: z.array(z.string()).optional(),
          assignedGoalsOnly: z.boolean().optional(),
        })
        .parse(req.body ?? {});

      const employees = await prisma.employee.findMany({
        where: {
          organizationId: orgId,
          status: 'ACTIVE',
          ...(body.employeeIds?.length ? { id: { in: body.employeeIds } } : {}),
          ...(cycle.applicableDepartmentIds.length > 0
            ? { departmentId: { in: cycle.applicableDepartmentIds } }
            : {}),
          ...(body.assignedGoalsOnly ? { performanceGoals: { some: { cycleId: cycle.id } } } : {}),
        },
        select: { id: true },
      });

      const existingReviews = await prisma.performanceReview.findMany({
        where: { organizationId: orgId, cycleId: cycle.id },
        select: { employeeId: true },
      });
      const existingSet = new Set(existingReviews.map((r) => r.employeeId));

      let initiatedCount = 0;
      for (const emp of employees) {
        if (existingSet.has(emp.id)) continue;
        await prisma.performanceReview.create({
          data: {
            organizationId: orgId,
            cycleId: cycle.id,
            employeeId: emp.id,
            status: ReviewStatus.SELF_ASSESSMENT,
            reviewPeriod: cycle.name,
          },
        });
        initiatedCount++;
      }

      await prisma.performanceCycle.update({
        where: { id: cycle.id },
        data: { status: 'IN_REVIEW', isActive: true },
      });
      res.json({ initiatedCount, existingCount: existingSet.size });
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
      where.employee = { reportingManagerId: req.auth!.employeeId ?? '__none__' };
    } else if (!isHrOrAdmin) {
      where.employeeId = req.auth!.employeeId ?? '__none__';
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
          measurementType: z.enum(['COUNT', 'PERCENTAGE', 'MILESTONE']).default('PERCENTAGE'),
          targetValue: z.number().positive().default(100),
          unit: z.string().max(40).optional().nullable(),
          startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
          targetDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
          priority: z.enum(['LOW', 'MEDIUM', 'HIGH']).default('MEDIUM'),
          weightagePct: z.number().min(0).max(100).default(0),
          status: z.enum(['DRAFT', 'IN_PROGRESS', 'COMPLETED']).default('IN_PROGRESS'),
        })
        .parse(req.body);

      if (req.auth!.role === Role.MANAGER && input.employeeId === req.auth!.employeeId) {
        throw new ForbiddenError('Managers cannot assign performance goals to themselves.');
      }
      await assertCanManageEmployee(req.auth!, input.employeeId);
      const goal = await prisma.performanceGoal.create({
        data: {
          organizationId: orgId,
          cycleId: input.cycleId,
          employeeId: input.employeeId,
          title: input.title.trim(),
          description: input.description.trim(),
          measurementType: input.measurementType,
          targetValue: input.targetValue,
          unit: input.unit ?? null,
          startDate: input.startDate ? new Date(`${input.startDate}T00:00:00.000Z`) : null,
          targetDate: new Date(`${input.targetDate}T00:00:00.000Z`),
          priority: input.priority,
          weightagePct: input.weightagePct,
          status: input.status,
          createdBy: req.auth!.userId,
        },
      });
      res.status(201).json({ goal });
    } catch (err) {
      next(err);
    }
  }
);

performanceRouter.patch(
  '/goals/:id',
  requirePermission(PERMISSIONS.PERFORMANCE_GOAL_MANAGE),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const goal = await prisma.performanceGoal.findFirst({
        where: { id: String(req.params.id), organizationId: req.auth!.orgId! },
      });
      if (!goal) throw new NotFoundError('Goal not found');
      await assertCanManageEmployee(req.auth!, goal.employeeId);

      const input = z
        .object({
          title: z.string().min(2).max(150).optional(),
          description: z.string().min(3).max(1000).optional(),
          measurementType: z.enum(['COUNT', 'PERCENTAGE', 'MILESTONE']).optional(),
          targetValue: z.number().positive().optional(),
          unit: z.string().max(40).optional().nullable(),
          startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
          targetDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
          priority: z.enum(['LOW', 'MEDIUM', 'HIGH']).optional(),
          weightagePct: z.number().min(0).max(100).optional(),
          status: z.enum(['DRAFT', 'IN_PROGRESS', 'COMPLETED']).optional(),
          managerFeedback: z.string().max(1000).optional().nullable(),
        })
        .parse(req.body);

      const updated = await prisma.performanceGoal.update({
        where: { id: goal.id },
        data: {
          ...(input.title ? { title: input.title.trim() } : {}),
          ...(input.description ? { description: input.description.trim() } : {}),
          ...(input.measurementType ? { measurementType: input.measurementType } : {}),
          ...(input.targetValue !== undefined ? { targetValue: input.targetValue } : {}),
          ...(input.unit !== undefined ? { unit: input.unit } : {}),
          ...(input.startDate !== undefined
            ? { startDate: input.startDate ? new Date(`${input.startDate}T00:00:00.000Z`) : null }
            : {}),
          ...(input.targetDate ? { targetDate: new Date(`${input.targetDate}T00:00:00.000Z`) } : {}),
          ...(input.priority ? { priority: input.priority } : {}),
          ...(input.weightagePct !== undefined ? { weightagePct: input.weightagePct } : {}),
          ...(input.status ? { status: input.status } : {}),
          ...(input.managerFeedback !== undefined ? { managerFeedback: input.managerFeedback } : {}),
        },
      });
      res.json({ goal: updated });
    } catch (err) {
      next(err);
    }
  }
);

performanceRouter.delete(
  '/goals/:id',
  requirePermission(PERMISSIONS.PERFORMANCE_GOAL_MANAGE),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const goal = await prisma.performanceGoal.findFirst({
        where: { id: String(req.params.id), organizationId: req.auth!.orgId! },
      });
      if (!goal) throw new NotFoundError('Goal not found');
      await assertCanManageEmployee(req.auth!, goal.employeeId);
      if (goal.progressPct > 0 && goal.status === 'COMPLETED') {
        throw new BadRequestError('Completed goals cannot be deleted.');
      }
      await prisma.performanceGoal.delete({ where: { id: goal.id } });
      res.json({ message: 'Performance goal deleted.' });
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

    const input = z
      .object({
        progressPct: z.number().int().min(0).max(100).optional(),
        currentProgress: z.number().min(0).optional(),
      })
      .parse(req.body);

    const targetNum = Number(goal.targetValue || 100);
    const nextCurrent =
      input.currentProgress !== undefined
        ? input.currentProgress
        : Math.round(((input.progressPct ?? goal.progressPct) / 100) * targetNum);
    const nextPct =
      input.progressPct !== undefined
        ? input.progressPct
        : Math.min(100, Math.round((nextCurrent / Math.max(1, targetNum)) * 100));

    const updated = await prisma.performanceGoal.update({
      where: { id: goal.id },
      data: {
        currentProgress: nextCurrent,
        progressPct: nextPct,
        status: nextPct >= 100 ? 'COMPLETED' : 'IN_PROGRESS',
      },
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
      where.employee = { reportingManagerId: req.auth!.employeeId ?? '__none__' };
    } else if (!isHrOrAdmin) {
      where.employeeId = req.auth!.employeeId ?? '__none__';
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
        action: z.enum(['SAVE_DRAFT', 'SUBMIT_SELF', 'SUBMIT_MANAGER', 'SUBMIT_HR', 'PUBLISH', 'ACKNOWLEDGE']),
        reviewPeriod: z.string().max(120).optional(),
        selfAssessment: z.string().max(4000).optional(),
        goalCompletionSummary: z.string().max(2000).optional(),
        challenges: z.string().max(2000).optional(),
        selfRating: z.number().int().min(1).max(10).optional(),
        managerFeedback: z.string().max(4000).optional(),
        strengths: z.string().max(2000).optional(),
        areasForImprovement: z.string().max(2000).optional(),
        developmentPlan: z.string().max(2000).optional(),
        managerRating: z.number().int().min(1).max(10).optional(),
        hrNotes: z.string().max(4000).optional(),
        finalRating: z.number().int().min(1).max(10).optional(),
      })
      .parse(req.body);

    const data: Record<string, unknown> = {};
    if (input.reviewPeriod !== undefined) data.reviewPeriod = input.reviewPeriod;
    if (input.action === 'SAVE_DRAFT') {
      if (review.employeeId === req.auth!.employeeId) {
        if (input.selfAssessment !== undefined) data.selfAssessment = input.selfAssessment;
        if (input.goalCompletionSummary !== undefined) data.goalCompletionSummary = input.goalCompletionSummary;
        if (input.challenges !== undefined) data.challenges = input.challenges;
        if (input.selfRating !== undefined) data.selfRating = input.selfRating;
      } else {
        await assertCanManageEmployee(req.auth!, review.employeeId);
        if (input.managerFeedback !== undefined) data.managerFeedback = input.managerFeedback;
        if (input.strengths !== undefined) data.strengths = input.strengths;
        if (input.areasForImprovement !== undefined) data.areasForImprovement = input.areasForImprovement;
        if (input.developmentPlan !== undefined) data.developmentPlan = input.developmentPlan;
        if (input.managerRating !== undefined) data.managerRating = input.managerRating;
      }
    } else if (input.action === 'SUBMIT_SELF') {
      if (review.employeeId !== req.auth!.employeeId) throw new ForbiddenError('Only the employee can submit self-assessment.');
      data.selfAssessment = input.selfAssessment;
      data.goalCompletionSummary = input.goalCompletionSummary ?? review.goalCompletionSummary;
      data.challenges = input.challenges ?? review.challenges;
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
      data.strengths = input.strengths ?? review.strengths;
      data.areasForImprovement = input.areasForImprovement ?? review.areasForImprovement;
      data.developmentPlan = input.developmentPlan ?? review.developmentPlan;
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
