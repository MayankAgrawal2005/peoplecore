import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { ApprovalStatus, AttendanceStatus, Role, ShiftType } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { requireAuth, requirePermission, requireTenant } from '../../middleware/auth';
import { PERMISSIONS } from '../../security/permissions';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../../utils/errors';
import { recordAudit } from '../../services/audit.service';

export const attendanceRouter = Router();

attendanceRouter.use(requireAuth, requireTenant);

function getLocalDateParts(utcDate: Date, timezone: string): { dateStr: string; minutesSinceMidnight: number; dayOfWeek: number } {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    weekday: 'short',
  });
  const parts = Object.fromEntries(formatter.formatToParts(utcDate).map((p) => [p.type, p.value]));
  const dateStr = `${parts.year}-${parts.month}-${parts.day}`;
  const hour = Number(parts.hour === '24' ? '0' : parts.hour);
  const minute = Number(parts.minute);
  const weekdayMap: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  return {
    dateStr,
    minutesSinceMidnight: hour * 60 + minute,
    dayOfWeek: weekdayMap[parts.weekday] ?? utcDate.getUTCDay(),
  };
}

function shiftDateFromStr(dateStr: string): Date {
  return new Date(`${dateStr}T00:00:00.000Z`);
}

function prevDateStr(dateStr: string): string {
  const d = new Date(`${dateStr}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

// Shifts
attendanceRouter.get('/shifts', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const shifts = await prisma.shift.findMany({
      where: { organizationId: req.auth!.orgId! },
      include: { _count: { select: { assignments: true } } },
      orderBy: { name: 'asc' },
    });
    res.json({ shifts });
  } catch (err) {
    next(err);
  }
});

const shiftBodySchema = z.object({
  name: z.string().min(2).max(80),
  code: z.string().min(2).max(20),
  shiftType: z.nativeEnum(ShiftType).default(ShiftType.DAY),
  startTimeMinutes: z.number().int().min(0).max(1439),
  endTimeMinutes: z.number().int().min(0).max(1439),
  breakMinutes: z.number().int().min(0).max(240).default(60),
  graceMinutes: z.number().int().min(0).max(120).default(15),
  halfDayMinutes: z.number().int().min(60).max(480).default(240),
  fullDayMinutes: z.number().int().min(120).max(720).default(480),
  isOvernight: z.boolean().default(false),
  workingDays: z.array(z.number().int().min(0).max(6)).min(1).default([1, 2, 3, 4, 5]),
  overtimeAllowed: z.boolean().default(true),
  isActive: z.boolean().default(true),
});

attendanceRouter.post(
  '/shifts',
  requirePermission(PERMISSIONS.SHIFT_MANAGE),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const input = shiftBodySchema.parse(req.body);
      const isOvernight = input.isOvernight || input.shiftType === ShiftType.OVERNIGHT || input.endTimeMinutes <= input.startTimeMinutes;
      const totalSpan = isOvernight
        ? 1440 - input.startTimeMinutes + input.endTimeMinutes
        : input.endTimeMinutes - input.startTimeMinutes;
      if (input.shiftType !== ShiftType.FLEXIBLE && input.breakMinutes >= totalSpan) {
        throw new BadRequestError('Break duration must be smaller than total shift duration.');
      }

      const weeklyOffDays = [0, 1, 2, 3, 4, 5, 6].filter((d) => !input.workingDays.includes(d));
      const fullDayMinutes = input.shiftType === ShiftType.FLEXIBLE ? input.fullDayMinutes : Math.max(60, totalSpan - input.breakMinutes);

      const shift = await prisma.shift.create({
        data: {
          organizationId: req.auth!.orgId!,
          name: input.name.trim(),
          code: input.code.trim().toUpperCase(),
          shiftType: input.shiftType,
          startTimeMinutes: input.startTimeMinutes,
          endTimeMinutes: input.endTimeMinutes,
          breakMinutes: input.breakMinutes,
          graceMinutes: input.graceMinutes,
          halfDayMinutes: Math.floor(fullDayMinutes / 2),
          fullDayMinutes,
          isOvernight,
          workingDays: input.workingDays,
          weeklyOffDays,
          overtimeAllowed: input.overtimeAllowed,
          isActive: input.isActive,
        },
      });
      res.status(201).json({ shift });
    } catch (err) {
      next(err);
    }
  }
);

attendanceRouter.patch(
  '/shifts/:id',
  requirePermission(PERMISSIONS.SHIFT_MANAGE),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const orgId = req.auth!.orgId!;
      const existing = await prisma.shift.findFirst({ where: { id: String(req.params.id), organizationId: orgId } });
      if (!existing) throw new NotFoundError('Shift not found');

      const input = shiftBodySchema.partial().parse(req.body);
      const start = input.startTimeMinutes ?? existing.startTimeMinutes;
      const end = input.endTimeMinutes ?? existing.endTimeMinutes;
      const brk = input.breakMinutes ?? existing.breakMinutes;
      const stype = input.shiftType ?? existing.shiftType;
      const isOvernight = input.isOvernight ?? (stype === ShiftType.OVERNIGHT || end <= start);
      const totalSpan = isOvernight ? 1440 - start + end : end - start;
      if (stype !== ShiftType.FLEXIBLE && brk >= totalSpan) {
        throw new BadRequestError('Break duration must be smaller than total shift duration.');
      }
      const workingDays = input.workingDays ?? existing.workingDays;
      const weeklyOffDays = [0, 1, 2, 3, 4, 5, 6].filter((d) => !workingDays.includes(d));
      const fullDayMinutes = stype === ShiftType.FLEXIBLE ? (input.fullDayMinutes ?? existing.fullDayMinutes) : Math.max(60, totalSpan - brk);

      const updated = await prisma.shift.update({
        where: { id: existing.id },
        data: {
          ...(input.name ? { name: input.name.trim() } : {}),
          ...(input.code ? { code: input.code.trim().toUpperCase() } : {}),
          shiftType: stype,
          startTimeMinutes: start,
          endTimeMinutes: end,
          breakMinutes: brk,
          ...(input.graceMinutes !== undefined ? { graceMinutes: input.graceMinutes } : {}),
          halfDayMinutes: Math.floor(fullDayMinutes / 2),
          fullDayMinutes,
          isOvernight,
          workingDays,
          weeklyOffDays,
          ...(input.overtimeAllowed !== undefined ? { overtimeAllowed: input.overtimeAllowed } : {}),
          ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        },
      });
      res.json({ shift: updated });
    } catch (err) {
      next(err);
    }
  }
);

attendanceRouter.delete(
  '/shifts/:id',
  requirePermission(PERMISSIONS.SHIFT_MANAGE),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const orgId = req.auth!.orgId!;
      const shift = await prisma.shift.findFirst({
        where: { id: String(req.params.id), organizationId: orgId },
        include: { _count: { select: { assignments: true } } },
      });
      if (!shift) throw new NotFoundError('Shift not found');
      if (shift._count.assignments > 0) {
        throw new ConflictError('Cannot delete a shift with existing employee assignments.');
      }
      await prisma.shift.delete({ where: { id: shift.id } });
      res.json({ message: 'Shift deleted.' });
    } catch (err) {
      next(err);
    }
  }
);

attendanceRouter.post(
  '/shifts/assign',
  requirePermission(PERMISSIONS.SHIFT_MANAGE),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const orgId = req.auth!.orgId!;
      const input = z
        .object({
          employeeId: z.string().min(1),
          shiftId: z.string().min(1),
          effectiveFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        })
        .parse(req.body);

      const effFrom = shiftDateFromStr(input.effectiveFrom);
      const assignment = await prisma.$transaction(async (tx) => {
        await tx.shiftAssignment.updateMany({
          where: { organizationId: orgId, employeeId: input.employeeId, effectiveTo: null },
          data: { effectiveTo: effFrom },
        });
        return tx.shiftAssignment.create({
          data: {
            organizationId: orgId,
            employeeId: input.employeeId,
            shiftId: input.shiftId,
            effectiveFrom: effFrom,
          },
        });
      });

      res.status(201).json({ assignment });
    } catch (err) {
      next(err);
    }
  }
);

// Employee Check-In (server-side UTC timestamp)
attendanceRouter.post('/check-in', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const orgId = req.auth!.orgId!;
    const employeeId = req.auth!.employeeId;
    if (!employeeId) throw new ForbiddenError('Employee profile required for attendance.');

    const nowUtc = new Date();
    const org = await prisma.organization.findUniqueOrThrow({ where: { id: orgId } });
    const local = getLocalDateParts(nowUtc, org.timezone);

    const assignment = await prisma.shiftAssignment.findFirst({
      where: {
        organizationId: orgId,
        employeeId,
        effectiveFrom: { lte: nowUtc },
        OR: [{ effectiveTo: null }, { effectiveTo: { gte: nowUtc } }],
      },
      include: { shift: true },
      orderBy: { effectiveFrom: 'desc' },
    });

    const shift = assignment?.shift ?? null;
    const shiftDate = shiftDateFromStr(local.dateStr);

    const record = await prisma.$transaction(async (tx) => {
      const openSession = await tx.attendanceRecord.findFirst({
        where: { organizationId: orgId, employeeId, checkInUtc: { not: null }, checkOutUtc: null },
      });
      if (openSession) {
        throw new ConflictError('You have already checked in for this shift.');
      }

      const existingForDay = await tx.attendanceRecord.findUnique({
        where: { organizationId_employeeId_shiftDate: { organizationId: orgId, employeeId, shiftDate } },
      });
      if (existingForDay?.checkInUtc) {
        throw new ConflictError('You have already checked in for this shift.');
      }
      if (existingForDay?.isLockedByPayroll) {
        throw new BadRequestError('Attendance for this date is locked by finalized payroll.');
      }

      let lateMinutes = 0;
      if (shift && shift.shiftType !== ShiftType.FLEXIBLE) {
        const diff = local.minutesSinceMidnight - (shift.startTimeMinutes + shift.graceMinutes);
        if (diff > 0) lateMinutes = diff;
      }

      await tx.attendanceEvent.create({
        data: {
          organizationId: orgId,
          employeeId,
          eventType: 'CHECK_IN',
          occurredAtUtc: nowUtc,
          shiftDate,
        },
      });

      return tx.attendanceRecord.upsert({
        where: { organizationId_employeeId_shiftDate: { organizationId: orgId, employeeId, shiftDate } },
        create: {
          organizationId: orgId,
          employeeId,
          shiftId: shift?.id ?? null,
          shiftDate,
          checkInUtc: nowUtc,
          lateMinutes,
          status: lateMinutes > 0 ? AttendanceStatus.LATE : AttendanceStatus.PRESENT,
        },
        update: {
          shiftId: shift?.id ?? null,
          checkInUtc: nowUtc,
          lateMinutes,
          status: lateMinutes > 0 ? AttendanceStatus.LATE : AttendanceStatus.PRESENT,
        },
      });
    });

    res.status(201).json({ record, timezone: org.timezone });
  } catch (err) {
    next(err);
  }
});

// Employee Check-Out (handles overnight shifts seamlessly)
attendanceRouter.post('/check-out', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const orgId = req.auth!.orgId!;
    const employeeId = req.auth!.employeeId;
    if (!employeeId) throw new ForbiddenError('Employee profile required for attendance.');

    const nowUtc = new Date();
    const org = await prisma.organization.findUniqueOrThrow({ where: { id: orgId } });
    const local = getLocalDateParts(nowUtc, org.timezone);
    const todayShiftDate = shiftDateFromStr(local.dateStr);
    const yesterdayShiftDate = shiftDateFromStr(prevDateStr(local.dateStr));

    const updated = await prisma.$transaction(async (tx) => {
      // Check today first, then yesterday (for overnight shift check-ins)
      let openRecord = await tx.attendanceRecord.findFirst({
        where: {
          organizationId: orgId,
          employeeId,
          shiftDate: { in: [todayShiftDate, yesterdayShiftDate] },
          checkInUtc: { not: null },
          checkOutUtc: null,
        },
        orderBy: { shiftDate: 'desc' },
      });

      if (!openRecord || !openRecord.checkInUtc) {
        throw new BadRequestError('No active check-in found. Please check in first.');
      }
      if (openRecord.isLockedByPayroll) {
        throw new BadRequestError('Attendance for this date is locked by finalized payroll.');
      }

      const rawMinutes = Math.floor((nowUtc.getTime() - openRecord.checkInUtc.getTime()) / 60000);
      if (rawMinutes < 0) {
        throw new BadRequestError('Calculated work duration cannot be negative.');
      }

      const shift = openRecord.shiftId
        ? await tx.shift.findUnique({ where: { id: openRecord.shiftId } })
        : null;
      const fullDay = shift?.fullDayMinutes ?? 480;
      const halfDay = shift?.halfDayMinutes ?? 240;
      const overtimeMinutes = Math.max(0, rawMinutes - fullDay);

      let status: AttendanceStatus = openRecord.status;
      if (rawMinutes < halfDay) {
        status = AttendanceStatus.ABSENT;
      } else if (rawMinutes < fullDay) {
        status = AttendanceStatus.HALF_DAY;
      } else if (openRecord.lateMinutes > 0) {
        status = AttendanceStatus.LATE;
      } else {
        status = AttendanceStatus.PRESENT;
      }

      await tx.attendanceEvent.create({
        data: {
          organizationId: orgId,
          employeeId,
          eventType: 'CHECK_OUT',
          occurredAtUtc: nowUtc,
          shiftDate: openRecord.shiftDate,
        },
      });

      return tx.attendanceRecord.update({
        where: { id: openRecord.id },
        data: {
          checkOutUtc: nowUtc,
          workedMinutes: rawMinutes,
          overtimeMinutes,
          status,
        },
      });
    });

    res.json({ record: updated });
  } catch (err) {
    next(err);
  }
});

attendanceRouter.get('/my-shift', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const orgId = req.auth!.orgId!;
    const employeeId = req.auth!.employeeId;
    const org = await prisma.organization.findUnique({ where: { id: orgId }, select: { timezone: true } });
    if (!employeeId) return res.json({ shift: null, timezone: org?.timezone ?? 'Asia/Kolkata' });

    const now = new Date();
    const assignment = await prisma.shiftAssignment.findFirst({
      where: {
        organizationId: orgId,
        employeeId,
        effectiveFrom: { lte: now },
        OR: [{ effectiveTo: null }, { effectiveTo: { gte: now } }],
      },
      include: { shift: true },
      orderBy: { effectiveFrom: 'desc' },
    });
    const fallbackShift =
      assignment?.shift ??
      (await prisma.shift.findFirst({
        where: { organizationId: orgId, isActive: true },
        orderBy: { createdAt: 'asc' },
      }));

    res.json({ shift: fallbackShift, timezone: org?.timezone ?? 'Asia/Kolkata' });
  } catch (err) {
    next(err);
  }
});

attendanceRouter.get('/records', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const orgId = req.auth!.orgId!;
    const scopeSelf = req.query.scope === 'self';
    const employeeIdQuery = typeof req.query.employeeId === 'string' ? req.query.employeeId : undefined;
    const isAdminOrHr =
      req.auth!.role === Role.COMPANY_ADMIN ||
      req.auth!.role === Role.HR_OFFICER ||
      req.auth!.role === Role.PAYROLL_SPECIALIST;

    const where: Record<string, unknown> = { organizationId: orgId };
    if (scopeSelf) {
      where.employeeId = req.auth!.employeeId ?? '__none__';
    } else if (isAdminOrHr) {
      if (employeeIdQuery) where.employeeId = employeeIdQuery;
    } else if (req.auth!.role === Role.MANAGER) {
      where.employee = { reportingManagerId: req.auth!.employeeId ?? '__none__' };
    } else {
      where.employeeId = req.auth!.employeeId ?? '__none__';
    }

    const records = await prisma.attendanceRecord.findMany({
      where,
      include: {
        employee: { select: { id: true, fullName: true, employeeCode: true } },
      },
      orderBy: { shiftDate: 'desc' },
      take: 100,
    });

    res.json({ records });
  } catch (err) {
    next(err);
  }
});

// Attendance Corrections
attendanceRouter.get('/corrections', async (req: Request, res: Response, next: NextFunction) => {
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

    const corrections = await prisma.attendanceCorrection.findMany({
      where,
      include: {
        employee: { select: { id: true, fullName: true, employeeCode: true } },
        attendanceRecord: true,
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    res.json({ corrections });
  } catch (err) {
    next(err);
  }
});

attendanceRouter.post('/corrections', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const orgId = req.auth!.orgId!;
    const employeeId = req.auth!.employeeId;
    if (!employeeId) throw new ForbiddenError('Employee profile required.');

    const input = z
      .object({
        attendanceRecordId: z.string().min(1),
        requestedCheckIn: z.string().datetime().optional(),
        requestedCheckOut: z.string().datetime().optional(),
        reason: z.string().min(5).max(500),
      })
      .parse(req.body);

    const record = await prisma.attendanceRecord.findFirst({
      where: { id: input.attendanceRecordId, organizationId: orgId, employeeId },
    });
    if (!record) throw new NotFoundError('Attendance record not found');
    if (record.isLockedByPayroll) {
      throw new BadRequestError('Cannot request correction for a payroll-locked attendance record.');
    }

    const correction = await prisma.attendanceCorrection.create({
      data: {
        organizationId: orgId,
        attendanceRecordId: record.id,
        employeeId,
        requestedCheckIn: input.requestedCheckIn ? new Date(input.requestedCheckIn) : null,
        requestedCheckOut: input.requestedCheckOut ? new Date(input.requestedCheckOut) : null,
        reason: input.reason.trim(),
        beforeSnapshot: {
          checkInUtc: record.checkInUtc,
          checkOutUtc: record.checkOutUtc,
          workedMinutes: record.workedMinutes,
          status: record.status,
        },
      },
    });

    res.status(201).json({ correction });
  } catch (err) {
    next(err);
  }
});

attendanceRouter.post(
  '/corrections/:id/review',
  requirePermission(PERMISSIONS.ATTENDANCE_CORRECTION_APPROVE),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const orgId = req.auth!.orgId!;
      const input = z
        .object({
          decision: z.enum(['APPROVED', 'REJECTED']),
          reviewNote: z.string().max(500).optional(),
        })
        .parse(req.body);

      const correction = await prisma.attendanceCorrection.findFirst({
        where: { id: String(req.params.id), organizationId: orgId },
        include: { employee: true, attendanceRecord: true },
      });
      if (!correction) throw new NotFoundError('Correction request not found');
      if (correction.status !== ApprovalStatus.PENDING) {
        throw new BadRequestError('This correction request has already been reviewed.');
      }
      if (correction.employeeId === req.auth!.employeeId) {
        throw new ForbiddenError('You cannot approve your own attendance correction.');
      }
      if (
        req.auth!.role === Role.MANAGER &&
        correction.employee.reportingManagerId !== req.auth!.employeeId
      ) {
        throw new ForbiddenError('You can only review corrections for your reporting team.');
      }

      const updated = await prisma.$transaction(async (tx) => {
        let afterSnapshot: Record<string, unknown> | null = null;
        if (input.decision === 'APPROVED') {
          const newIn = correction.requestedCheckIn ?? correction.attendanceRecord.checkInUtc;
          const newOut = correction.requestedCheckOut ?? correction.attendanceRecord.checkOutUtc;
          const workedMinutes =
            newIn && newOut ? Math.max(0, Math.floor((newOut.getTime() - newIn.getTime()) / 60000)) : 0;

          const shift = correction.attendanceRecord.shiftId
            ? await tx.shift.findUnique({ where: { id: correction.attendanceRecord.shiftId } })
            : null;
          const fullDay = shift?.fullDayMinutes ?? 480;
          const halfDay = shift?.halfDayMinutes ?? 240;
          const overtimeMinutes = Math.max(0, workedMinutes - fullDay);
          const status =
            workedMinutes < halfDay
              ? AttendanceStatus.ABSENT
              : workedMinutes < fullDay
              ? AttendanceStatus.HALF_DAY
              : AttendanceStatus.PRESENT;

          const updatedRecord = await tx.attendanceRecord.update({
            where: { id: correction.attendanceRecordId },
            data: {
              checkInUtc: newIn,
              checkOutUtc: newOut,
              workedMinutes,
              overtimeMinutes,
              status,
            },
          });
          afterSnapshot = {
            checkInUtc: updatedRecord.checkInUtc,
            checkOutUtc: updatedRecord.checkOutUtc,
            workedMinutes: updatedRecord.workedMinutes,
            status: updatedRecord.status,
          };
        }

        return tx.attendanceCorrection.update({
          where: { id: correction.id },
          data: {
            status: input.decision as ApprovalStatus,
            reviewedBy: req.auth!.userId,
            reviewNote: input.reviewNote ?? null,
            reviewedAt: new Date(),
            afterSnapshot: (afterSnapshot ?? undefined) as object | undefined,
          },
        });
      });

      await recordAudit({
        organizationId: orgId,
        actorUserId: req.auth!.userId,
        actorRole: req.auth!.role,
        action: `ATTENDANCE_CORRECTION_${input.decision}`,
        resourceType: 'AttendanceCorrection',
        resourceId: correction.id,
        requestId: req.requestId,
        ipAddress: req.ip,
        beforeState: correction.beforeSnapshot,
        afterState: updated.afterSnapshot,
      });

      res.json({ correction: updated });
    } catch (err) {
      next(err);
    }
  }
);

attendanceRouter.delete('/corrections/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const correction = await prisma.attendanceCorrection.findFirst({
      where: {
        id: String(req.params.id),
        organizationId: req.auth!.orgId!,
        employeeId: req.auth!.employeeId ?? '__none__',
      },
    });
    if (!correction) throw new NotFoundError('Correction request not found');
    if (correction.status !== ApprovalStatus.PENDING) {
      throw new BadRequestError('Only pending correction requests can be cancelled.');
    }
    await prisma.attendanceCorrection.delete({ where: { id: correction.id } });
    res.json({ message: 'Correction request cancelled.' });
  } catch (err) {
    next(err);
  }
});
