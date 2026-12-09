import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { EmployeeStatus, Role } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { assertCanManageEmployee, requireAuth, requirePermission, requireTenant } from '../../middleware/auth';
import { PERMISSIONS, hasPermission } from '../../security/permissions';
import { BadRequestError, NotFoundError } from '../../utils/errors';
import { recordAudit } from '../../services/audit.service';

export const employeeRouter = Router();

employeeRouter.use(requireAuth, requireTenant);

const ALLOWED_STATUS_TRANSITIONS: Record<EmployeeStatus, EmployeeStatus[]> = {
  INVITED: ['ONBOARDING', 'ACTIVE', 'INACTIVE'],
  ONBOARDING: ['ACTIVE', 'INACTIVE'],
  ACTIVE: ['ON_NOTICE', 'OFFBOARDED', 'INACTIVE'],
  ON_NOTICE: ['ACTIVE', 'OFFBOARDED', 'INACTIVE'],
  OFFBOARDED: [],
  INACTIVE: ['ACTIVE'],
};

async function wouldCreateReportingCycle(
  orgId: string,
  employeeId: string,
  newManagerId: string
): Promise<boolean> {
  if (employeeId === newManagerId) return true;
  let currentId: string | null = newManagerId;
  const visited = new Set<string>([employeeId]);
  while (currentId) {
    if (visited.has(currentId)) return true;
    visited.add(currentId);
    const mgr: { reportingManagerId: string | null } | null = await prisma.employee.findFirst({
      where: { id: currentId, organizationId: orgId },
      select: { reportingManagerId: true },
    });
    currentId = mgr?.reportingManagerId ?? null;
  }
  return false;
}

employeeRouter.get('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const orgId = req.auth!.orgId!;
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const departmentId = typeof req.query.departmentId === 'string' ? req.query.departmentId : undefined;
    const status = typeof req.query.status === 'string' ? (req.query.status as EmployeeStatus) : undefined;
    const page = Math.max(1, Number(req.query.page) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(req.query.pageSize) || 20));

    const where: Record<string, unknown> = { organizationId: orgId };
    if (departmentId) where.departmentId = departmentId;
    if (status) where.status = status;
    if (search) {
      where.OR = [
        { fullName: { contains: search, mode: 'insensitive' } },
        { email: { contains: search, mode: 'insensitive' } },
        { employeeCode: { contains: search, mode: 'insensitive' } },
      ];
    }

    if (req.auth!.role === Role.MANAGER) {
      where.AND = [
        {
          OR: [{ reportingManagerId: req.auth!.employeeId }, { id: req.auth!.employeeId }],
        },
      ];
    } else if (req.auth!.role === Role.EMPLOYEE) {
      where.id = req.auth!.employeeId;
    }

    const [total, employees] = await Promise.all([
      prisma.employee.count({ where }),
      prisma.employee.findMany({
        where,
        skip: (page - 1) * pageSize,
        take: pageSize,
        orderBy: { fullName: 'asc' },
        include: {
          department: { select: { id: true, name: true, code: true } },
          designation: { select: { id: true, title: true, level: true } },
          reportingManager: { select: { id: true, fullName: true, employeeCode: true } },
        },
      }),
    ]);

    res.json({
      employees,
      pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
    });
  } catch (err) {
    next(err);
  }
});

employeeRouter.get('/eligible-managers', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const orgId = req.auth!.orgId!;
    const managers = await prisma.employee.findMany({
      where: {
        organizationId: orgId,
        status: EmployeeStatus.ACTIVE,
        membership: {
          isActive: true,
          role: Role.MANAGER,
          user: { isActive: true },
        },
      },
      select: {
        id: true,
        fullName: true,
        employeeCode: true,
        departmentId: true,
        department: { select: { name: true } },
      },
      orderBy: { fullName: 'asc' },
    });
    res.json({ managers });
  } catch (err) {
    next(err);
  }
});

employeeRouter.get('/hierarchy', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const orgId = req.auth!.orgId!;
    const employees = await prisma.employee.findMany({
      where: { organizationId: orgId, status: { not: 'OFFBOARDED' } },
      select: {
        id: true,
        fullName: true,
        employeeCode: true,
        reportingManagerId: true,
        status: true,
        department: { select: { name: true } },
        designation: { select: { title: true } },
      },
    });
    res.json({ nodes: employees });
  } catch (err) {
    next(err);
  }
});

employeeRouter.get('/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    await assertCanManageEmployee(req.auth!, String(req.params.id));
    const canSeeSalary =
      hasPermission(req.auth!.role, PERMISSIONS.SALARY_READ_ALL) ||
      req.params.id === req.auth!.employeeId;

    const employee = await prisma.employee.findFirst({
      where: { id: String(req.params.id), organizationId: req.auth!.orgId! },
      include: {
        department: true,
        designation: true,
        reportingManager: { select: { id: true, fullName: true, employeeCode: true } },
        employmentHistory: { orderBy: { effectiveDate: 'desc' }, take: 20 },
        shiftAssignments: { include: { shift: true }, orderBy: { effectiveFrom: 'desc' }, take: 5 },
        ...(canSeeSalary
          ? {
              salaryStructures: {
                include: { salaryStructure: true },
                orderBy: { effectiveFrom: 'desc' },
                take: 3,
              },
            }
          : {}),
      },
    });

    if (!employee) throw new NotFoundError('Employee not found');
    res.json({ employee });
  } catch (err) {
    next(err);
  }
});

employeeRouter.patch(
  '/:id',
  requirePermission(PERMISSIONS.EMPLOYEE_WRITE_ALL),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const orgId = req.auth!.orgId!;
      const existing = await prisma.employee.findFirst({
        where: { id: String(req.params.id), organizationId: orgId },
      });
      if (!existing) throw new NotFoundError('Employee not found');

      const input = z
        .object({
          fullName: z.string().min(2).max(120).optional(),
          phone: z.string().max(30).optional().nullable(),
          workLocation: z.string().max(120).optional().nullable(),
          departmentId: z.string().optional().nullable(),
          designationId: z.string().optional().nullable(),
          reportingManagerId: z.string().optional().nullable(),
          status: z.nativeEnum(EmployeeStatus).optional(),
          emergencyContact: z
            .object({
              name: z.string().min(1),
              relation: z.string().min(1),
              phone: z.string().min(5),
            })
            .optional(),
        })
        .parse(req.body);

      if (input.reportingManagerId) {
        const manager = await prisma.employee.findFirst({
          where: { id: input.reportingManagerId, organizationId: orgId },
        });
        if (!manager) {
          throw new BadRequestError('Reporting manager not found in this organization.');
        }
        if (await wouldCreateReportingCycle(orgId, existing.id, input.reportingManagerId)) {
          throw new BadRequestError('Invalid reporting relationship: would create a reporting cycle or self-reporting.');
        }
      }

      if (input.status && input.status !== existing.status) {
        const allowed = ALLOWED_STATUS_TRANSITIONS[existing.status] ?? [];
        if (!allowed.includes(input.status)) {
          throw new BadRequestError(`Invalid employee status transition from ${existing.status} to ${input.status}.`);
        }
      }

      const updated = await prisma.$transaction(async (tx) => {
        const emp = await tx.employee.update({
          where: { id: existing.id },
          data: {
            ...(input.fullName ? { fullName: input.fullName } : {}),
            ...(input.phone !== undefined ? { phone: input.phone } : {}),
            ...(input.workLocation !== undefined ? { workLocation: input.workLocation } : {}),
            ...(input.departmentId !== undefined ? { departmentId: input.departmentId } : {}),
            ...(input.designationId !== undefined ? { designationId: input.designationId } : {}),
            ...(input.reportingManagerId !== undefined ? { reportingManagerId: input.reportingManagerId } : {}),
            ...(input.status ? { status: input.status } : {}),
            ...(input.emergencyContact ? { emergencyContact: input.emergencyContact } : {}),
          },
        });

        if (input.departmentId !== undefined || input.designationId !== undefined || input.status) {
          await tx.employmentHistory.create({
            data: {
              organizationId: orgId,
              employeeId: existing.id,
              eventType: input.status ? 'STATUS_CHANGE' : 'PROFILE_TRANSFER',
              previousValue: {
                departmentId: existing.departmentId,
                designationId: existing.designationId,
                status: existing.status,
              },
              newValue: {
                departmentId: emp.departmentId,
                designationId: emp.designationId,
                status: emp.status,
              },
              effectiveDate: new Date(),
              createdBy: req.auth!.userId,
            },
          });
        }
        return emp;
      });

      await recordAudit({
        organizationId: orgId,
        actorUserId: req.auth!.userId,
        actorRole: req.auth!.role,
        action: 'EMPLOYEE_UPDATED',
        resourceType: 'Employee',
        resourceId: existing.id,
        requestId: req.requestId,
        ipAddress: req.ip,
        beforeState: { status: existing.status, departmentId: existing.departmentId },
        afterState: { status: updated.status, departmentId: updated.departmentId },
      });

      res.json({ employee: updated });
    } catch (err) {
      next(err);
    }
  }
);

employeeRouter.delete(
  '/:id',
  requirePermission(PERMISSIONS.EMPLOYEE_WRITE_ALL),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const orgId = req.auth!.orgId!;
      const emp = await prisma.employee.findFirst({
        where: { id: String(req.params.id), organizationId: orgId },
        include: {
          _count: {
            select: { attendanceRecords: true, leaveRequests: true, payrollEntries: true },
          },
        },
      });
      if (!emp) throw new NotFoundError('Employee not found');
      if (
        emp.status !== EmployeeStatus.INVITED ||
        emp._count.attendanceRecords > 0 ||
        emp._count.leaveRequests > 0 ||
        emp._count.payrollEntries > 0
      ) {
        throw new BadRequestError(
          'Active or historically referenced employees cannot be deleted. Use Offboarding instead.'
        );
      }

      // Never decrement organization.lastEmployeeSeq when deleting an employee
      await prisma.employee.delete({ where: { id: emp.id } });
      res.json({ message: 'Unactivated employee record deleted.' });
    } catch (err) {
      next(err);
    }
  }
);
