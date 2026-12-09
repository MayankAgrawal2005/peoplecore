import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { Role } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { requireAuth, requirePermission, requireTenant } from '../../middleware/auth';
import { PERMISSIONS } from '../../security/permissions';
import { BadRequestError, ConflictError, NotFoundError } from '../../utils/errors';
import { recordAudit } from '../../services/audit.service';

export const orgRouter = Router();

orgRouter.use(requireAuth, requireTenant);

orgRouter.get('/setup-progress', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const orgId = req.auth!.orgId!;
    const [org, deptCount, desigCount, shiftCount, holidayCount, leavePolicyCount, empCount, salaryCount] =
      await Promise.all([
        prisma.organization.findUnique({ where: { id: orgId }, include: { settings: true } }),
        prisma.department.count({ where: { organizationId: orgId, isArchived: false } }),
        prisma.designation.count({ where: { organizationId: orgId, isArchived: false } }),
        prisma.shift.count({ where: { organizationId: orgId } }),
        prisma.holiday.count({ where: { organizationId: orgId } }),
        prisma.leavePolicy.count({ where: { organizationId: orgId } }),
        prisma.employee.count({ where: { organizationId: orgId } }),
        prisma.salaryStructure.count({ where: { organizationId: orgId } }),
      ]);

    const steps = [
      { key: 'organization', label: 'Organization profile', completed: Boolean(org?.name && org?.timezone) },
      { key: 'departments', label: 'Departments & designations', completed: deptCount > 0 && desigCount > 0 },
      { key: 'shifts', label: 'Working days & shifts', completed: shiftCount > 0 },
      { key: 'holidays', label: 'Holiday calendar', completed: holidayCount > 0 },
      { key: 'leave_policies', label: 'Leave policies', completed: leavePolicyCount > 0 },
      { key: 'payroll_settings', label: 'Payroll structures', completed: salaryCount > 0 },
      { key: 'staff', label: 'Staff invitations', completed: empCount > 1 },
    ];
    const completedCount = steps.filter((s) => s.completed).length;

    res.json({
      organization: org,
      steps,
      progressPct: Math.round((completedCount / steps.length) * 100),
    });
  } catch (err) {
    next(err);
  }
});

orgRouter.patch(
  '/settings',
  requirePermission(PERMISSIONS.ORG_SETTINGS_WRITE),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const orgId = req.auth!.orgId!;
      const input = z
        .object({
          name: z.string().min(2).max(120).optional(),
          industry: z.string().max(80).optional(),
          timezone: z.string().min(2).max(64).optional(),
          logoUrl: z.string().url().optional().nullable(),
          workingDays: z.array(z.number().int().min(0).max(6)).optional(),
          payrollCutoffDay: z.number().int().min(1).max(28).optional(),
          payDay: z.number().int().min(1).max(28).optional(),
          graceMinutesDefault: z.number().int().min(0).max(120).optional(),
          requireHrLeaveReview: z.boolean().optional(),
        })
        .parse(req.body);

      const updated = await prisma.$transaction(async (tx) => {
        const org = await tx.organization.update({
          where: { id: orgId },
          data: {
            ...(input.name ? { name: input.name } : {}),
            ...(input.industry !== undefined ? { industry: input.industry } : {}),
            ...(input.timezone ? { timezone: input.timezone } : {}),
            ...(input.logoUrl !== undefined ? { logoUrl: input.logoUrl } : {}),
          },
        });

        const settings = await tx.organizationSettings.upsert({
          where: { organizationId: orgId },
          create: {
            organizationId: orgId,
            workingDays: input.workingDays ?? [1, 2, 3, 4, 5],
            payrollCutoffDay: input.payrollCutoffDay ?? 25,
            payDay: input.payDay ?? 1,
            graceMinutesDefault: input.graceMinutesDefault ?? 15,
            requireHrLeaveReview: input.requireHrLeaveReview ?? false,
          },
          update: {
            ...(input.workingDays ? { workingDays: input.workingDays } : {}),
            ...(input.payrollCutoffDay !== undefined ? { payrollCutoffDay: input.payrollCutoffDay } : {}),
            ...(input.payDay !== undefined ? { payDay: input.payDay } : {}),
            ...(input.graceMinutesDefault !== undefined ? { graceMinutesDefault: input.graceMinutesDefault } : {}),
            ...(input.requireHrLeaveReview !== undefined ? { requireHrLeaveReview: input.requireHrLeaveReview } : {}),
          },
        });

        return { org, settings };
      });

      res.json(updated);
    } catch (err) {
      next(err);
    }
  }
);

// Departments
orgRouter.get('/departments', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const departments = await prisma.department.findMany({
      where: { organizationId: req.auth!.orgId!, isArchived: false },
      include: { _count: { select: { employees: true } } },
      orderBy: { name: 'asc' },
    });
    res.json({ departments });
  } catch (err) {
    next(err);
  }
});

orgRouter.post(
  '/departments',
  requirePermission(PERMISSIONS.DEPT_MANAGE),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const input = z
        .object({
          name: z.string().min(2).max(80),
          code: z.string().min(2).max(20),
          parentId: z.string().optional().nullable(),
        })
        .parse(req.body);

      const dept = await prisma.department.create({
        data: {
          organizationId: req.auth!.orgId!,
          name: input.name.trim(),
          code: input.code.trim().toUpperCase(),
          parentId: input.parentId ?? null,
        },
      });
      res.status(201).json({ department: dept });
    } catch (err) {
      next(err);
    }
  }
);

orgRouter.delete(
  '/departments/:id',
  requirePermission(PERMISSIONS.DEPT_MANAGE),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const orgId = req.auth!.orgId!;
      const dept = await prisma.department.findFirst({
        where: { id: String(req.params.id), organizationId: orgId },
        include: { _count: { select: { employees: { where: { status: { not: 'OFFBOARDED' } } } } } },
      });
      if (!dept) throw new NotFoundError('Department not found');
      if (dept._count.employees > 0) {
        throw new ConflictError('Cannot delete a department with active employees. Reassign employees or archive it.');
      }
      await prisma.department.update({ where: { id: dept.id }, data: { isArchived: true } });
      res.json({ message: 'Department archived.' });
    } catch (err) {
      next(err);
    }
  }
);

orgRouter.patch(
  '/departments/:id',
  requirePermission(PERMISSIONS.DEPT_MANAGE),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const orgId = req.auth!.orgId!;
      const input = z
        .object({
          name: z.string().min(2).max(80).optional(),
          code: z.string().min(2).max(20).optional(),
          parentId: z.string().optional().nullable(),
        })
        .parse(req.body);

      const dept = await prisma.department.findFirst({ where: { id: String(req.params.id), organizationId: orgId } });
      if (!dept) throw new NotFoundError('Department not found');

      const updated = await prisma.department.update({
        where: { id: dept.id },
        data: {
          ...(input.name ? { name: input.name.trim() } : {}),
          ...(input.code ? { code: input.code.trim().toUpperCase() } : {}),
          ...(input.parentId !== undefined ? { parentId: input.parentId } : {}),
        },
      });
      res.json({ department: updated });
    } catch (err) {
      next(err);
    }
  }
);

// Designations
orgRouter.get('/designations', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const designations = await prisma.designation.findMany({
      where: { organizationId: req.auth!.orgId!, isArchived: false },
      include: { _count: { select: { employees: true } } },
      orderBy: { level: 'asc' },
    });
    res.json({ designations });
  } catch (err) {
    next(err);
  }
});

orgRouter.post(
  '/designations',
  requirePermission(PERMISSIONS.DESIGNATION_MANAGE),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const input = z
        .object({
          title: z.string().min(2).max(80),
          level: z.number().int().min(1).max(20).default(1),
        })
        .parse(req.body);

      const designation = await prisma.designation.create({
        data: {
          organizationId: req.auth!.orgId!,
          title: input.title.trim(),
          level: input.level,
        },
      });
      res.status(201).json({ designation });
    } catch (err) {
      next(err);
    }
  }
);

orgRouter.delete(
  '/designations/:id',
  requirePermission(PERMISSIONS.DESIGNATION_MANAGE),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const orgId = req.auth!.orgId!;
      const desig = await prisma.designation.findFirst({
        where: { id: String(req.params.id), organizationId: orgId },
        include: { _count: { select: { employees: { where: { status: { not: 'OFFBOARDED' } } } } } },
      });
      if (!desig) throw new NotFoundError('Designation not found');
      if (desig._count.employees > 0) {
        throw new ConflictError('Cannot archive a designation assigned to active employees.');
      }
      await prisma.designation.update({ where: { id: desig.id }, data: { isArchived: true } });
      res.json({ message: 'Designation archived.' });
    } catch (err) {
      next(err);
    }
  }
);

// Role assignments (Company Admin only, cannot demote last active Company Admin)
orgRouter.get(
  '/members',
  requirePermission(PERMISSIONS.ROLE_ASSIGN),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const members = await prisma.membership.findMany({
        where: { organizationId: req.auth!.orgId! },
        include: {
          user: { select: { id: true, email: true, fullName: true, isActive: true } },
          employee: { select: { id: true, employeeCode: true, status: true } },
        },
      });
      res.json({ members });
    } catch (err) {
      next(err);
    }
  }
);

orgRouter.patch(
  '/members/:membershipId/role',
  requirePermission(PERMISSIONS.ROLE_ASSIGN),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const orgId = req.auth!.orgId!;
      const { role } = z
        .object({
          role: z.enum(['COMPANY_ADMIN', 'HR_OFFICER', 'MANAGER', 'PAYROLL_SPECIALIST', 'EMPLOYEE']),
        })
        .parse(req.body);

      const target = await prisma.membership.findFirst({
        where: { id: String(req.params.membershipId), organizationId: orgId },
      });
      if (!target) throw new NotFoundError('Membership not found');

      if (target.userId === req.auth!.userId && role !== Role.COMPANY_ADMIN) {
        throw new BadRequestError('You cannot demote your own administrative role.');
      }

      if (target.role === Role.COMPANY_ADMIN && role !== Role.COMPANY_ADMIN) {
        const adminCount = await prisma.membership.count({
          where: { organizationId: orgId, role: Role.COMPANY_ADMIN, isActive: true },
        });
        if (adminCount <= 1) {
          throw new BadRequestError('Cannot demote the last active Company Administrator.');
        }
      }

      const updated = await prisma.membership.update({
        where: { id: target.id },
        data: { role: role as Role },
      });

      await recordAudit({
        organizationId: orgId,
        actorUserId: req.auth!.userId,
        actorRole: req.auth!.role,
        action: 'MEMBER_ROLE_UPDATED',
        resourceType: 'Membership',
        resourceId: target.id,
        requestId: req.requestId,
        ipAddress: req.ip,
        beforeState: { role: target.role },
        afterState: { role: updated.role },
      });

      res.json({ membership: updated });
    } catch (err) {
      next(err);
    }
  }
);

// Holidays
orgRouter.get('/holidays', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const holidays = await prisma.holiday.findMany({
      where: { organizationId: req.auth!.orgId! },
      orderBy: { date: 'asc' },
    });
    res.json({ holidays });
  } catch (err) {
    next(err);
  }
});

orgRouter.post(
  '/holidays',
  requirePermission(PERMISSIONS.HOLIDAY_MANAGE),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const input = z
        .object({
          name: z.string().min(2).max(100),
          date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
          isOptional: z.boolean().default(false),
        })
        .parse(req.body);

      const holiday = await prisma.holiday.create({
        data: {
          organizationId: req.auth!.orgId!,
          name: input.name.trim(),
          date: new Date(`${input.date}T00:00:00.000Z`),
          isOptional: input.isOptional,
        },
      });
      res.status(201).json({ holiday });
    } catch (err) {
      next(err);
    }
  }
);

orgRouter.delete(
  '/holidays/:id',
  requirePermission(PERMISSIONS.HOLIDAY_MANAGE),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const holiday = await prisma.holiday.findFirst({
        where: { id: String(req.params.id), organizationId: req.auth!.orgId! },
      });
      if (!holiday) throw new NotFoundError('Holiday not found');
      await prisma.holiday.delete({ where: { id: holiday.id } });
      res.json({ message: 'Holiday removed.' });
    } catch (err) {
      next(err);
    }
  }
);

orgRouter.get(
  '/audit-logs',
  requirePermission(PERMISSIONS.ORG_AUDIT_READ),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const logs = await prisma.auditLog.findMany({
        where: { organizationId: req.auth!.orgId! },
        orderBy: { createdAt: 'desc' },
        take: 150,
      });
      res.json({ logs });
    } catch (err) {
      next(err);
    }
  }
);
