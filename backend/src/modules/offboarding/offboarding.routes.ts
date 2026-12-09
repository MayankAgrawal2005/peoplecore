import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { OffboardingStatus, Role } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { requireAuth, requirePermission, requireTenant } from '../../middleware/auth';
import { PERMISSIONS } from '../../security/permissions';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../../utils/errors';
import { recordAudit } from '../../services/audit.service';

export const offboardingRouter = Router();

offboardingRouter.use(requireAuth, requireTenant);

offboardingRouter.get('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const orgId = req.auth!.orgId!;
    const isHrOrAdmin =
      req.auth!.role === Role.COMPANY_ADMIN ||
      req.auth!.role === Role.HR_OFFICER ||
      req.auth!.role === Role.PAYROLL_SPECIALIST;

    const requests = await prisma.offboardingRequest.findMany({
      where: {
        organizationId: orgId,
        ...(isHrOrAdmin ? {} : { employeeId: req.auth!.employeeId ?? '__none__' }),
      },
      include: {
        employee: { select: { id: true, fullName: true, employeeCode: true, status: true } },
        tasks: true,
      },
      orderBy: { createdAt: 'desc' },
    });
    res.json({ requests });
  } catch (err) {
    next(err);
  }
});

offboardingRouter.post('/resign', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const orgId = req.auth!.orgId!;
    const employeeId = req.auth!.employeeId;
    if (!employeeId) throw new ForbiddenError('Employee profile required.');

    const input = z
      .object({
        lastWorkingDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        reason: z.string().min(5).max(1000),
      })
      .parse(req.body);

    const existing = await prisma.offboardingRequest.findUnique({ where: { employeeId } });
    if (existing) throw new ConflictError('An offboarding request already exists for this employee.');

    const created = await prisma.$transaction(async (tx) => {
      await tx.employee.update({
        where: { id: employeeId },
        data: { status: 'ON_NOTICE', lastWorkingDate: new Date(`${input.lastWorkingDate}T00:00:00.000Z`) },
      });

      return tx.offboardingRequest.create({
        data: {
          organizationId: orgId,
          employeeId,
          resignationDate: new Date(),
          lastWorkingDate: new Date(`${input.lastWorkingDate}T00:00:00.000Z`),
          reason: input.reason.trim(),
          status: OffboardingStatus.REQUESTED,
          tasks: {
            create: [
              { departmentName: 'IT', title: 'Return laptop & revoke SSO/VPN access', isMandatory: true },
              { departmentName: 'HR', title: 'Complete exit interview', isMandatory: true },
              { departmentName: 'Finance', title: 'Clear pending advances & prepare final settlement', isMandatory: true },
            ],
          },
        },
        include: { tasks: true },
      });
    });

    res.status(201).json({ request: created });
  } catch (err) {
    next(err);
  }
});

offboardingRouter.delete('/resign', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const orgId = req.auth!.orgId!;
    const employeeId = req.auth!.employeeId;
    if (!employeeId) throw new ForbiddenError('Employee profile required.');

    const existing = await prisma.offboardingRequest.findFirst({
      where: { employeeId, organizationId: orgId },
    });
    if (!existing) throw new NotFoundError('No resignation request found.');
    if (existing.status !== OffboardingStatus.REQUESTED) {
      throw new BadRequestError('Only unprocessed resignation requests can be withdrawn.');
    }

    await prisma.$transaction(async (tx) => {
      await tx.offboardingRequest.delete({ where: { id: existing.id } });
      await tx.employee.update({
        where: { id: employeeId },
        data: { status: 'ACTIVE', lastWorkingDate: null },
      });
    });

    res.json({ message: 'Resignation request withdrawn.' });
  } catch (err) {
    next(err);
  }
});

offboardingRouter.post(
  '/initiate',
  requirePermission(PERMISSIONS.OFFBOARDING_MANAGE),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const orgId = req.auth!.orgId!;
      const input = z
        .object({
          employeeId: z.string().min(1),
          separationType: z.string().min(2).max(60).default('HR_INITIATED'),
          resignationDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
          lastWorkingDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
          noticePeriodDays: z.number().int().min(0).max(180).default(30),
          reason: z.string().min(5).max(1000),
          hrRemarks: z.string().max(1000).optional(),
        })
        .parse(req.body);

      const emp = await prisma.employee.findFirst({
        where: { id: input.employeeId, organizationId: orgId },
        include: { membership: { select: { role: true } } },
      });
      if (!emp) throw new NotFoundError('Employee not found.');
      if (
        req.auth!.role === Role.HR_OFFICER &&
        (emp.membership?.role === Role.COMPANY_ADMIN || emp.membership?.role === Role.SUPER_ADMIN)
      ) {
        throw new ForbiddenError('HR Officers cannot initiate offboarding for Company Administrators.');
      }

      const existing = await prisma.offboardingRequest.findUnique({ where: { employeeId: emp.id } });
      if (existing) throw new ConflictError('An offboarding request already exists for this employee.');

      const created = await prisma.$transaction(async (tx) => {
        await tx.employee.update({
          where: { id: emp.id },
          data: { status: 'ON_NOTICE', lastWorkingDate: new Date(`${input.lastWorkingDate}T00:00:00.000Z`) },
        });
        return tx.offboardingRequest.create({
          data: {
            organizationId: orgId,
            employeeId: emp.id,
            separationType: input.separationType,
            resignationDate: input.resignationDate ? new Date(`${input.resignationDate}T00:00:00.000Z`) : new Date(),
            proposedLastWorkingDate: new Date(`${input.lastWorkingDate}T00:00:00.000Z`),
            lastWorkingDate: new Date(`${input.lastWorkingDate}T00:00:00.000Z`),
            noticePeriodDays: input.noticePeriodDays,
            reason: input.reason.trim(),
            hrRemarks: input.hrRemarks ?? null,
            status: OffboardingStatus.IN_CLEARANCE,
            tasks: {
              create: [
                { departmentName: 'IT', title: 'Return laptop & revoke SSO/VPN access', responsibleRole: 'IT', isMandatory: true },
                { departmentName: 'Manager', title: 'Complete Knowledge Transfer & Manager Clearance', responsibleRole: 'MANAGER', isMandatory: true },
                { departmentName: 'HR', title: 'Complete HR Documentation & Exit Interview', responsibleRole: 'HR_OFFICER', isMandatory: true },
                { departmentName: 'Payroll', title: 'Prepare Final Settlement', responsibleRole: 'PAYROLL_SPECIALIST', isMandatory: true },
              ],
            },
          },
          include: { employee: { select: { id: true, fullName: true, employeeCode: true, status: true } }, tasks: true },
        });
      });

      await recordAudit({
        organizationId: orgId,
        actorUserId: req.auth!.userId,
        actorRole: req.auth!.role,
        action: 'OFFBOARDING_INITIATED',
        resourceType: 'OffboardingRequest',
        resourceId: created.id,
      });

      res.status(201).json({ request: created });
    } catch (err) {
      next(err);
    }
  }
);

offboardingRouter.patch(
  '/tasks/:taskId',
  requirePermission(PERMISSIONS.OFFBOARDING_MANAGE),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { isCompleted, remarks } = z
        .object({ isCompleted: z.boolean().optional(), remarks: z.string().max(400).optional() })
        .parse(req.body);
      const task = await prisma.offboardingTask.update({
        where: { id: String(req.params.taskId) },
        data: {
          ...(isCompleted !== undefined
            ? {
                isCompleted,
                completedBy: isCompleted ? req.auth!.userId : null,
                completedAt: isCompleted ? new Date() : null,
              }
            : {}),
          ...(remarks !== undefined ? { remarks } : {}),
        },
      });
      res.json({ task });
    } catch (err) {
      next(err);
    }
  }
);

offboardingRouter.post(
  '/:id/complete',
  requirePermission(PERMISSIONS.OFFBOARDING_MANAGE),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const orgId = req.auth!.orgId!;
      const { overrideReason, exitInterviewNote } = z
        .object({
          overrideReason: z.string().min(5).max(500).optional(),
          exitInterviewNote: z.string().max(2000).optional(),
        })
        .parse(req.body ?? {});

      const reqRecord = await prisma.offboardingRequest.findFirst({
        where: { id: String(req.params.id), organizationId: orgId },
        include: { tasks: true, employee: { include: { membership: true } } },
      });
      if (!reqRecord) throw new NotFoundError('Offboarding request not found');

      const pendingMandatory = reqRecord.tasks.filter((t) => t.isMandatory && !t.isCompleted);
      if (pendingMandatory.length > 0 && !overrideReason) {
        throw new BadRequestError(
          `Cannot complete offboarding: ${pendingMandatory.length} mandatory clearance task(s) remain incomplete.`
        );
      }

      const completed = await prisma.$transaction(async (tx) => {
        const updated = await tx.offboardingRequest.update({
          where: { id: reqRecord.id },
          data: {
            status: OffboardingStatus.COMPLETED,
            overrideReason: overrideReason ?? null,
            exitInterviewNote: exitInterviewNote ?? reqRecord.exitInterviewNote,
            completedBy: req.auth!.userId,
            completedAt: new Date(),
          },
        });

        await tx.employee.update({
          where: { id: reqRecord.employeeId },
          data: { status: 'OFFBOARDED' },
        });

        if (reqRecord.employee.membership) {
          await tx.membership.update({
            where: { id: reqRecord.employee.membership.id },
            data: { isActive: false },
          });
          await tx.refreshSession.updateMany({
            where: { userId: reqRecord.employee.membership.userId, revokedAt: null },
            data: { revokedAt: new Date() },
          });
        }

        return updated;
      });

      await recordAudit({
        organizationId: orgId,
        actorUserId: req.auth!.userId,
        actorRole: req.auth!.role,
        action: 'OFFBOARDING_COMPLETED',
        resourceType: 'OffboardingRequest',
        resourceId: reqRecord.id,
        requestId: req.requestId,
        ipAddress: req.ip,
        afterState: { employeeId: reqRecord.employeeId, overrideReason },
      });

      res.json({ request: completed });
    } catch (err) {
      next(err);
    }
  }
);
