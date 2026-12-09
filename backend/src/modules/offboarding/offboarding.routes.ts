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

offboardingRouter.patch(
  '/tasks/:taskId',
  requirePermission(PERMISSIONS.OFFBOARDING_MANAGE),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { isCompleted } = z.object({ isCompleted: z.boolean() }).parse(req.body);
      const task = await prisma.offboardingTask.update({
        where: { id: String(req.params.taskId) },
        data: {
          isCompleted,
          completedBy: isCompleted ? req.auth!.userId : null,
          completedAt: isCompleted ? new Date() : null,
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
