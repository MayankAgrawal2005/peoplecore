import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { EmploymentType, OnboardingTaskStatus, Role } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { requireAuth, requirePermission, requireTenant } from '../../middleware/auth';
import { PERMISSIONS } from '../../security/permissions';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../../utils/errors';
import { recordAudit } from '../../services/audit.service';

export const onboardingRouter = Router();

onboardingRouter.use(requireAuth, requireTenant);

function normalizeTaskTitle(title: string): string {
  return title.trim().replace(/\s+/g, ' ').toLowerCase();
}

onboardingRouter.get(
  '/templates',
  requirePermission(PERMISSIONS.ONBOARDING_MANAGE),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const templates = await prisma.onboardingTemplate.findMany({
        where: { organizationId: req.auth!.orgId! },
        orderBy: { createdAt: 'desc' },
      });
      res.json({ templates });
    } catch (err) {
      next(err);
    }
  }
);

const templateTaskSchema = z.object({
  title: z.string().min(2).max(150),
  description: z.string().max(400).optional(),
  responsibility: z.enum(['EMPLOYEE', 'HR']).default('EMPLOYEE'),
  dueOffsetDays: z.number().int().min(0).max(365).default(7),
  isMandatory: z.boolean().default(true),
  requiresDoc: z.boolean().default(false),
  requiresVerification: z.boolean().default(true),
});

onboardingRouter.post(
  '/templates',
  requirePermission(PERMISSIONS.ONBOARDING_MANAGE),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const input = z
        .object({
          name: z.string().min(2).max(120),
          description: z.string().max(400).optional(),
          applicableDepartmentId: z.string().optional().nullable(),
          applicableEmploymentType: z.nativeEnum(EmploymentType).optional().nullable(),
          isActive: z.boolean().default(true),
          tasks: z.array(templateTaskSchema).min(1),
        })
        .parse(req.body);

      const template = await prisma.onboardingTemplate.create({
        data: {
          organizationId: req.auth!.orgId!,
          name: input.name.trim(),
          description: input.description ?? null,
          applicableDepartmentId: input.applicableDepartmentId || null,
          applicableEmploymentType: input.applicableEmploymentType ?? null,
          isActive: input.isActive,
          tasksJson: input.tasks,
        },
      });
      res.status(201).json({ template });
    } catch (err) {
      next(err);
    }
  }
);

onboardingRouter.patch(
  '/templates/:id',
  requirePermission(PERMISSIONS.ONBOARDING_MANAGE),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const orgId = req.auth!.orgId!;
      const existing = await prisma.onboardingTemplate.findFirst({
        where: { id: String(req.params.id), organizationId: orgId },
      });
      if (!existing) throw new NotFoundError('Onboarding template not found');

      const input = z
        .object({
          name: z.string().min(2).max(120).optional(),
          description: z.string().max(400).optional().nullable(),
          applicableDepartmentId: z.string().optional().nullable(),
          applicableEmploymentType: z.nativeEnum(EmploymentType).optional().nullable(),
          isActive: z.boolean().optional(),
          tasks: z.array(templateTaskSchema).min(1).optional(),
        })
        .parse(req.body);

      const template = await prisma.onboardingTemplate.update({
        where: { id: existing.id },
        data: {
          ...(input.name ? { name: input.name.trim() } : {}),
          ...(input.description !== undefined ? { description: input.description } : {}),
          ...(input.applicableDepartmentId !== undefined
            ? { applicableDepartmentId: input.applicableDepartmentId || null }
            : {}),
          ...(input.applicableEmploymentType !== undefined
            ? { applicableEmploymentType: input.applicableEmploymentType }
            : {}),
          ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
          ...(input.tasks ? { tasksJson: input.tasks } : {}),
        },
      });
      res.json({ template });
    } catch (err) {
      next(err);
    }
  }
);

onboardingRouter.delete(
  '/templates/:id',
  requirePermission(PERMISSIONS.ONBOARDING_MANAGE),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const orgId = req.auth!.orgId!;
      const existing = await prisma.onboardingTemplate.findFirst({
        where: { id: String(req.params.id), organizationId: orgId },
      });
      if (!existing) throw new NotFoundError('Onboarding template not found');
      await prisma.onboardingTemplate.delete({ where: { id: existing.id } });
      res.json({ message: 'Onboarding template deleted.' });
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
          employeeId: z.string().optional(),
          employeeIds: z.array(z.string().min(1)).optional(),
          templateId: z.string().optional(),
          dueDate: z.string().optional(),
          tasks: z
            .array(
              z.object({
                title: z.string().min(2),
                description: z.string().optional(),
                responsibility: z.enum(['EMPLOYEE', 'HR']).default('EMPLOYEE'),
                dueOffsetDays: z.number().int().min(0).max(365).optional(),
                isMandatory: z.boolean().default(true),
                requiresDoc: z.boolean().default(false),
                requiresVerification: z.boolean().default(true),
              })
            )
            .optional(),
        })
        .parse(req.body);

      const targetIds = input.employeeIds?.length
        ? input.employeeIds
        : input.employeeId
        ? [input.employeeId]
        : [];
      if (targetIds.length === 0) {
        throw new BadRequestError('Select at least one employee.');
      }

      const employees = await prisma.employee.findMany({
        where: { id: { in: targetIds }, organizationId: orgId },
      });
      if (employees.length === 0) throw new NotFoundError('Employee not found');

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

      const existingTasks = await prisma.onboardingTask.findMany({
        where: { organizationId: orgId, employeeId: { in: employees.map((e) => e.id) } },
        select: { employeeId: true, title: true, normalizedTitle: true },
      });

      const existingByEmp = new Map<string, Set<string>>();
      for (const et of existingTasks) {
        const set = existingByEmp.get(et.employeeId) ?? new Set<string>();
        set.add(et.normalizedTitle || normalizeTaskTitle(et.title));
        existingByEmp.set(et.employeeId, set);
      }

      const rowsToInsert: Array<{
        organizationId: string;
        employeeId: string;
        title: string;
        normalizedTitle: string;
        description: string | null;
        responsibility: string;
        isMandatory: boolean;
        requiresDoc: boolean;
        requiresVerification: boolean;
        dueDate: Date | null;
      }> = [];
      let skippedDuplicates = 0;

      for (const emp of employees) {
        const empSet = existingByEmp.get(emp.id) ?? new Set<string>();
        for (const t of tasksToCreate) {
          const norm = normalizeTaskTitle(t.title);
          if (empSet.has(norm)) {
            if (!input.templateId && employees.length === 1 && tasksToCreate.length === 1) {
              throw new ConflictError(`${t.title.trim()} is already assigned to ${emp.fullName}.`);
            }
            skippedDuplicates++;
            continue;
          }
          empSet.add(norm);
          let due: Date | null = input.dueDate ? new Date(input.dueDate) : null;
          if (!due && t.dueOffsetDays !== undefined) {
            due = new Date(emp.joiningDate.getTime() + t.dueOffsetDays * 86400000);
          }
          rowsToInsert.push({
            organizationId: orgId,
            employeeId: emp.id,
            title: t.title.trim(),
            normalizedTitle: norm,
            description: t.description ?? null,
            responsibility: t.responsibility ?? 'EMPLOYEE',
            isMandatory: t.isMandatory ?? true,
            requiresDoc: t.requiresDoc ?? false,
            requiresVerification: t.requiresVerification ?? true,
            dueDate: due,
          });
        }
      }

      if (rowsToInsert.length > 0) {
        await prisma.onboardingTask.createMany({ data: rowsToInsert });
        await recordAudit({
          organizationId: orgId,
          actorUserId: req.auth!.userId,
          actorRole: req.auth!.role,
          action: 'ONBOARDING_TASKS_ASSIGNED',
          resourceType: 'OnboardingTask',
          afterState: { assignedCount: rowsToInsert.length, skippedDuplicates },
        });
      }

      res.status(201).json({ assignedCount: rowsToInsert.length, skippedDuplicates });
    } catch (err) {
      next(err);
    }
  }
);

onboardingRouter.patch(
  '/tasks/:id/edit',
  requirePermission(PERMISSIONS.ONBOARDING_MANAGE),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const orgId = req.auth!.orgId!;
      const task = await prisma.onboardingTask.findFirst({
        where: { id: String(req.params.id), organizationId: orgId },
      });
      if (!task) throw new NotFoundError('Onboarding task not found');
      if (task.status !== 'PENDING' && task.status !== 'REJECTED') {
        throw new BadRequestError('Only pending or rejected onboarding tasks can be edited.');
      }

      const input = z
        .object({
          employeeId: z.string().min(1).optional(),
          title: z.string().min(2).max(150).optional(),
          description: z.string().max(400).optional().nullable(),
          responsibility: z.enum(['EMPLOYEE', 'HR']).optional(),
          dueDate: z.string().optional().nullable(),
          isMandatory: z.boolean().optional(),
          requiresDoc: z.boolean().optional(),
          requiresVerification: z.boolean().optional(),
        })
        .parse(req.body);

      const nextEmpId = input.employeeId ?? task.employeeId;
      const nextTitle = input.title ? input.title.trim() : task.title;
      const nextNorm = normalizeTaskTitle(nextTitle);

      if (nextEmpId !== task.employeeId || nextNorm !== (task.normalizedTitle || normalizeTaskTitle(task.title))) {
        const emp = await prisma.employee.findFirst({ where: { id: nextEmpId, organizationId: orgId } });
        if (!emp) throw new NotFoundError('Target employee not found');
        const duplicate = await prisma.onboardingTask.findFirst({
          where: {
            organizationId: orgId,
            employeeId: nextEmpId,
            id: { not: task.id },
            OR: [{ normalizedTitle: nextNorm }, { title: { equals: nextTitle, mode: 'insensitive' } }],
          },
        });
        if (duplicate) {
          throw new ConflictError(`${nextTitle} is already assigned to ${emp.fullName}.`);
        }
      }

      const updated = await prisma.onboardingTask.update({
        where: { id: task.id },
        data: {
          employeeId: nextEmpId,
          title: nextTitle,
          normalizedTitle: nextNorm,
          ...(input.description !== undefined ? { description: input.description } : {}),
          ...(input.responsibility ? { responsibility: input.responsibility } : {}),
          ...(input.dueDate !== undefined ? { dueDate: input.dueDate ? new Date(input.dueDate) : null } : {}),
          ...(input.isMandatory !== undefined ? { isMandatory: input.isMandatory } : {}),
          ...(input.requiresDoc !== undefined ? { requiresDoc: input.requiresDoc } : {}),
          ...(input.requiresVerification !== undefined ? { requiresVerification: input.requiresVerification } : {}),
        },
      });
      res.json({ task: updated });
    } catch (err) {
      next(err);
    }
  }
);

onboardingRouter.delete(
  '/tasks/:id',
  requirePermission(PERMISSIONS.ONBOARDING_MANAGE),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const orgId = req.auth!.orgId!;
      const task = await prisma.onboardingTask.findFirst({
        where: { id: String(req.params.id), organizationId: orgId },
      });
      if (!task) throw new NotFoundError('Onboarding task not found');
      if (task.status !== 'PENDING' && task.status !== 'REJECTED') {
        throw new BadRequestError('Only pending or rejected onboarding tasks can be deleted.');
      }
      await prisma.onboardingTask.delete({ where: { id: task.id } });
      await recordAudit({
        organizationId: orgId,
        actorUserId: req.auth!.userId,
        actorRole: req.auth!.role,
        action: 'ONBOARDING_TASK_DELETED',
        resourceType: 'OnboardingTask',
        resourceId: task.id,
        afterState: { title: task.title, employeeId: task.employeeId },
      });
      res.json({ message: 'Onboarding task deleted.' });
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

    if (!isHrOrAdmin && task.responsibility === 'HR') {
      throw new ForbiddenError('HR-owned onboarding tasks can only be completed by HR.');
    }

    if (!isHrOrAdmin && !['IN_PROGRESS', 'SUBMITTED'].includes(input.status)) {
      throw new ForbiddenError('Employees may only mark tasks IN_PROGRESS or SUBMITTED.');
    }

    if (input.status === OnboardingTaskStatus.REJECTED && !input.rejectionReason?.trim()) {
      throw new BadRequestError('A meaningful rejection reason is required.');
    }

    const effectiveStatus =
      !isHrOrAdmin && input.status === OnboardingTaskStatus.SUBMITTED && !task.requiresVerification
        ? OnboardingTaskStatus.COMPLETED
        : input.status;

    const updated = await prisma.$transaction(async (tx) => {
      const savedTask = await tx.onboardingTask.update({
        where: { id: task.id },
        data: {
          status: effectiveStatus,
          notes: input.notes ?? task.notes,
          rejectionReason: effectiveStatus === OnboardingTaskStatus.REJECTED ? input.rejectionReason : null,
          submittedAt: effectiveStatus === OnboardingTaskStatus.SUBMITTED ? new Date() : task.submittedAt,
          completedAt:
            effectiveStatus === OnboardingTaskStatus.COMPLETED || effectiveStatus === OnboardingTaskStatus.APPROVED
              ? new Date()
              : null,
          verifiedBy: isHrOrAdmin ? req.auth!.userId : task.verifiedBy,
        },
      });

      if (effectiveStatus === OnboardingTaskStatus.APPROVED || effectiveStatus === OnboardingTaskStatus.COMPLETED) {
        const emp = await tx.employee.findFirst({
          where: { id: task.employeeId, organizationId: orgId },
          include: { onboardingTasks: true },
        });
        if (emp && emp.status === 'ONBOARDING') {
          const mandatory = emp.onboardingTasks.filter((t) => t.isMandatory);
          const allDone = mandatory.length > 0 && mandatory.every((t) => t.status === 'APPROVED' || t.status === 'COMPLETED');
          if (allDone) {
            await tx.employee.update({ where: { id: emp.id }, data: { status: 'ACTIVE' } });
          }
        }
      }
      return savedTask;
    });

    res.json({ task: updated });
  } catch (err) {
    next(err);
  }
});

onboardingRouter.post(
  '/reconcile',
  requirePermission(PERMISSIONS.ONBOARDING_MANAGE),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const orgId = req.auth!.orgId!;
      const onboardingEmps = await prisma.employee.findMany({
        where: { organizationId: orgId, status: 'ONBOARDING' },
        include: { onboardingTasks: true },
      });

      const activatedEmployees: Array<{ id: string; employeeCode: string; fullName: string }> = [];
      for (const emp of onboardingEmps) {
        const mandatory = emp.onboardingTasks.filter((t) => t.isMandatory);
        const allDone =
          mandatory.length > 0 &&
          mandatory.every((t) => t.status === OnboardingTaskStatus.APPROVED || t.status === OnboardingTaskStatus.COMPLETED);
        if (allDone) {
          await prisma.employee.update({ where: { id: emp.id }, data: { status: 'ACTIVE' } });
          await recordAudit({
            organizationId: orgId,
            actorUserId: req.auth!.userId,
            actorRole: req.auth!.role,
            action: 'ONBOARDING_RECONCILED_ACTIVE',
            resourceType: 'Employee',
            resourceId: emp.id,
            afterState: { employeeCode: emp.employeeCode, status: 'ACTIVE' },
          });
          activatedEmployees.push({ id: emp.id, employeeCode: emp.employeeCode, fullName: emp.fullName });
        }
      }

      res.json({ reconciledCount: activatedEmployees.length, activatedEmployees });
    } catch (err) {
      next(err);
    }
  }
);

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
