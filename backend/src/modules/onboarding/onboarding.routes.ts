import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { OnboardingTaskStatus, Role } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { requireAuth, requirePermission, requireTenant } from '../../middleware/auth';
import { PERMISSIONS } from '../../security/permissions';
import { BadRequestError, ForbiddenError, NotFoundError } from '../../utils/errors';
import { recordAudit } from '../../services/audit.service';

export const onboardingRouter = Router();

onboardingRouter.use(requireAuth, requireTenant);

onboardingRouter.get(
  '/templates',
  requirePermission(PERMISSIONS.ONBOARDING_MANAGE),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const templates = await prisma.onboardingTemplate.findMany({
        where: { organizationId: req.auth!.orgId!, isActive: true },
        orderBy: { createdAt: 'desc' },
      });
      res.json({ templates });
    } catch (err) {
      next(err);
    }
  }
);

onboardingRouter.post(
  '/templates',
  requirePermission(PERMISSIONS.ONBOARDING_MANAGE),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const input = z
        .object({
          name: z.string().min(2).max(120),
          description: z.string().max(400).optional(),
          tasks: z
            .array(
              z.object({
                title: z.string().min(2).max(150),
                description: z.string().max(400).optional(),
                isMandatory: z.boolean().default(true),
                requiresDoc: z.boolean().default(false),
              })
            )
            .min(1),
        })
        .parse(req.body);

      const template = await prisma.onboardingTemplate.create({
        data: {
          organizationId: req.auth!.orgId!,
          name: input.name.trim(),
          description: input.description ?? null,
          tasksJson: input.tasks,
        },
      });
      res.status(201).json({ template });
    } catch (err) {
      next(err);
    }
  }
);

onboardingRouter.get('/tasks', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const orgId = req.auth!.orgId!;
    const employeeIdParam = typeof req.query.employeeId === 'string' ? req.query.employeeId : undefined;
    const isHrOrAdmin = req.auth!.role === Role.COMPANY_ADMIN || req.auth!.role === Role.HR_OFFICER;

    const targetEmployeeId = isHrOrAdmin ? employeeIdParam : req.auth!.employeeId ?? undefined;
    const tasks = await prisma.onboardingTask.findMany({
      where: {
        organizationId: orgId,
        ...(targetEmployeeId ? { employeeId: targetEmployeeId } : {}),
      },
      include: {
        employee: { select: { id: true, fullName: true, employeeCode: true, status: true } },
      },
      orderBy: { createdAt: 'asc' },
    });
    res.json({ tasks });
  } catch (err) {
    next(err);
  }
});

onboardingRouter.post(
  '/assign',
  requirePermission(PERMISSIONS.ONBOARDING_MANAGE),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const orgId = req.auth!.orgId!;
      const input = z
        .object({
          employeeId: z.string().min(1),
          templateId: z.string().optional(),
          dueDate: z.string().optional(),
          tasks: z
            .array(
              z.object({
                title: z.string().min(2),
                description: z.string().optional(),
                isMandatory: z.boolean().default(true),
                requiresDoc: z.boolean().default(false),
              })
            )
            .optional(),
        })
        .parse(req.body);

      const employee = await prisma.employee.findFirst({
        where: { id: input.employeeId, organizationId: orgId },
      });
      if (!employee) throw new NotFoundError('Employee not found');

      let tasksToCreate = input.tasks ?? [];
      if (input.templateId) {
        const tpl = await prisma.onboardingTemplate.findFirst({
          where: { id: input.templateId, organizationId: orgId },
        });
        if (!tpl) throw new NotFoundError('Onboarding template not found');
        tasksToCreate = tpl.tasksJson as typeof tasksToCreate;
      }

      if (tasksToCreate.length === 0) {
        throw new BadRequestError('Provide a templateId or at least one task.');
      }

      const due = input.dueDate ? new Date(input.dueDate) : null;
      const created = await prisma.onboardingTask.createMany({
        data: tasksToCreate.map((t) => ({
          organizationId: orgId,
          employeeId: employee.id,
          title: t.title,
          description: t.description ?? null,
          isMandatory: t.isMandatory ?? true,
          requiresDoc: t.requiresDoc ?? false,
          dueDate: due,
        })),
      });

      res.status(201).json({ assignedCount: created.count });
    } catch (err) {
      next(err);
    }
  }
);

onboardingRouter.patch('/tasks/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const orgId = req.auth!.orgId!;
    const task = await prisma.onboardingTask.findFirst({
      where: { id: String(req.params.id), organizationId: orgId },
    });
    if (!task) throw new NotFoundError('Onboarding task not found');

    const isHrOrAdmin = req.auth!.role === Role.COMPANY_ADMIN || req.auth!.role === Role.HR_OFFICER;
    if (!isHrOrAdmin && task.employeeId !== req.auth!.employeeId) {
      throw new ForbiddenError('You can only update your own onboarding tasks.');
    }

    const input = z
      .object({
        status: z.nativeEnum(OnboardingTaskStatus),
        notes: z.string().max(500).optional(),
        rejectionReason: z.string().max(500).optional(),
      })
      .parse(req.body);

    if (!isHrOrAdmin && !['IN_PROGRESS', 'SUBMITTED'].includes(input.status)) {
      throw new ForbiddenError('Employees may only mark tasks IN_PROGRESS or SUBMITTED.');
    }

    if (input.status === OnboardingTaskStatus.REJECTED && !input.rejectionReason?.trim()) {
      throw new BadRequestError('A meaningful rejection reason is required.');
    }

    const updated = await prisma.onboardingTask.update({
      where: { id: task.id },
      data: {
        status: input.status,
        notes: input.notes ?? task.notes,
        rejectionReason: input.status === OnboardingTaskStatus.REJECTED ? input.rejectionReason : null,
        completedAt:
          input.status === OnboardingTaskStatus.COMPLETED || input.status === OnboardingTaskStatus.APPROVED
            ? new Date()
            : null,
        verifiedBy: isHrOrAdmin ? req.auth!.userId : task.verifiedBy,
      },
    });

    res.json({ task: updated });
  } catch (err) {
    next(err);
  }
});

onboardingRouter.post(
  '/employees/:employeeId/complete',
  requirePermission(PERMISSIONS.ONBOARDING_MANAGE),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const orgId = req.auth!.orgId!;
      const { overrideReason } = z
        .object({ overrideReason: z.string().min(5).max(500).optional() })
        .parse(req.body ?? {});

      const employee = await prisma.employee.findFirst({
        where: { id: String(req.params.employeeId), organizationId: orgId },
        include: { onboardingTasks: true },
      });
      if (!employee) throw new NotFoundError('Employee not found');

      const incompleteMandatory = employee.onboardingTasks.filter(
        (t) => t.isMandatory && !['APPROVED', 'COMPLETED'].includes(t.status)
      );

      if (incompleteMandatory.length > 0 && !overrideReason) {
        throw new BadRequestError(
          `Cannot complete onboarding: ${incompleteMandatory.length} mandatory task(s) remain incomplete.`
        );
      }

      const updated = await prisma.employee.update({
        where: { id: employee.id },
        data: { status: 'ACTIVE' },
      });

      await recordAudit({
        organizationId: orgId,
        actorUserId: req.auth!.userId,
        actorRole: req.auth!.role,
        action: incompleteMandatory.length > 0 ? 'ONBOARDING_COMPLETED_OVERRIDE' : 'ONBOARDING_COMPLETED',
        resourceType: 'Employee',
        resourceId: employee.id,
        requestId: req.requestId,
        ipAddress: req.ip,
        afterState: { overrideReason, incompleteMandatoryCount: incompleteMandatory.length },
      });

      res.json({ employee: updated });
    } catch (err) {
      next(err);
    }
  }
);
