import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { ApprovalStatus, Prisma, Role } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { requireAuth, requirePermission, requireTenant } from '../../middleware/auth';
import { PERMISSIONS } from '../../security/permissions';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../../utils/errors';
import { recordAudit } from '../../services/audit.service';

export const leaveRouter = Router();

leaveRouter.use(requireAuth, requireTenant);

export async function calculateLeaveDays(
  orgId: string,
  startDate: Date,
  endDate: Date,
  isHalfDay: boolean,
  excludeHolidays: boolean,
  excludeWeeklyOffs: boolean,
  weeklyOffDays: number[] = [0, 6]
): Promise<number> {
  if (endDate < startDate) {
    throw new BadRequestError('End date cannot be earlier than start date.');
  }
  if (isHalfDay) {
    if (startDate.getTime() !== endDate.getTime()) {
      throw new BadRequestError('Half-day leave must start and end on the same date.');
    }
    return 0.5;
  }

  const holidays = excludeHolidays
    ? await prisma.holiday.findMany({
        where: { organizationId: orgId, date: { gte: startDate, lte: endDate } },
        select: { date: true },
      })
    : [];
  const holidaySet = new Set(holidays.map((h) => h.date.toISOString().slice(0, 10)));

  let count = 0;
  const cursor = new Date(startDate);
  while (cursor <= endDate) {
    const iso = cursor.toISOString().slice(0, 10);
    const dow = cursor.getUTCDay();
    const isOff = excludeWeeklyOffs && weeklyOffDays.includes(dow);
    const isHol = excludeHolidays && holidaySet.has(iso);
    if (!isOff && !isHol) count += 1;
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return count;
}

leaveRouter.get('/types', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const types = await prisma.leaveType.findMany({
      where: { organizationId: req.auth!.orgId! },
      include: { policies: { where: { year: new Date().getUTCFullYear() } } },
      orderBy: { name: 'asc' },
    });
    res.json({ types });
  } catch (err) {
    next(err);
  }
});

leaveRouter.post(
  '/policies',
  requirePermission(PERMISSIONS.LEAVE_POLICY_MANAGE),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const orgId = req.auth!.orgId!;
      const input = z
        .object({
          name: z.string().min(2).max(60),
          code: z.string().min(2).max(20),
          description: z.string().max(400).optional().nullable(),
          isPaid: z.boolean().default(true),
          allowHalfDay: z.boolean().default(true),
          year: z.number().int().min(2020).max(2100).default(new Date().getUTCFullYear()),
          annualEntitlement: z.number().min(0).max(365),
          accrualMethod: z.enum(['ANNUAL', 'MONTHLY']).default('ANNUAL'),
          monthlyAccrual: z.number().min(0).max(31).default(0),
          allowCarryForward: z.boolean().default(false),
          maxCarryForward: z.number().min(0).max(365).default(0),
          maxConsecutiveDays: z.number().int().min(1).max(365).optional().nullable(),
          minAdvanceNoticeDays: z.number().int().min(0).max(90).optional().nullable(),
          requiresDoc: z.boolean().default(false),
          approvalWorkflow: z.enum(['MANAGER', 'HR', 'MANAGER_HR']).default('MANAGER'),
          excludeHolidays: z.boolean().default(true),
          excludeWeeklyOffs: z.boolean().default(true),
          isActive: z.boolean().default(true),
        })
        .parse(req.body);

      const code = input.code.trim().toUpperCase();
      const requireHrApproval = input.approvalWorkflow === 'HR' || input.approvalWorkflow === 'MANAGER_HR';

      const result = await prisma.$transaction(async (tx) => {
        const leaveType = await tx.leaveType.upsert({
          where: { organizationId_code: { organizationId: orgId, code } },
          create: {
            organizationId: orgId,
            name: input.name.trim(),
            code,
            isPaid: input.isPaid,
            allowHalfDay: input.allowHalfDay,
            requiresDoc: input.requiresDoc,
          },
          update: {
            name: input.name.trim(),
            isPaid: input.isPaid,
            allowHalfDay: input.allowHalfDay,
            requiresDoc: input.requiresDoc,
          },
        });

        const policy = await tx.leavePolicy.upsert({
          where: {
            organizationId_leaveTypeId_year: {
              organizationId: orgId,
              leaveTypeId: leaveType.id,
              year: input.year,
            },
          },
          create: {
            organizationId: orgId,
            leaveTypeId: leaveType.id,
            year: input.year,
            description: input.description?.trim() || null,
            annualEntitlement: input.annualEntitlement,
            accrualMethod: input.accrualMethod,
            monthlyAccrual: input.monthlyAccrual,
            allowCarryForward: input.allowCarryForward,
            maxCarryForward: input.allowCarryForward ? input.maxCarryForward : 0,
            maxConsecutiveDays: input.maxConsecutiveDays ?? null,
            minAdvanceNoticeDays: input.minAdvanceNoticeDays ?? null,
            requiresDoc: input.requiresDoc,
            approvalWorkflow: input.approvalWorkflow,
            excludeHolidays: input.excludeHolidays,
            excludeWeeklyOffs: input.excludeWeeklyOffs,
            requireHrApproval,
            isActive: input.isActive,
          },
          update: {
            description: input.description?.trim() || null,
            annualEntitlement: input.annualEntitlement,
            accrualMethod: input.accrualMethod,
            monthlyAccrual: input.monthlyAccrual,
            allowCarryForward: input.allowCarryForward,
            maxCarryForward: input.allowCarryForward ? input.maxCarryForward : 0,
            maxConsecutiveDays: input.maxConsecutiveDays ?? null,
            minAdvanceNoticeDays: input.minAdvanceNoticeDays ?? null,
            requiresDoc: input.requiresDoc,
            approvalWorkflow: input.approvalWorkflow,
            excludeHolidays: input.excludeHolidays,
            excludeWeeklyOffs: input.excludeWeeklyOffs,
            requireHrApproval,
            isActive: input.isActive,
          },
        });

        // Idempotently initialize balances for eligible active employees who don't yet have a balance
        if (input.isPaid && input.isActive) {
          const activeEmployees = await tx.employee.findMany({
            where: { organizationId: orgId, status: { in: ['ACTIVE', 'ONBOARDING'] } },
            select: { id: true },
          });
          for (const emp of activeEmployees) {
            await tx.leaveBalance.upsert({
              where: {
                organizationId_employeeId_leaveTypeId_year: {
                  organizationId: orgId,
                  employeeId: emp.id,
                  leaveTypeId: leaveType.id,
                  year: input.year,
                },
              },
              create: {
                organizationId: orgId,
                employeeId: emp.id,
                leaveTypeId: leaveType.id,
                year: input.year,
                opening: input.annualEntitlement,
                available: input.annualEntitlement,
              },
              update: {},
            });
          }
        }

        return { leaveType, policy };
      });

      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  }
);

leaveRouter.delete(
  '/policies/:leaveTypeId',
  requirePermission(PERMISSIONS.LEAVE_POLICY_MANAGE),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const orgId = req.auth!.orgId!;
      const lt = await prisma.leaveType.findFirst({
        where: { id: String(req.params.leaveTypeId), organizationId: orgId },
        include: { _count: { select: { requests: true } } },
      });
      if (!lt) throw new NotFoundError('Leave policy not found');
      if (lt._count.requests > 0) {
        throw new ConflictError(
          `Cannot delete leave policy "${lt.name}" because ${lt._count.requests} leave request(s) reference it.`
        );
      }
      await prisma.leaveType.delete({ where: { id: lt.id } });
      res.json({ message: 'Leave policy deleted successfully.' });
    } catch (err) {
      next(err);
    }
  }
);

leaveRouter.get('/balances', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const orgId = req.auth!.orgId!;
    const year = Number(req.query.year) || new Date().getUTCFullYear();
    const scopeSelf = req.query.scope === 'self';
    const employeeIdQuery = typeof req.query.employeeId === 'string' ? req.query.employeeId : undefined;
    const isHrOrAdmin = req.auth!.role === Role.COMPANY_ADMIN || req.auth!.role === Role.HR_OFFICER;
    const targetEmployeeId = scopeSelf
      ? req.auth!.employeeId ?? '__none__'
      : isHrOrAdmin && employeeIdQuery
      ? employeeIdQuery
      : req.auth!.employeeId ?? '__none__';

    const balances = await prisma.leaveBalance.findMany({
      where: {
        organizationId: orgId,
        year,
        ...(targetEmployeeId ? { employeeId: targetEmployeeId } : {}),
      },
      include: {
        leaveType: true,
        transactions: { orderBy: { createdAt: 'desc' }, take: 10 },
      },
    });
    res.json({ balances });
  } catch (err) {
    next(err);
  }
});

leaveRouter.post(
  '/balances/adjust',
  requirePermission(PERMISSIONS.LEAVE_BALANCE_ADJUST),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const orgId = req.auth!.orgId!;
      const input = z
        .object({
          employeeId: z.string().min(1),
          leaveTypeId: z.string().min(1),
          year: z.number().int().default(new Date().getUTCFullYear()),
          delta: z.number().min(-365).max(365),
          reason: z.string().min(3).max(400),
        })
        .parse(req.body);

      const updated = await prisma.$transaction(async (tx) => {
        const balance = await tx.leaveBalance.upsert({
          where: {
            organizationId_employeeId_leaveTypeId_year: {
              organizationId: orgId,
              employeeId: input.employeeId,
              leaveTypeId: input.leaveTypeId,
              year: input.year,
            },
          },
          create: {
            organizationId: orgId,
            employeeId: input.employeeId,
            leaveTypeId: input.leaveTypeId,
            year: input.year,
            adjusted: input.delta,
            available: Math.max(0, input.delta),
          },
          update: {
            adjusted: { increment: input.delta },
            available: { increment: input.delta },
          },
        });

        await tx.leaveBalanceTransaction.create({
          data: {
            organizationId: orgId,
            leaveBalanceId: balance.id,
            employeeId: input.employeeId,
            delta: input.delta,
            txnType: 'MANUAL_ADJUSTMENT',
            reason: input.reason.trim(),
            createdBy: req.auth!.userId,
          },
        });
        return balance;
      });

      await recordAudit({
        organizationId: orgId,
        actorUserId: req.auth!.userId,
        actorRole: req.auth!.role,
        action: 'LEAVE_BALANCE_ADJUSTED',
        resourceType: 'LeaveBalance',
        resourceId: updated.id,
        requestId: req.requestId,
        ipAddress: req.ip,
        afterState: { delta: input.delta, reason: input.reason },
      });

      res.json({ balance: updated });
    } catch (err) {
      next(err);
    }
  }
);

leaveRouter.get('/requests', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const orgId = req.auth!.orgId!;
    const scopeSelf = req.query.scope === 'self';
    const isHrOrAdmin = req.auth!.role === Role.COMPANY_ADMIN || req.auth!.role === Role.HR_OFFICER;
    const where: Record<string, unknown> = { organizationId: orgId };
    if (scopeSelf) {
      where.employeeId = req.auth!.employeeId ?? '__none__';
    } else if (req.auth!.role === Role.MANAGER) {
      where.employee = { reportingManagerId: req.auth!.employeeId ?? '__none__' };
    } else if (!isHrOrAdmin) {
      where.employeeId = req.auth!.employeeId ?? '__none__';
    }

    const requests = await prisma.leaveRequest.findMany({
      where,
      include: {
        leaveType: true,
        employee: { select: { id: true, fullName: true, employeeCode: true } },
        approvals: true,
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    res.json({ requests });
  } catch (err) {
    next(err);
  }
});

leaveRouter.post('/requests', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const orgId = req.auth!.orgId!;
    const employeeId = req.auth!.employeeId;
    if (!employeeId) throw new ForbiddenError('Employee profile required.');

    const input = z
      .object({
        leaveTypeId: z.string().min(1),
        startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        isHalfDay: z.boolean().default(false),
        reason: z.string().min(3).max(500),
        idempotencyKey: z.string().min(4).max(120).optional(),
      })
      .parse(req.body);

    if (input.idempotencyKey) {
      const existingByKey = await prisma.leaveRequest.findUnique({
        where: { organizationId_idempotencyKey: { organizationId: orgId, idempotencyKey: input.idempotencyKey } },
      });
      if (existingByKey) {
        return res.status(200).json({ request: existingByKey, idempotentReplay: true });
      }
    }

    const startDate = new Date(`${input.startDate}T00:00:00.000Z`);
    const endDate = new Date(`${input.endDate}T00:00:00.000Z`);
    const year = startDate.getUTCFullYear();

    const [leaveType, policy, settings] = await Promise.all([
      prisma.leaveType.findFirst({ where: { id: input.leaveTypeId, organizationId: orgId } }),
      prisma.leavePolicy.findFirst({ where: { organizationId: orgId, leaveTypeId: input.leaveTypeId, year } }),
      prisma.organizationSettings.findUnique({ where: { organizationId: orgId } }),
    ]);

    if (!leaveType) throw new NotFoundError('Leave type not found');
    if (input.isHalfDay && !leaveType.allowHalfDay) {
      throw new BadRequestError('Half-day leave is not allowed for this leave type.');
    }

    const daysCount = await calculateLeaveDays(
      orgId,
      startDate,
      endDate,
      input.isHalfDay,
      policy?.excludeHolidays ?? true,
      policy?.excludeWeeklyOffs ?? true,
      settings?.workingDays ? [0, 1, 2, 3, 4, 5, 6].filter((d) => !settings.workingDays.includes(d)) : [0, 6]
    );

    if (daysCount <= 0) {
      throw new BadRequestError('Selected dates contain no working days.');
    }

    const created = await prisma.$transaction(async (tx) => {
      const overlap = await tx.leaveRequest.findFirst({
        where: {
          organizationId: orgId,
          employeeId,
          status: { in: [ApprovalStatus.PENDING, ApprovalStatus.APPROVED] },
          startDate: { lte: endDate },
          endDate: { gte: startDate },
        },
      });
      if (overlap) {
        throw new ConflictError('This leave request overlaps an existing request.');
      }

      if (leaveType.isPaid) {
        const balance = await tx.leaveBalance.findUnique({
          where: {
            organizationId_employeeId_leaveTypeId_year: {
              organizationId: orgId,
              employeeId,
              leaveTypeId: leaveType.id,
              year,
            },
          },
        });
        const available = Number(balance?.available ?? 0);
        if (available < daysCount) {
          throw new BadRequestError('Your leave balance is insufficient for the selected dates.');
        }

        await tx.leaveBalance.update({
          where: { id: balance!.id },
          data: {
            reserved: { increment: daysCount },
            available: { decrement: daysCount },
          },
        });

        await tx.leaveBalanceTransaction.create({
          data: {
            organizationId: orgId,
            leaveBalanceId: balance!.id,
            employeeId,
            delta: -daysCount,
            txnType: 'RESERVE_ON_SUBMIT',
            reason: `Leave request ${input.startDate} to ${input.endDate}`,
            createdBy: req.auth!.userId,
          },
        });
      }

      return tx.leaveRequest.create({
        data: {
          organizationId: orgId,
          employeeId,
          leaveTypeId: leaveType.id,
          startDate,
          endDate,
          isHalfDay: input.isHalfDay,
          daysCount,
          reason: input.reason.trim(),
          status: ApprovalStatus.PENDING,
          currentStage: 'MANAGER',
          idempotencyKey: input.idempotencyKey ?? null,
        },
      });
    });

    res.status(201).json({ request: created });
  } catch (err) {
    next(err);
  }
});

leaveRouter.post('/requests/:id/review', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const orgId = req.auth!.orgId!;
    const input = z
      .object({
        decision: z.enum(['APPROVED', 'REJECTED']),
        comment: z.string().max(500).optional(),
      })
      .parse(req.body);

    const leaveReq = await prisma.leaveRequest.findFirst({
      where: { id: String(req.params.id), organizationId: orgId },
      include: { employee: true, leaveType: true },
    });
    if (!leaveReq) throw new NotFoundError('Leave request not found');
    if (leaveReq.status !== ApprovalStatus.PENDING) {
      throw new BadRequestError('Leave request has already been finalized.');
    }
    if (leaveReq.employeeId === req.auth!.employeeId) {
      throw new ForbiddenError('You cannot approve or reject your own leave request.');
    }

    const isHrOrAdmin = req.auth!.role === Role.COMPANY_ADMIN || req.auth!.role === Role.HR_OFFICER;
    const isAssignedManager =
      req.auth!.role === Role.MANAGER && leaveReq.employee.reportingManagerId === req.auth!.employeeId;

    if (!isHrOrAdmin && !isAssignedManager) {
      throw new ForbiddenError('You are not authorized to review this leave request.');
    }

    const policy = await prisma.leavePolicy.findFirst({
      where: {
        organizationId: orgId,
        leaveTypeId: leaveReq.leaveTypeId,
        year: leaveReq.startDate.getUTCFullYear(),
      },
    });
    const requiresHrStage = policy?.requireHrApproval ?? false;

    const updated = await prisma.$transaction(async (tx) => {
      // Atomic claim to prevent concurrent double-approval
      if (input.decision === 'APPROVED' && leaveReq.currentStage === 'MANAGER' && requiresHrStage && !isHrOrAdmin) {
        const staged = await tx.leaveRequest.updateMany({
          where: { id: leaveReq.id, status: ApprovalStatus.PENDING, currentStage: 'MANAGER' },
          data: { currentStage: 'HR' },
        });
        if (staged.count === 0) throw new ConflictError('Leave request state changed concurrently.');

        await tx.leaveApproval.create({
          data: {
            leaveRequestId: leaveReq.id,
            approverUserId: req.auth!.userId,
            stage: 'MANAGER',
            decision: ApprovalStatus.APPROVED,
            comment: input.comment ?? null,
          },
        });
        return tx.leaveRequest.findUnique({ where: { id: leaveReq.id } });
      }

      const finalStatus = input.decision === 'APPROVED' ? ApprovalStatus.APPROVED : ApprovalStatus.REJECTED;
      const claimed = await tx.leaveRequest.updateMany({
        where: { id: leaveReq.id, status: ApprovalStatus.PENDING },
        data: { status: finalStatus, currentStage: 'FINAL' },
      });
      if (claimed.count === 0) throw new ConflictError('Leave request has already been processed.');

      await tx.leaveApproval.create({
        data: {
          leaveRequestId: leaveReq.id,
          approverUserId: req.auth!.userId,
          stage: leaveReq.currentStage,
          decision: finalStatus,
          comment: input.comment ?? null,
        },
      });

      if (leaveReq.leaveType.isPaid) {
        const days = Number(leaveReq.daysCount);
        const balance = await tx.leaveBalance.findUnique({
          where: {
            organizationId_employeeId_leaveTypeId_year: {
              organizationId: orgId,
              employeeId: leaveReq.employeeId,
              leaveTypeId: leaveReq.leaveTypeId,
              year: leaveReq.startDate.getUTCFullYear(),
            },
          },
        });
        if (balance) {
          if (finalStatus === ApprovalStatus.APPROVED) {
            await tx.leaveBalance.update({
              where: { id: balance.id },
              data: { reserved: { decrement: days }, used: { increment: days } },
            });
            await tx.leaveBalanceTransaction.create({
              data: {
                organizationId: orgId,
                leaveBalanceId: balance.id,
                employeeId: leaveReq.employeeId,
                delta: 0,
                txnType: 'FINAL_APPROVAL',
                referenceId: leaveReq.id,
                reason: 'Leave approved',
                createdBy: req.auth!.userId,
              },
            });
          } else {
            await tx.leaveBalance.update({
              where: { id: balance.id },
              data: { reserved: { decrement: days }, available: { increment: days } },
            });
            await tx.leaveBalanceTransaction.create({
              data: {
                organizationId: orgId,
                leaveBalanceId: balance.id,
                employeeId: leaveReq.employeeId,
                delta: days,
                txnType: 'RELEASE_ON_REJECT',
                referenceId: leaveReq.id,
                reason: 'Leave rejected',
                createdBy: req.auth!.userId,
              },
            });
          }
        }
      }

      return tx.leaveRequest.findUnique({ where: { id: leaveReq.id } });
    });

    res.json({ request: updated });
  } catch (err) {
    next(err);
  }
});

leaveRouter.post('/requests/:id/cancel', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const orgId = req.auth!.orgId!;
    const leaveReq = await prisma.leaveRequest.findFirst({
      where: { id: String(req.params.id), organizationId: orgId, employeeId: req.auth!.employeeId ?? '' },
      include: { leaveType: true },
    });
    if (!leaveReq) throw new NotFoundError('Leave request not found');
    if (leaveReq.status !== ApprovalStatus.PENDING && leaveReq.status !== ApprovalStatus.APPROVED) {
      throw new BadRequestError('Only pending or approved leave requests can be cancelled.');
    }

    const updated = await prisma.$transaction(async (tx) => {
      const claimed = await tx.leaveRequest.updateMany({
        where: { id: leaveReq.id, status: leaveReq.status },
        data: { status: ApprovalStatus.CANCELLED },
      });
      if (claimed.count === 0) throw new ConflictError('Leave request status changed concurrently.');

      if (leaveReq.leaveType.isPaid) {
        const days = Number(leaveReq.daysCount);
        const balance = await tx.leaveBalance.findUnique({
          where: {
            organizationId_employeeId_leaveTypeId_year: {
              organizationId: orgId,
              employeeId: leaveReq.employeeId,
              leaveTypeId: leaveReq.leaveTypeId,
              year: leaveReq.startDate.getUTCFullYear(),
            },
          },
        });
        if (balance) {
          await tx.leaveBalance.update({
            where: { id: balance.id },
            data: {
              ...(leaveReq.status === ApprovalStatus.PENDING
                ? { reserved: { decrement: days } }
                : { used: { decrement: days } }),
              available: { increment: days },
            },
          });
          await tx.leaveBalanceTransaction.create({
            data: {
              organizationId: orgId,
              leaveBalanceId: balance.id,
              employeeId: leaveReq.employeeId,
              delta: days,
              txnType: 'RESTORE_ON_CANCEL',
              referenceId: leaveReq.id,
              reason: 'Leave cancelled by employee',
              createdBy: req.auth!.userId,
            },
          });
        }
      }

      return tx.leaveRequest.findUnique({ where: { id: leaveReq.id } });
    });

    res.json({ request: updated });
  } catch (err) {
    next(err);
  }
});
