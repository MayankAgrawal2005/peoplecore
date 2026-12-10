import { Router, Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import { z } from 'zod';
import { CalcMode, ComponentType, PayrollStatus, Prisma, Role } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { env } from '../../config/env';
import { requireAuth, requirePermission, requireTenant } from '../../middleware/auth';
import { PERMISSIONS } from '../../security/permissions';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ServiceUnavailableError,
} from '../../utils/errors';
import { sha256Json } from '../../utils/crypto';
import { recordAudit } from '../../services/audit.service';

export const payrollRouter = Router();

payrollRouter.use(requireAuth, requireTenant);

// Salary Components
payrollRouter.get(
  '/components',
  requirePermission(PERMISSIONS.SALARY_READ_ALL),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const components = await prisma.salaryComponent.findMany({
        where: { organizationId: req.auth!.orgId! },
        include: { _count: { select: { structureItems: true } } },
        orderBy: [{ componentType: 'asc' }, { code: 'asc' }],
      });
      res.json({ components });
    } catch (err) {
      next(err);
    }
  }
);

const componentSchema = z.object({
  name: z.string().min(2).max(80),
  code: z.string().min(2).max(24),
  componentType: z.nativeEnum(ComponentType),
  calcMode: z.nativeEnum(CalcMode).default(CalcMode.FIXED),
  calcBase: z.string().max(32).optional().nullable(),
  defaultValue: z.number().min(0),
  description: z.string().max(400).optional().nullable(),
  frequency: z.enum(['RECURRING', 'ONE_TIME']).default('RECURRING'),
  isProratable: z.boolean().default(true),
  effectiveFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
  effectiveTo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
  isTaxableDemo: z.boolean().default(true),
  isActive: z.boolean().default(true),
});

payrollRouter.post(
  '/components',
  requirePermission(PERMISSIONS.SALARY_STRUCTURE_MANAGE),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const input = componentSchema.parse(req.body);
      const code = input.code.trim().toUpperCase();
      if (input.calcBase && input.calcBase.toUpperCase() === code) {
        throw new BadRequestError('A salary component cannot reference itself as calculation base.');
      }

      const component = await prisma.salaryComponent.create({
        data: {
          organizationId: req.auth!.orgId!,
          name: input.name.trim(),
          code,
          componentType: input.componentType,
          calcMode: input.calcMode,
          calcBase: input.calcBase ? input.calcBase.trim().toUpperCase() : null,
          defaultValue: input.defaultValue,
          description: input.description ?? null,
          frequency: input.frequency,
          isProratable: input.isProratable,
          effectiveFrom: input.effectiveFrom ? new Date(`${input.effectiveFrom}T00:00:00.000Z`) : null,
          effectiveTo: input.effectiveTo ? new Date(`${input.effectiveTo}T00:00:00.000Z`) : null,
          isTaxableDemo: input.isTaxableDemo,
          isActive: input.isActive,
        },
      });
      res.status(201).json({ component });
    } catch (err) {
      next(err);
    }
  }
);

payrollRouter.patch(
  '/components/:id',
  requirePermission(PERMISSIONS.SALARY_STRUCTURE_MANAGE),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const orgId = req.auth!.orgId!;
      const existing = await prisma.salaryComponent.findFirst({
        where: { id: String(req.params.id), organizationId: orgId },
      });
      if (!existing) throw new NotFoundError('Salary component not found');

      const input = componentSchema.partial().parse(req.body);
      const nextCode = input.code ? input.code.trim().toUpperCase() : existing.code;
      if (input.calcBase && input.calcBase.toUpperCase() === nextCode) {
        throw new BadRequestError('A salary component cannot reference itself as calculation base.');
      }

      const component = await prisma.salaryComponent.update({
        where: { id: existing.id },
        data: {
          ...(input.name ? { name: input.name.trim() } : {}),
          ...(input.code ? { code: nextCode } : {}),
          ...(input.componentType ? { componentType: input.componentType } : {}),
          ...(input.calcMode ? { calcMode: input.calcMode } : {}),
          ...(input.calcBase !== undefined ? { calcBase: input.calcBase ? input.calcBase.toUpperCase() : null } : {}),
          ...(input.defaultValue !== undefined ? { defaultValue: input.defaultValue } : {}),
          ...(input.description !== undefined ? { description: input.description } : {}),
          ...(input.frequency ? { frequency: input.frequency } : {}),
          ...(input.isProratable !== undefined ? { isProratable: input.isProratable } : {}),
          ...(input.effectiveFrom !== undefined
            ? { effectiveFrom: input.effectiveFrom ? new Date(`${input.effectiveFrom}T00:00:00.000Z`) : null }
            : {}),
          ...(input.effectiveTo !== undefined
            ? { effectiveTo: input.effectiveTo ? new Date(`${input.effectiveTo}T00:00:00.000Z`) : null }
            : {}),
          ...(input.isTaxableDemo !== undefined ? { isTaxableDemo: input.isTaxableDemo } : {}),
          ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        },
      });
      res.json({ component });
    } catch (err) {
      next(err);
    }
  }
);

payrollRouter.delete(
  '/components/:id',
  requirePermission(PERMISSIONS.SALARY_STRUCTURE_MANAGE),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const orgId = req.auth!.orgId!;
      const existing = await prisma.salaryComponent.findFirst({
        where: { id: String(req.params.id), organizationId: orgId },
        include: { _count: { select: { structureItems: true } } },
      });
      if (!existing) throw new NotFoundError('Salary component not found');
      if (existing._count.structureItems > 0) {
        throw new BadRequestError(
          `Cannot delete component "${existing.name}" because it is used in ${existing._count.structureItems} salary structure(s).`
        );
      }
      await prisma.salaryComponent.delete({ where: { id: existing.id } });
      res.json({ message: 'Salary component deleted.' });
    } catch (err) {
      next(err);
    }
  }
);

// Salary Structures
payrollRouter.get(
  '/structures',
  requirePermission(PERMISSIONS.SALARY_READ_ALL),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const structures = await prisma.salaryStructure.findMany({
        where: { organizationId: req.auth!.orgId! },
        include: {
          items: { include: { salaryComponent: true } },
          _count: { select: { employeeSalaries: true } },
        },
        orderBy: [{ name: 'asc' }, { version: 'desc' }],
      });
      res.json({ structures });
    } catch (err) {
      next(err);
    }
  }
);

const structureSchema = z.object({
  name: z.string().min(2).max(100),
  code: z.string().min(2).max(30).optional().nullable(),
  description: z.string().max(400).optional().nullable(),
  currency: z.string().min(3).max(10).default('INR'),
  payFrequency: z.string().default('MONTHLY'),
  departmentId: z.string().optional().nullable(),
  designationId: z.string().optional().nullable(),
  effectiveFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  effectiveTo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
  prorationMethod: z.enum(['CALENDAR_DAYS', 'WORKING_DAYS', 'FIXED_30']).default('CALENDAR_DAYS'),
  overtimeRule: z.string().max(200).optional().nullable(),
  isActive: z.boolean().default(true),
  items: z
    .array(
      z.object({
        salaryComponentId: z.string().min(1),
        amountOrPercent: z.number().min(0),
      })
    )
    .min(1),
});

payrollRouter.post(
  '/structures',
  requirePermission(PERMISSIONS.SALARY_STRUCTURE_MANAGE),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const orgId = req.auth!.orgId!;
      const input = structureSchema.parse(req.body);

      const latest = await prisma.salaryStructure.findFirst({
        where: { organizationId: orgId, name: input.name.trim() },
        orderBy: { version: 'desc' },
      });

      const structure = await prisma.salaryStructure.create({
        data: {
          organizationId: orgId,
          name: input.name.trim(),
          code: input.code ? input.code.trim().toUpperCase() : null,
          description: input.description ?? null,
          currency: input.currency,
          payFrequency: input.payFrequency,
          departmentId: input.departmentId || null,
          designationId: input.designationId || null,
          version: (latest?.version ?? 0) + 1,
          effectiveFrom: new Date(`${input.effectiveFrom}T00:00:00.000Z`),
          effectiveTo: input.effectiveTo ? new Date(`${input.effectiveTo}T00:00:00.000Z`) : null,
          prorationMethod: input.prorationMethod,
          overtimeRule: input.overtimeRule ?? null,
          isActive: input.isActive,
          items: {
            create: input.items.map((i) => ({
              salaryComponentId: i.salaryComponentId,
              amountOrPercent: i.amountOrPercent,
            })),
          },
        },
        include: {
          items: { include: { salaryComponent: true } },
          _count: { select: { employeeSalaries: true } },
        },
      });

      await recordAudit({
        organizationId: orgId,
        actorUserId: req.auth!.userId,
        actorRole: req.auth!.role,
        action: 'SALARY_STRUCTURE_CREATED',
        resourceType: 'SalaryStructure',
        resourceId: structure.id,
        requestId: req.requestId,
        ipAddress: req.ip,
      });

      res.status(201).json({ structure });
    } catch (err) {
      next(err);
    }
  }
);

payrollRouter.patch(
  '/structures/:id',
  requirePermission(PERMISSIONS.SALARY_STRUCTURE_MANAGE),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const orgId = req.auth!.orgId!;
      const existing = await prisma.salaryStructure.findFirst({
        where: { id: String(req.params.id), organizationId: orgId },
      });
      if (!existing) throw new NotFoundError('Salary structure not found');

      const input = structureSchema.partial().parse(req.body);
      const structure = await prisma.$transaction(async (tx) => {
        if (input.items) {
          await tx.salaryStructureItem.deleteMany({ where: { salaryStructureId: existing.id } });
          await tx.salaryStructureItem.createMany({
            data: input.items.map((i) => ({
              salaryStructureId: existing.id,
              salaryComponentId: i.salaryComponentId,
              amountOrPercent: i.amountOrPercent,
            })),
          });
        }
        return tx.salaryStructure.update({
          where: { id: existing.id },
          data: {
            ...(input.name ? { name: input.name.trim() } : {}),
            ...(input.code !== undefined ? { code: input.code ? input.code.trim().toUpperCase() : null } : {}),
            ...(input.description !== undefined ? { description: input.description } : {}),
            ...(input.currency ? { currency: input.currency } : {}),
            ...(input.payFrequency ? { payFrequency: input.payFrequency } : {}),
            ...(input.departmentId !== undefined ? { departmentId: input.departmentId || null } : {}),
            ...(input.designationId !== undefined ? { designationId: input.designationId || null } : {}),
            ...(input.effectiveFrom ? { effectiveFrom: new Date(`${input.effectiveFrom}T00:00:00.000Z`) } : {}),
            ...(input.effectiveTo !== undefined
              ? { effectiveTo: input.effectiveTo ? new Date(`${input.effectiveTo}T00:00:00.000Z`) : null }
              : {}),
            ...(input.prorationMethod ? { prorationMethod: input.prorationMethod } : {}),
            ...(input.overtimeRule !== undefined ? { overtimeRule: input.overtimeRule } : {}),
            ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
          },
          include: {
            items: { include: { salaryComponent: true } },
            _count: { select: { employeeSalaries: true } },
          },
        });
      });
      res.json({ structure });
    } catch (err) {
      next(err);
    }
  }
);

payrollRouter.delete(
  '/structures/:id',
  requirePermission(PERMISSIONS.SALARY_STRUCTURE_MANAGE),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const orgId = req.auth!.orgId!;
      const existing = await prisma.salaryStructure.findFirst({
        where: { id: String(req.params.id), organizationId: orgId },
        include: { _count: { select: { employeeSalaries: true } } },
      });
      if (!existing) throw new NotFoundError('Salary structure not found');
      if (existing._count.employeeSalaries > 0) {
        throw new BadRequestError(
          `Cannot delete structure "${existing.name}" because it is assigned to ${existing._count.employeeSalaries} employee(s).`
        );
      }
      await prisma.salaryStructure.delete({ where: { id: existing.id } });
      res.json({ message: 'Salary structure deleted.' });
    } catch (err) {
      next(err);
    }
  }
);

payrollRouter.get(
  '/assignments',
  requirePermission(PERMISSIONS.SALARY_READ_ALL),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const assignments = await prisma.employeeSalaryStructure.findMany({
        where: { organizationId: req.auth!.orgId! },
        include: {
          employee: {
            select: {
              id: true,
              fullName: true,
              employeeCode: true,
              department: { select: { name: true } },
              designation: { select: { title: true } },
            },
          },
          salaryStructure: {
            include: { items: { include: { salaryComponent: true } } },
          },
        },
        orderBy: [{ effectiveFrom: 'desc' }, { createdAt: 'desc' }],
      });
      res.json({ assignments });
    } catch (err) {
      next(err);
    }
  }
);

payrollRouter.post(
  '/structures/assign',
  requirePermission(PERMISSIONS.SALARY_STRUCTURE_MANAGE),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const orgId = req.auth!.orgId!;
      const input = z
        .object({
          employeeId: z.string().min(1),
          salaryStructureId: z.string().min(1),
          monthlyCtc: z.number().positive().optional(),
          effectiveFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
          effectiveTo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
          revisionReason: z.string().max(300).optional().nullable(),
          overridesJson: z.record(z.number().min(0)).optional().nullable(),
        })
        .parse(req.body);

      const structure = await prisma.salaryStructure.findFirst({
        where: { id: input.salaryStructureId, organizationId: orgId },
        include: { items: { include: { salaryComponent: true } } },
      });
      if (!structure) throw new NotFoundError('Salary structure not found');

      // Compute monthly gross from structure items if monthlyCtc is omitted
      let computedGross = input.monthlyCtc ?? 0;
      if (!input.monthlyCtc) {
        const basicItem = structure.items.find((i) => i.salaryComponent.code === 'BASIC');
        const basicAmt = basicItem ? Number(input.overridesJson?.['BASIC'] ?? basicItem.amountOrPercent) : 0;
        for (const item of structure.items) {
          if (item.salaryComponent.componentType !== 'EARNING') continue;
          const val = Number(input.overridesJson?.[item.salaryComponent.code] ?? item.amountOrPercent);
          if (item.salaryComponent.calcMode === 'FIXED') computedGross += val;
          else if (item.salaryComponent.calcMode === 'PERCENT_OF_BASIC') computedGross += (basicAmt * val) / 100;
        }
      }

      const effFrom = new Date(`${input.effectiveFrom}T00:00:00.000Z`);
      const assigned = await prisma.$transaction(async (tx) => {
        await tx.employeeSalaryStructure.updateMany({
          where: { organizationId: orgId, employeeId: input.employeeId, effectiveTo: null },
          data: { effectiveTo: effFrom, isActive: false },
        });
        return tx.employeeSalaryStructure.create({
          data: {
            organizationId: orgId,
            employeeId: input.employeeId,
            salaryStructureId: input.salaryStructureId,
            monthlyCtc: Math.max(1, computedGross),
            overridesJson: input.overridesJson ?? Prisma.JsonNull,
            revisionReason: input.revisionReason ?? null,
            effectiveFrom: effFrom,
            effectiveTo: input.effectiveTo ? new Date(`${input.effectiveTo}T00:00:00.000Z`) : null,
            isActive: true,
          },
          include: {
            employee: { select: { id: true, fullName: true, employeeCode: true } },
            salaryStructure: true,
          },
        });
      });

      res.status(201).json({ assignment: assigned });
    } catch (err) {
      next(err);
    }
  }
);

payrollRouter.delete(
  '/assignments/:id',
  requirePermission(PERMISSIONS.SALARY_STRUCTURE_MANAGE),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const orgId = req.auth!.orgId!;
      const existing = await prisma.employeeSalaryStructure.findFirst({
        where: { id: String(req.params.id), organizationId: orgId },
      });
      if (!existing) throw new NotFoundError('Salary assignment not found');
      await prisma.employeeSalaryStructure.delete({ where: { id: existing.id } });
      res.json({ message: 'Salary assignment deleted.' });
    } catch (err) {
      next(err);
    }
  }
);

// Payroll Periods
payrollRouter.get(
  '/periods',
  requirePermission(PERMISSIONS.ANALYTICS_PAYROLL_READ),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const periods = await prisma.payrollPeriod.findMany({
        where: { organizationId: req.auth!.orgId! },
        include: { runs: { select: { id: true, status: true, totalGross: true, totalNet: true, exceptionCount: true } } },
        orderBy: [{ year: 'desc' }, { month: 'desc' }],
      });
      res.json({ periods });
    } catch (err) {
      next(err);
    }
  }
);

payrollRouter.post(
  '/periods',
  requirePermission(PERMISSIONS.PAYROLL_PREPARE),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const orgId = req.auth!.orgId!;
      const input = z
        .object({
          name: z.string().min(2).max(100).optional(),
          year: z.number().int().min(2020).max(2100),
          month: z.number().int().min(1).max(12),
          startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
          endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
          cutoffDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
          payDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
          prorationMethod: z.enum(['CALENDAR_DAYS', 'WORKING_DAYS', 'FIXED_30']).default('CALENDAR_DAYS'),
          notes: z.string().max(400).optional().nullable(),
        })
        .parse(req.body);

      const start = input.startDate
        ? new Date(`${input.startDate}T00:00:00.000Z`)
        : new Date(Date.UTC(input.year, input.month - 1, 1));
      const end = input.endDate
        ? new Date(`${input.endDate}T00:00:00.000Z`)
        : new Date(Date.UTC(input.year, input.month, 0));

      const period = await prisma.payrollPeriod.upsert({
        where: { organizationId_year_month: { organizationId: orgId, year: input.year, month: input.month } },
        create: {
          organizationId: orgId,
          name: input.name || `${input.year}-${String(input.month).padStart(2, '0')}`,
          year: input.year,
          month: input.month,
          startDate: start,
          endDate: end,
          cutoffDate: input.cutoffDate ? new Date(`${input.cutoffDate}T00:00:00.000Z`) : null,
          payDate: input.payDate ? new Date(`${input.payDate}T00:00:00.000Z`) : null,
          prorationMethod: input.prorationMethod,
          notes: input.notes ?? null,
        },
        update: {
          name: input.name || `${input.year}-${String(input.month).padStart(2, '0')}`,
          cutoffDate: input.cutoffDate ? new Date(`${input.cutoffDate}T00:00:00.000Z`) : null,
          payDate: input.payDate ? new Date(`${input.payDate}T00:00:00.000Z`) : null,
          prorationMethod: input.prorationMethod,
          notes: input.notes ?? null,
        },
      });
      res.status(201).json({ period });
    } catch (err) {
      next(err);
    }
  }
);

payrollRouter.delete(
  '/periods/:id',
  requirePermission(PERMISSIONS.PAYROLL_PREPARE),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const orgId = req.auth!.orgId!;
      const period = await prisma.payrollPeriod.findFirst({
        where: { id: String(req.params.id), organizationId: orgId },
        include: { _count: { select: { runs: true } } },
      });
      if (!period) throw new NotFoundError('Payroll period not found');
      if (period._count.runs > 0 || period.status !== PayrollStatus.DRAFT) {
        throw new BadRequestError('Cannot delete a payroll period that already has payroll runs.');
      }
      await prisma.payrollPeriod.delete({ where: { id: period.id } });
      res.json({ message: 'Payroll period deleted.' });
    } catch (err) {
      next(err);
    }
  }
);

// Payroll Overview & Exceptions
payrollRouter.get(
  '/overview',
  requirePermission(PERMISSIONS.ANALYTICS_PAYROLL_READ),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const orgId = req.auth!.orgId!;
      const [employees, periods, runs, payslipsCount, pendingCorrections] = await Promise.all([
        prisma.employee.findMany({
          where: { organizationId: orgId, status: { in: ['ACTIVE', 'ON_NOTICE', 'ONBOARDING'] } },
          select: {
            id: true,
            status: true,
            salaryStructures: { where: { effectiveTo: null }, select: { monthlyCtc: true } },
          },
        }),
        prisma.payrollPeriod.findMany({
          where: { organizationId: orgId },
          orderBy: [{ year: 'desc' }, { month: 'desc' }],
          take: 1,
        }),
        prisma.payrollRun.findMany({
          where: { organizationId: orgId },
          include: { payrollPeriod: true },
          orderBy: { createdAt: 'desc' },
          take: 6,
        }),
        prisma.payslip.count({ where: { organizationId: orgId, isPublished: true } }),
        prisma.attendanceCorrection.count({ where: { organizationId: orgId, status: 'PENDING' } }),
      ]);

      const withSalary = employees.filter((e) => e.salaryStructures.length > 0);
      const withoutSalary = employees.filter((e) => e.salaryStructures.length === 0);
      const estimatedMonthly = withSalary.reduce((sum, e) => sum + Number(e.salaryStructures[0].monthlyCtc), 0);
      const latestRun = runs[0] || null;
      const pendingApprovals = runs.filter((r) => r.status === PayrollStatus.UNDER_REVIEW).length;

      res.json({
        totalEligibleEmployees: employees.length,
        employeesWithSalary: withSalary.length,
        employeesMissingSalary: withoutSalary.length,
        estimatedMonthlyPayroll: estimatedMonthly,
        currentPeriod: periods[0] || null,
        latestRun,
        pendingApprovals,
        unresolvedExceptions: withoutSalary.length + pendingCorrections + (latestRun?.exceptionCount ?? 0),
        publishedPayslips: payslipsCount,
        recentRuns: runs,
      });
    } catch (err) {
      next(err);
    }
  }
);

payrollRouter.get(
  '/exceptions',
  requirePermission(PERMISSIONS.ANALYTICS_PAYROLL_READ),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const orgId = req.auth!.orgId!;
      const [employees, pendingCorrections, runEntries] = await Promise.all([
        prisma.employee.findMany({
          where: { organizationId: orgId, status: { in: ['ACTIVE', 'ON_NOTICE', 'ONBOARDING'] } },
          include: {
            salaryStructures: { where: { effectiveTo: null } },
            shiftAssignments: { where: { effectiveTo: null } },
          },
        }),
        prisma.attendanceCorrection.findMany({
          where: { organizationId: orgId, status: 'PENDING' },
          include: { employee: { select: { id: true, fullName: true, employeeCode: true } }, attendanceRecord: true },
        }),
        prisma.payrollEntry.findMany({
          where: { hasException: true, payrollRun: { organizationId: orgId } },
          include: {
            employee: { select: { id: true, fullName: true, employeeCode: true } },
            payrollRun: { include: { payrollPeriod: true } },
          },
        }),
      ]);

      const exceptions: Array<{
        id: string;
        employeeId: string;
        employeeName: string;
        employeeCode: string;
        type: string;
        severity: 'BLOCKING' | 'WARNING';
        description: string;
        recommendedAction: string;
        status: 'OPEN' | 'RESOLVED';
      }> = [];

      for (const emp of employees) {
        if (emp.salaryStructures.length === 0) {
          exceptions.push({
            id: `missing-sal-${emp.id}`,
            employeeId: emp.id,
            employeeName: emp.fullName,
            employeeCode: emp.employeeCode,
            type: 'MISSING_SALARY_ASSIGNMENT',
            severity: emp.status === 'ACTIVE' ? 'BLOCKING' : 'WARNING',
            description: `${emp.fullName} does not have an active salary structure assignment.`,
            recommendedAction: 'Assign a salary structure under Employee Salary Assignments.',
            status: 'OPEN',
          });
        }
        if (emp.shiftAssignments.length === 0) {
          exceptions.push({
            id: `missing-shift-${emp.id}`,
            employeeId: emp.id,
            employeeName: emp.fullName,
            employeeCode: emp.employeeCode,
            type: 'MISSING_SHIFT_ASSIGNMENT',
            severity: 'WARNING',
            description: `${emp.fullName} has no active shift assignment.`,
            recommendedAction: 'Assign a working shift in Employee Directory.',
            status: 'OPEN',
          });
        }
      }

      for (const corr of pendingCorrections) {
        exceptions.push({
          id: `corr-${corr.id}`,
          employeeId: corr.employeeId,
          employeeName: corr.employee.fullName,
          employeeCode: corr.employee.employeeCode,
          type: 'PENDING_ATTENDANCE_CORRECTION',
          severity: 'WARNING',
          description: `Attendance correction is still pending for ${corr.attendanceRecord.shiftDate.toISOString().slice(0, 10)}.`,
          recommendedAction: 'Approve or reject the attendance correction before finalizing payroll.',
          status: 'OPEN',
        });
      }

      for (const entry of runEntries) {
        exceptions.push({
          id: `entry-${entry.id}`,
          employeeId: entry.employeeId,
          employeeName: entry.employee.fullName,
          employeeCode: entry.employee.employeeCode,
          type: 'CALCULATION_EXCEPTION',
          severity: 'BLOCKING',
          description: entry.exceptionReason || 'Payroll calculation exception detected.',
          recommendedAction: 'Review deductions or attendance inputs and recalculate.',
          status: 'OPEN',
        });
      }

      res.json({ exceptions });
    } catch (err) {
      next(err);
    }
  }
);

// Payroll Periods & Runs
payrollRouter.get(
  '/runs',
  requirePermission(PERMISSIONS.ANALYTICS_PAYROLL_READ),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const runs = await prisma.payrollRun.findMany({
        where: { organizationId: req.auth!.orgId! },
        include: {
          payrollPeriod: true,
          _count: { select: { entries: true, payslips: true, bankExports: true } },
        },
        orderBy: { createdAt: 'desc' },
      });
      res.json({ runs });
    } catch (err) {
      next(err);
    }
  }
);

payrollRouter.get(
  '/runs/:id',
  requirePermission(PERMISSIONS.ANALYTICS_PAYROLL_READ),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const run = await prisma.payrollRun.findFirst({
        where: { id: String(req.params.id), organizationId: req.auth!.orgId! },
        include: {
          payrollPeriod: true,
          entries: {
            include: {
              employee: { select: { id: true, employeeCode: true, fullName: true } },
              components: true,
            },
          },
          approvals: true,
          adjustments: true,
          bankExports: {
            select: {
              id: true,
              exportReference: true,
              recordCount: true,
              totalAmount: true,
              checksum: true,
              createdAt: true,
            },
          },
        },
      });
      if (!run) throw new NotFoundError('Payroll run not found');
      res.json({ run });
    } catch (err) {
      next(err);
    }
  }
);

payrollRouter.post(
  '/runs',
  requirePermission(PERMISSIONS.PAYROLL_PREPARE),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const orgId = req.auth!.orgId!;
      const input = z
        .object({
          year: z.number().int().min(2020).max(2100),
          month: z.number().int().min(1).max(12),
          idempotencyKey: z.string().min(4).max(120).optional(),
        })
        .parse(req.body);

      const idempKey = input.idempotencyKey || `payroll-${orgId}-${input.year}-${input.month}`;

      const existingByKey = await prisma.payrollRun.findUnique({
        where: { organizationId_idempotencyKey: { organizationId: orgId, idempotencyKey: idempKey } },
        include: { payrollPeriod: true },
      });
      if (existingByKey) {
        return res.status(200).json({ run: existingByKey, idempotentReplay: true });
      }

      const startDate = new Date(Date.UTC(input.year, input.month - 1, 1));
      const endDate = new Date(Date.UTC(input.year, input.month, 0));

      const run = await prisma.$transaction(async (tx) => {
        const period = await tx.payrollPeriod.upsert({
          where: { organizationId_year_month: { organizationId: orgId, year: input.year, month: input.month } },
          create: { organizationId: orgId, year: input.year, month: input.month, startDate, endDate },
          update: {},
        });

        const existingRun = await tx.payrollRun.findUnique({
          where: { organizationId_payrollPeriodId: { organizationId: orgId, payrollPeriodId: period.id } },
        });
        if (existingRun) {
          throw new ConflictError('Payroll for this period has already been processed.');
        }

        return tx.payrollRun.create({
          data: {
            organizationId: orgId,
            payrollPeriodId: period.id,
            status: PayrollStatus.DRAFT,
            idempotencyKey: idempKey,
            preparedBy: req.auth!.userId,
          },
          include: { payrollPeriod: true },
        });
      });

      res.status(201).json({ run });
    } catch (err) {
      next(err);
    }
  }
);

payrollRouter.post(
  '/runs/:id/calculate',
  requirePermission(PERMISSIONS.PAYROLL_PREPARE),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const orgId = req.auth!.orgId!;
      const run = await prisma.payrollRun.findFirst({
        where: { id: String(req.params.id), organizationId: orgId },
        include: { payrollPeriod: true, adjustments: true },
      });
      if (!run) throw new NotFoundError('Payroll run not found');

      if (run.status !== PayrollStatus.DRAFT && run.status !== PayrollStatus.FAILED && run.status !== PayrollStatus.CALCULATED) {
        throw new BadRequestError(`Payroll run in status ${run.status} cannot be recalculated.`);
      }

      // Atomic lock claim to prevent concurrent calculation
      const claimed = await prisma.payrollRun.updateMany({
        where: { id: run.id, status: run.status },
        data: { status: PayrollStatus.VALIDATING },
      });
      if (claimed.count === 0) {
        throw new ConflictError('Payroll calculation is already in progress.');
      }

      const period = run.payrollPeriod;
      const totalPeriodDays = new Date(Date.UTC(period.year, period.month, 0)).getUTCDate();
      const settings = await prisma.organizationSettings.findUnique({ where: { organizationId: orgId } });
      const overtimeMultiplier = Number(settings?.overtimeMultiplier ?? 1.5);

      const employees = await prisma.employee.findMany({
        where: { organizationId: orgId, status: { in: ['ACTIVE', 'ON_NOTICE', 'ONBOARDING'] } },
        include: {
          salaryStructures: {
            where: {
              effectiveFrom: { lte: period.endDate },
              OR: [{ effectiveTo: null }, { effectiveTo: { gte: period.startDate } }],
            },
            include: {
              salaryStructure: {
                include: { items: { include: { salaryComponent: true } } },
              },
            },
            orderBy: { effectiveFrom: 'desc' },
            take: 1,
          },
          attendanceRecords: {
            where: { shiftDate: { gte: period.startDate, lte: period.endDate } },
          },
          leaveRequests: {
            where: {
              status: 'APPROVED',
              startDate: { lte: period.endDate },
              endDate: { gte: period.startDate },
            },
            include: { leaveType: true },
          },
        },
      });

      const MS_PER_DAY = 86400000;
      const batchEmployees = employees
        .filter((e) => e.salaryStructures.length > 0)
        .map((e) => {
          const sal = e.salaryStructures[0];
          const overrides = (sal.overridesJson as Record<string, number> | null) || {};
          const startTs = Math.max(period.startDate.getTime(), e.joiningDate.getTime(), sal.effectiveFrom.getTime());
          const endTs = Math.min(period.endDate.getTime(), e.lastWorkingDate ? e.lastWorkingDate.getTime() : period.endDate.getTime());
          const empEligibleDays = Math.max(0, Math.floor((endTs - startTs) / MS_PER_DAY) + 1);
          if (empEligibleDays === 0) return null;

          const unpaidLeaveDays = e.leaveRequests
            .filter((lr) => !lr.leaveType.isPaid)
            .reduce((acc, lr) => acc + Number(lr.daysCount), 0);
          const overtimeMinutes = e.attendanceRecords.reduce((acc, ar) => acc + ar.overtimeMinutes, 0);
          const overtimeHours = Math.round((overtimeMinutes / 60) * 100) / 100;
          const empAdjustments = run.adjustments
            .filter((a) => a.employeeId === e.id)
            .map((a) => ({
              code: a.code,
              name: a.description,
              component_type: a.componentType,
              calc_mode: 'FIXED',
              amount_or_percent: a.amount.toString(),
            }));

          return {
            employee_id: e.id,
            employee_code: e.employeeCode,
            full_name: e.fullName,
            monthly_ctc: sal.monthlyCtc.toString(),
            eligible_days: empEligibleDays.toString(),
            total_period_days: totalPeriodDays.toString(),
            unpaid_leave_days: unpaidLeaveDays.toString(),
            overtime_hours: overtimeHours.toString(),
            overtime_multiplier: overtimeMultiplier.toString(),
            components: sal.salaryStructure.items.map((i) => ({
              code: i.salaryComponent.code,
              name: i.salaryComponent.name,
              component_type: i.salaryComponent.componentType,
              calc_mode: i.salaryComponent.calcMode,
              amount_or_percent: String(overrides[i.salaryComponent.code] ?? i.amountOrPercent),
            })),
            adjustments: empAdjustments,
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);

      if (batchEmployees.length === 0) {
        await prisma.payrollRun.update({
          where: { id: run.id },
          data: { status: PayrollStatus.DRAFT },
        });
        throw new BadRequestError(
          'No eligible employees with active salary assignments found for this payroll period.'
        );
      }

      const inputHash = sha256Json({ period: { year: period.year, month: period.month }, batchEmployees });
      if (run.status === PayrollStatus.CALCULATED && run.inputHash === inputHash) {
        await prisma.payrollRun.update({ where: { id: run.id }, data: { status: PayrollStatus.CALCULATED } });
        const existing = await prisma.payrollRun.findUnique({
          where: { id: run.id },
          include: { entries: { include: { components: true } } },
        });
        return res.json({ run: existing, idempotentReplay: true });
      }

      await prisma.payrollRun.update({
        where: { id: run.id },
        data: { status: PayrollStatus.CALCULATING },
      });

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 15000);
      let pyData: {
        engine_version: string;
        total_gross: string;
        total_deductions: string;
        total_net: string;
        employee_count: number;
        exception_count: number;
        entries: Array<{
          employee_id: string;
          eligible_days: string;
          payable_days: string;
          unpaid_leave_days: string;
          overtime_hours: string;
          gross_earnings: string;
          total_deductions: string;
          net_payable: string;
          has_exception: boolean;
          exception_reason: string | null;
          components: Array<{
            code: string;
            name: string;
            component_type: ComponentType;
            amount: string;
          }>;
        }>;
      };

      try {
        const pyRes = await fetch(`${env.PYTHON_SERVICE_URL}/payroll/calculate`, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-internal-token': env.INTERNAL_SERVICE_TOKEN,
          },
          body: JSON.stringify({
            organization_id: orgId,
            payroll_run_id: run.id,
            year: period.year,
            month: period.month,
            employees: batchEmployees,
          }),
          signal: controller.signal,
        });
        clearTimeout(timer);
        if (!pyRes.ok) {
          throw new Error(`Python payroll engine returned HTTP ${pyRes.status}`);
        }
        pyData = (await pyRes.json()) as typeof pyData;
      } catch (err) {
        clearTimeout(timer);
        await prisma.payrollRun.update({
          where: { id: run.id },
          data: {
            status: PayrollStatus.FAILED,
            failureReason: err instanceof Error ? err.message : 'Python calculation error',
          },
        });
        throw new ServiceUnavailableError('Payroll calculation engine is unavailable. Safe recovery state preserved.');
      }

      const outputHash = sha256Json(pyData);

      const updatedRun = await prisma.$transaction(async (tx) => {
        await tx.payrollEntry.deleteMany({ where: { payrollRunId: run.id } });
        await tx.payrollInputSnapshot.deleteMany({ where: { payrollRunId: run.id } });

        for (const empInput of batchEmployees) {
          await tx.payrollInputSnapshot.create({
            data: {
              payrollRunId: run.id,
              employeeId: empInput.employee_id,
              snapshotJson: empInput as unknown as Prisma.InputJsonValue,
              snapshotHash: sha256Json(empInput),
            },
          });
        }

        for (const entry of pyData.entries) {
          await tx.payrollEntry.create({
            data: {
              payrollRunId: run.id,
              employeeId: entry.employee_id,
              eligibleDays: entry.eligible_days,
              payableDays: entry.payable_days,
              unpaidLeaveDays: entry.unpaid_leave_days,
              overtimeHours: entry.overtime_hours,
              grossEarnings: entry.gross_earnings,
              totalDeductions: entry.total_deductions,
              netPayable: entry.net_payable,
              hasException: entry.has_exception,
              exceptionReason: entry.exception_reason,
              components: {
                create: entry.components.map((c) => ({
                  code: c.code,
                  name: c.name,
                  componentType: c.component_type,
                  amount: c.amount,
                })),
              },
            },
          });
        }

        const revCount = await tx.payrollRunRevision.count({ where: { payrollRunId: run.id } });
        await tx.payrollRunRevision.create({
          data: {
            payrollRunId: run.id,
            revisionNo: revCount + 1,
            inputHash,
            outputHash,
            summaryJson: {
              totalGross: pyData.total_gross,
              totalDeductions: pyData.total_deductions,
              totalNet: pyData.total_net,
              employeeCount: pyData.employee_count,
              exceptionCount: pyData.exception_count,
            },
            createdBy: req.auth!.userId,
          },
        });

        return tx.payrollRun.update({
          where: { id: run.id },
          data: {
            status: PayrollStatus.CALCULATED,
            engineVersion: pyData.engine_version,
            inputHash,
            outputHash,
            totalGross: pyData.total_gross,
            totalDeductions: pyData.total_deductions,
            totalNet: pyData.total_net,
            employeeCount: pyData.employee_count,
            exceptionCount: pyData.exception_count,
            failureReason: null,
          },
          include: { entries: { include: { components: true } } },
        });
      });

      await recordAudit({
        organizationId: orgId,
        actorUserId: req.auth!.userId,
        actorRole: req.auth!.role,
        action: 'PAYROLL_CALCULATED',
        resourceType: 'PayrollRun',
        resourceId: run.id,
        requestId: req.requestId,
        ipAddress: req.ip,
        afterState: {
          employeeCount: updatedRun.employeeCount,
          totalNet: updatedRun.totalNet.toString(),
          inputHash,
        },
      });

      res.json({ run: updatedRun });
    } catch (err) {
      next(err);
    }
  }
);

payrollRouter.post(
  '/runs/:id/submit-review',
  requirePermission(PERMISSIONS.PAYROLL_PREPARE),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const orgId = req.auth!.orgId!;
      const run = await prisma.payrollRun.findFirst({
        where: { id: String(req.params.id), organizationId: orgId },
        include: { payrollPeriod: true, entries: { select: { employeeId: true } } },
      });
      if (!run) throw new NotFoundError('Payroll run not found');
      if (run.status !== PayrollStatus.CALCULATED) {
        throw new BadRequestError('Only calculated payroll runs can be submitted for approval.');
      }
      if (run.employeeCount <= 0) {
        throw new BadRequestError('An empty payroll run with zero employees cannot be submitted for approval.');
      }
      if (run.exceptionCount > 0) {
        throw new BadRequestError('Resolve all payroll exceptions before submitting for approval.');
      }

      const includedIds = run.entries.map((e) => e.employeeId);
      const pendingCorrections = await prisma.attendanceCorrection.count({
        where: {
          organizationId: orgId,
          employeeId: { in: includedIds },
          status: 'PENDING',
          attendanceRecord: {
            shiftDate: { gte: run.payrollPeriod.startDate, lte: run.payrollPeriod.endDate },
          },
        },
      });
      if (pendingCorrections > 0) {
        throw new BadRequestError(
          `Cannot submit payroll: ${pendingCorrections} pending attendance correction(s) exist for included employees in this period.`
        );
      }

      const activeMissingSalary = await prisma.employee.findMany({
        where: {
          organizationId: orgId,
          status: 'ACTIVE',
          salaryStructures: { none: { effectiveTo: null } },
        },
        select: { fullName: true },
      });
      if (activeMissingSalary.length > 0) {
        throw new BadRequestError(
          `Cannot submit payroll: ${activeMissingSalary.length} active employee(s) are missing salary assignments (${activeMissingSalary.map((e) => e.fullName).join(', ')}).`
        );
      }

      const updated = await prisma.payrollRun.update({
        where: { id: run.id },
        data: { status: PayrollStatus.UNDER_REVIEW },
      });
      res.json({ run: updated });
    } catch (err) {
      next(err);
    }
  }
);

payrollRouter.post(
  '/runs/:id/approve',
  requirePermission(PERMISSIONS.PAYROLL_APPROVE),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const orgId = req.auth!.orgId!;
      const { decision, comment } = z
        .object({
          decision: z.enum(['APPROVED', 'REJECTED']),
          comment: z.string().max(500).optional(),
        })
        .parse(req.body);

      const trimmedComment = comment?.trim();
      if (decision === 'REJECTED' && (!trimmedComment || trimmedComment.length < 3)) {
        throw new BadRequestError('A rejection reason of at least 3 characters is required.');
      }

      const run = await prisma.payrollRun.findFirst({
        where: { id: String(req.params.id), organizationId: orgId },
      });
      if (!run) throw new NotFoundError('Payroll run not found');
      if (run.status !== PayrollStatus.UNDER_REVIEW) {
        throw new BadRequestError('Payroll run must be UNDER_REVIEW to be approved or rejected.');
      }
      if (run.preparedBy === req.auth!.userId) {
        throw new ForbiddenError('Separation of duties: a payroll preparer cannot approve their own payroll run.');
      }
      if (decision === 'APPROVED' && run.exceptionCount > 0) {
        throw new BadRequestError(
          'Cannot approve payroll run with unresolved exceptions. Reject to DRAFT and resolve exceptions first.'
        );
      }

      const nextStatus = decision === 'APPROVED' ? PayrollStatus.APPROVED : PayrollStatus.DRAFT;
      const updated = await prisma.$transaction(async (tx) => {
        const claimed = await tx.payrollRun.updateMany({
          where: { id: run.id, status: PayrollStatus.UNDER_REVIEW },
          data: {
            status: nextStatus,
            ...(decision === 'APPROVED'
              ? { approvedBy: req.auth!.userId, approvedAt: new Date() }
              : {}),
          },
        });
        if (claimed.count === 0) {
          throw new ConflictError('Payroll run has already been processed.');
        }

        await tx.payrollApproval.create({
          data: {
            payrollRunId: run.id,
            approverUserId: req.auth!.userId,
            decision,
            comment: trimmedComment ?? null,
          },
        });

        return tx.payrollRun.findUniqueOrThrow({ where: { id: run.id } });
      });

      await recordAudit({
        organizationId: orgId,
        actorUserId: req.auth!.userId,
        actorRole: req.auth!.role,
        action: `PAYROLL_${decision}`,
        resourceType: 'PayrollRun',
        resourceId: run.id,
        requestId: req.requestId,
        ipAddress: req.ip,
      });

      res.json({ run: updated });
    } catch (err) {
      next(err);
    }
  }
);

payrollRouter.post(
  '/runs/:id/publish',
  requirePermission(PERMISSIONS.PAYROLL_PUBLISH),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const orgId = req.auth!.orgId!;
      const run = await prisma.payrollRun.findFirst({
        where: { id: String(req.params.id), organizationId: orgId },
        include: {
          payrollPeriod: true,
          entries: {
            include: {
              employee: {
                include: { department: true, designation: true },
              },
              components: true,
            },
          },
        },
      });
      if (!run) throw new NotFoundError('Payroll run not found');
      if (run.status !== PayrollStatus.APPROVED) {
        throw new BadRequestError('Payroll run must be APPROVED before publishing payslips.');
      }
      if (run.exceptionCount > 0) {
        throw new BadRequestError('Cannot publish payslips for a payroll run with unresolved exceptions.');
      }

      const org = await prisma.organization.findUniqueOrThrow({ where: { id: orgId } });

      const updated = await prisma.$transaction(async (tx) => {
        const claimed = await tx.payrollRun.updateMany({
          where: { id: run.id, status: PayrollStatus.APPROVED },
          data: { status: PayrollStatus.PUBLISHED, publishedAt: new Date() },
        });
        if (claimed.count === 0) {
          throw new ConflictError('Payroll run has already been published or is no longer APPROVED.');
        }

        for (const entry of run.entries) {
          const refCode = `PS-${run.payrollPeriod.year}${String(run.payrollPeriod.month).padStart(2, '0')}-${entry.employee.employeeCode}`;
          await tx.payslip.upsert({
            where: {
              organizationId_payrollRunId_employeeId: {
                organizationId: orgId,
                payrollRunId: run.id,
                employeeId: entry.employeeId,
              },
            },
            create: {
              organizationId: orgId,
              payrollRunId: run.id,
              payrollEntryId: entry.id,
              employeeId: entry.employeeId,
              referenceCode: refCode,
              year: run.payrollPeriod.year,
              month: run.payrollPeriod.month,
              grossEarnings: entry.grossEarnings,
              totalDeductions: entry.totalDeductions,
              netPayable: entry.netPayable,
              isPublished: true,
              publishedAt: new Date(),
              snapshotJson: {
                organizationName: org.name,
                employeeName: entry.employee.fullName,
                employeeCode: entry.employee.employeeCode,
                department: entry.employee.department?.name ?? 'General',
                designation: entry.employee.designation?.title ?? 'Staff',
                year: run.payrollPeriod.year,
                month: run.payrollPeriod.month,
                payableDays: entry.payableDays.toString(),
                eligibleDays: entry.eligibleDays.toString(),
                grossEarnings: entry.grossEarnings.toString(),
                totalDeductions: entry.totalDeductions.toString(),
                netPayable: entry.netPayable.toString(),
                components: entry.components.map((c) => ({
                  code: c.code,
                  name: c.name,
                  type: c.componentType,
                  amount: c.amount.toString(),
                })),
              },
            },
            update: { isPublished: true, publishedAt: new Date() },
          });
        }

        // Lock attendance records for the period
        await tx.attendanceRecord.updateMany({
          where: {
            organizationId: orgId,
            shiftDate: { gte: run.payrollPeriod.startDate, lte: run.payrollPeriod.endDate },
          },
          data: { isLockedByPayroll: true },
        });

        return tx.payrollRun.findUniqueOrThrow({ where: { id: run.id } });
      });

      await recordAudit({
        organizationId: orgId,
        actorUserId: req.auth!.userId,
        actorRole: req.auth!.role,
        action: 'PAYROLL_PUBLISHED',
        resourceType: 'PayrollRun',
        resourceId: run.id,
        requestId: req.requestId,
        ipAddress: req.ip,
      });

      res.json({ run: updated });
    } catch (err) {
      next(err);
    }
  }
);

payrollRouter.post(
  '/runs/:id/export-bank-file',
  requirePermission(PERMISSIONS.PAYROLL_PUBLISH),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const orgId = req.auth!.orgId!;
      const run = await prisma.payrollRun.findFirst({
        where: { id: String(req.params.id), organizationId: orgId },
        include: {
          payrollPeriod: true,
          entries: { include: { employee: true } },
        },
      });
      if (!run) throw new NotFoundError('Payroll run not found');
      if (run.status !== PayrollStatus.APPROVED && run.status !== PayrollStatus.PUBLISHED && run.status !== PayrollStatus.CLOSED) {
        throw new BadRequestError('Bank file export requires an APPROVED or PUBLISHED payroll run.');
      }

      const exportReference = `SIM-BANK-${run.payrollPeriod.year}${String(run.payrollPeriod.month).padStart(2, '0')}-${Date.now()}`;
      const lines = [
        '# SIMULATION / NOT FOR BANK SUBMISSION',
        `# ExportReference: ${exportReference}, Period: ${run.payrollPeriod.year}-${run.payrollPeriod.month}, GeneratedAt: ${new Date().toISOString()}`,
        'BeneficiaryRef,EmployeeCode,EmployeeName,Currency,NetPayable,SimulationNotice',
        ...run.entries.map(
          (e) =>
            `SYNTH-${e.employee.employeeCode},${e.employee.employeeCode},"${e.employee.fullName}",INR,${e.netPayable.toString()},SIMULATION_ONLY`
        ),
      ];
      const csvContent = lines.join('\n');
      const checksum = crypto.createHash('sha256').update(csvContent).digest('hex');

      const record = await prisma.bankFileExport.create({
        data: {
          organizationId: orgId,
          payrollRunId: run.id,
          exportReference,
          recordCount: run.entries.length,
          totalAmount: run.totalNet,
          checksum,
          csvContent,
          generatedBy: req.auth!.userId,
        },
      });

      res.status(201).json({ export: record });
    } catch (err) {
      next(err);
    }
  }
);

payrollRouter.post(
  '/runs/:id/close',
  requirePermission(PERMISSIONS.PAYROLL_PUBLISH),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const run = await prisma.payrollRun.findFirst({
        where: { id: String(req.params.id), organizationId: req.auth!.orgId! },
      });
      if (!run) throw new NotFoundError('Payroll run not found');
      if (run.status !== PayrollStatus.PUBLISHED) {
        throw new BadRequestError('Only PUBLISHED payroll runs can be closed.');
      }

      const updated = await prisma.payrollRun.update({
        where: { id: run.id },
        data: { status: PayrollStatus.CLOSED, closedAt: new Date() },
      });
      res.json({ run: updated });
    } catch (err) {
      next(err);
    }
  }
);
