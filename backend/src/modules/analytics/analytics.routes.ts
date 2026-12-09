import { Router, Request, Response, NextFunction } from 'express';
import { prisma } from '../../config/prisma';
import { env } from '../../config/env';
import { requireAuth, requirePermission, requireTenant } from '../../middleware/auth';
import { PERMISSIONS, hasPermission } from '../../security/permissions';
import { ServiceUnavailableError } from '../../utils/errors';

export const analyticsRouter = Router();

analyticsRouter.use(requireAuth, requireTenant);

analyticsRouter.get(
  '/workforce',
  requirePermission(PERMISSIONS.ANALYTICS_ORG_READ),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const orgId = req.auth!.orgId!;
      const departmentId = typeof req.query.departmentId === 'string' ? req.query.departmentId : undefined;
      const includePayroll = hasPermission(req.auth!.role, PERMISSIONS.ANALYTICS_PAYROLL_READ);

      const [employees, attendance, leaves, payrollRuns] = await Promise.all([
        prisma.employee.findMany({
          where: { organizationId: orgId, ...(departmentId ? { departmentId } : {}) },
          include: { department: { select: { name: true } } },
        }),
        prisma.attendanceRecord.findMany({
          where: {
            organizationId: orgId,
            ...(departmentId ? { employee: { departmentId } } : {}),
          },
          select: { status: true, workedMinutes: true, overtimeMinutes: true, lateMinutes: true },
          take: 2000,
        }),
        prisma.leaveRequest.findMany({
          where: {
            organizationId: orgId,
            ...(departmentId ? { employee: { departmentId } } : {}),
          },
          include: { leaveType: { select: { name: true } } },
          take: 1000,
        }),
        includePayroll
          ? prisma.payrollRun.findMany({
              where: { organizationId: orgId },
              include: { payrollPeriod: true },
              orderBy: { createdAt: 'desc' },
              take: 12,
            })
          : Promise.resolve([]),
      ]);

      const payload = {
        organization_id: orgId,
        employees: employees.map((e) => ({
          id: e.id,
          department: e.department?.name ?? 'Unassigned',
          status: e.status,
          joining_month: e.joiningDate.toISOString().slice(0, 7),
          offboarding_month: e.lastWorkingDate ? e.lastWorkingDate.toISOString().slice(0, 7) : null,
        })),
        attendance: attendance.map((a) => ({
          status: a.status,
          worked_minutes: a.workedMinutes,
          overtime_minutes: a.overtimeMinutes,
          late_minutes: a.lateMinutes,
        })),
        leaves: leaves.map((l) => ({
          leave_type: l.leaveType.name,
          days_count: Number(l.daysCount),
          status: l.status,
        })),
        payroll_runs: payrollRuns.map((r) => ({
          month_label: `${r.payrollPeriod.year}-${String(r.payrollPeriod.month).padStart(2, '0')}`,
          total_gross: Number(r.totalGross),
          total_deductions: Number(r.totalDeductions),
          total_net: Number(r.totalNet),
          employee_count: r.employeeCount,
        })),
      };

      const pyRes = await fetch(`${env.PYTHON_SERVICE_URL}/analytics/workforce`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-internal-token': env.INTERNAL_SERVICE_TOKEN,
        },
        body: JSON.stringify(payload),
      });

      if (!pyRes.ok) {
        throw new ServiceUnavailableError('Analytics service is currently unavailable.');
      }
      const data = await pyRes.json();
      res.json(data);
    } catch (err) {
      next(err);
    }
  }
);
