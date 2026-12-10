import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { prisma } from '../src/config/prisma';
import { createApp } from '../src/app';
import { signAccessToken } from '../src/security/jwt';

const isIsolatedTestDb =
  (process.env.DATABASE_URL || '').includes('localhost:5433') ||
  (process.env.DATABASE_URL || '').includes('127.0.0.1:5433');

describe.skipIf(!isIsolatedTestDb)('Security, Personal Workspace Isolation & Payroll Safeguards (Isolated PostgreSQL)', () => {
  const app = createApp();
  const createdOrgIds: string[] = [];
  const createdUserIds: string[] = [];

  beforeAll(async () => {
    await prisma.$connect();
  });

  afterAll(async () => {
    if (createdOrgIds.length > 0) {
      await prisma.auditLog.deleteMany({ where: { organizationId: { in: createdOrgIds } } });
      await prisma.onboardingTask.deleteMany({ where: { organizationId: { in: createdOrgIds } } });
      await prisma.performanceGoal.deleteMany({ where: { organizationId: { in: createdOrgIds } } });
      await prisma.performanceCycle.deleteMany({ where: { organizationId: { in: createdOrgIds } } });
      await prisma.attendanceCorrection.deleteMany({ where: { organizationId: { in: createdOrgIds } } });
      await prisma.attendanceRecord.deleteMany({ where: { organizationId: { in: createdOrgIds } } });
      await prisma.attendanceEvent.deleteMany({ where: { organizationId: { in: createdOrgIds } } });
      await prisma.payslip.deleteMany({ where: { organizationId: { in: createdOrgIds } } });
      await prisma.payrollEntryComponent.deleteMany({ where: { payrollEntry: { payrollRun: { organizationId: { in: createdOrgIds } } } } });
      await prisma.payrollEntry.deleteMany({ where: { payrollRun: { organizationId: { in: createdOrgIds } } } });
      await prisma.payrollRun.deleteMany({ where: { organizationId: { in: createdOrgIds } } });
      await prisma.payrollPeriod.deleteMany({ where: { organizationId: { in: createdOrgIds } } });
      await prisma.employee.deleteMany({ where: { organizationId: { in: createdOrgIds } } });
      await prisma.membership.deleteMany({ where: { organizationId: { in: createdOrgIds } } });
      await prisma.organization.deleteMany({ where: { id: { in: createdOrgIds } } });
    }
    if (createdUserIds.length > 0) {
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    }
    await prisma.$disconnect();
  });

  it('isolates personal attendance, payslips, and cross-tenant resources (PC-023)', async () => {
    const suffix = Date.now();
    const orgA = await prisma.organization.create({
      data: {
        name: 'Isolation Org A',
        slug: `iso-a-${suffix}`,
        employeeCodePrefix: `IA${String(suffix).slice(-3)}`,
        status: 'ACTIVE',
      },
    });
    const orgB = await prisma.organization.create({
      data: {
        name: 'Isolation Org B',
        slug: `iso-b-${suffix}`,
        employeeCodePrefix: `IB${String(suffix).slice(-3)}`,
        status: 'ACTIVE',
      },
    });
    createdOrgIds.push(orgA.id, orgB.id);

    const [rahulUser, nehaUser, orgBUser] = await Promise.all([
      prisma.user.create({
        data: { email: `rahul-${suffix}@iso.example`, passwordHash: 'x', fullName: 'Rahul Test', isEmailVerified: true, isActive: true },
      }),
      prisma.user.create({
        data: { email: `neha-${suffix}@iso.example`, passwordHash: 'x', fullName: 'Neha Test', isEmailVerified: true, isActive: true },
      }),
      prisma.user.create({
        data: { email: `other-${suffix}@iso.example`, passwordHash: 'x', fullName: 'OrgB Emp', isEmailVerified: true, isActive: true },
      }),
    ]);
    createdUserIds.push(rahulUser.id, nehaUser.id, orgBUser.id);

    const [rahulMem, nehaMem, orgBMem] = await Promise.all([
      prisma.membership.create({ data: { userId: rahulUser.id, organizationId: orgA.id, role: 'EMPLOYEE', isActive: true } }),
      prisma.membership.create({ data: { userId: nehaUser.id, organizationId: orgA.id, role: 'PAYROLL_SPECIALIST', isActive: true } }),
      prisma.membership.create({ data: { userId: orgBUser.id, organizationId: orgB.id, role: 'EMPLOYEE', isActive: true } }),
    ]);

    const [rahulEmp, nehaEmp, orgBEmp] = await Promise.all([
      prisma.employee.create({
        data: {
          organizationId: orgA.id,
          membershipId: rahulMem.id,
          employeeCode: `${orgA.employeeCodePrefix}-EMP-0001`,
          employeeSeq: 1,
          fullName: 'Rahul Test',
          email: rahulUser.email,
          joiningDate: new Date('2026-12-01T00:00:00.000Z'),
          status: 'ACTIVE',
        },
      }),
      prisma.employee.create({
        data: {
          organizationId: orgA.id,
          membershipId: nehaMem.id,
          employeeCode: `${orgA.employeeCodePrefix}-EMP-0002`,
          employeeSeq: 2,
          fullName: 'Neha Test',
          email: nehaUser.email,
          joiningDate: new Date('2026-12-01T00:00:00.000Z'),
          status: 'ACTIVE',
        },
      }),
      prisma.employee.create({
        data: {
          organizationId: orgB.id,
          membershipId: orgBMem.id,
          employeeCode: `${orgB.employeeCodePrefix}-EMP-0001`,
          employeeSeq: 1,
          fullName: 'OrgB Emp',
          email: orgBUser.email,
          joiningDate: new Date('2026-12-01T00:00:00.000Z'),
          status: 'ACTIVE',
        },
      }),
    ]);

    // Create attendance for Rahul in Org A
    await prisma.attendanceRecord.create({
      data: {
        organizationId: orgA.id,
        employeeId: rahulEmp.id,
        shiftDate: new Date('2026-12-09T00:00:00.000Z'),
        checkInUtc: new Date('2026-12-09T17:03:05.000Z'),
        checkOutUtc: new Date('2026-12-09T17:12:09.000Z'),
        workedMinutes: 9,
        status: 'ABSENT',
      },
    });

    const nehaToken = signAccessToken({
      sub: nehaUser.id,
      email: nehaUser.email,
      orgId: orgA.id,
      membershipId: nehaMem.id,
      employeeId: nehaEmp.id,
      role: 'PAYROLL_SPECIALIST',
    });

    // Neha querying ?scope=self MUST NOT see Rahul's attendance
    const nehaSelfRes = await request(app)
      .get('/api/v1/attendance/records?scope=self')
      .set('Cookie', [`pc_access_token=${nehaToken}`]);
    expect(nehaSelfRes.status).toBe(200);
    expect(nehaSelfRes.body.records).toEqual([]);

    // Cross-tenant access: OrgB employee cannot view OrgA's Rahul
    const orgBToken = signAccessToken({
      sub: orgBUser.id,
      email: orgBUser.email,
      orgId: orgB.id,
      membershipId: orgBMem.id,
      employeeId: orgBEmp.id,
      role: 'EMPLOYEE',
    });
    const crossTenantRes = await request(app)
      .get(`/api/v1/employees/${rahulEmp.id}`)
      .set('Cookie', [`pc_access_token=${orgBToken}`]);
    expect([403, 404]).toContain(crossTenantRes.status);

    // Empty payroll run cannot be submitted for approval & Payroll Specialist cannot self-approve
    const period = await prisma.payrollPeriod.create({
      data: {
        organizationId: orgA.id,
        year: 2026,
        month: 12,
        startDate: new Date('2026-12-01T00:00:00.000Z'),
        endDate: new Date('2026-12-31T00:00:00.000Z'),
      },
    });
    const emptyRun = await prisma.payrollRun.create({
      data: {
        organizationId: orgA.id,
        payrollPeriodId: period.id,
        status: 'CALCULATED',
        idempotencyKey: `empty-${suffix}`,
        preparedBy: nehaUser.id,
        employeeCount: 0,
      },
    });

    const csrfRes = await request(app).get('/api/v1/auth/csrf');
    const csrfToken = csrfRes.body.csrfToken as string;
    const csrfCookie = (csrfRes.headers['set-cookie'] as unknown as string[])[0].split(';')[0];

    const submitEmptyRes = await request(app)
      .post(`/api/v1/payroll/runs/${emptyRun.id}/submit-review`)
      .set('Cookie', [`pc_access_token=${nehaToken}`, csrfCookie])
      .set('x-csrf-token', csrfToken);
    expect(submitEmptyRes.status).toBe(400);

    const selfApproveRes = await request(app)
      .post(`/api/v1/payroll/runs/${emptyRun.id}/approve`)
      .set('Cookie', [`pc_access_token=${nehaToken}`, csrfCookie])
      .set('x-csrf-token', csrfToken);
    expect(selfApproveRes.status).toBe(403);
  });

  it('auto-activates onboarding on last mandatory task approval, excludes manager from own team, and blocks self-goals (PC-025, PC-028)', async () => {
    const suffix = Date.now();
    const org = await prisma.organization.create({
      data: {
        name: 'Lifecycle Org',
        slug: `life-${suffix}`,
        employeeCodePrefix: `LF${String(suffix).slice(-3)}`,
        status: 'ACTIVE',
      },
    });
    createdOrgIds.push(org.id);

    const [mgrUser, empUser] = await Promise.all([
      prisma.user.create({
        data: { email: `mgr-${suffix}@life.example`, passwordHash: 'x', fullName: 'Manager One', isEmailVerified: true, isActive: true },
      }),
      prisma.user.create({
        data: { email: `emp-${suffix}@life.example`, passwordHash: 'x', fullName: 'Onboard Emp', isEmailVerified: true, isActive: true },
      }),
    ]);
    createdUserIds.push(mgrUser.id, empUser.id);

    const [mgrMem, empMem] = await Promise.all([
      prisma.membership.create({ data: { userId: mgrUser.id, organizationId: org.id, role: 'MANAGER', isActive: true } }),
      prisma.membership.create({ data: { userId: empUser.id, organizationId: org.id, role: 'EMPLOYEE', isActive: true } }),
    ]);

    const mgrEmp = await prisma.employee.create({
      data: {
        organizationId: org.id,
        membershipId: mgrMem.id,
        employeeCode: `${org.employeeCodePrefix}-EMP-0001`,
        employeeSeq: 1,
        fullName: 'Manager One',
        email: mgrUser.email,
        joiningDate: new Date('2026-12-01T00:00:00.000Z'),
        status: 'ACTIVE',
      },
    });
    const onbEmp = await prisma.employee.create({
      data: {
        organizationId: org.id,
        membershipId: empMem.id,
        employeeCode: `${org.employeeCodePrefix}-EMP-0002`,
        employeeSeq: 2,
        fullName: 'Onboard Emp',
        email: empUser.email,
        reportingManagerId: mgrEmp.id,
        joiningDate: new Date('2026-12-01T00:00:00.000Z'),
        status: 'ONBOARDING',
      },
    });

    await prisma.onboardingTask.create({
      data: {
        organizationId: org.id,
        employeeId: onbEmp.id,
        title: 'Complete Profile',
        isMandatory: true,
        status: 'APPROVED',
      },
    });

    const mgrToken = signAccessToken({
      sub: mgrUser.id,
      email: mgrUser.email,
      orgId: org.id,
      membershipId: mgrMem.id,
      employeeId: mgrEmp.id,
      role: 'MANAGER',
    });

    // Manager GET /employees must NOT include mgrEmp himself
    const teamRes = await request(app)
      .get('/api/v1/employees')
      .set('Cookie', [`pc_access_token=${mgrToken}`]);
    expect(teamRes.status).toBe(200);
    const ids = (teamRes.body.employees as Array<{ id: string }>).map((e) => e.id);
    expect(ids).toContain(onbEmp.id);
    expect(ids).not.toContain(mgrEmp.id);

    // Manager cannot assign goal to himself
    const cycle = await prisma.performanceCycle.create({
      data: {
        organizationId: org.id,
        name: 'Q4 2026',
        startDate: new Date('2026-12-01T00:00:00.000Z'),
        endDate: new Date('2026-12-31T00:00:00.000Z'),
      },
    });
    const csrfRes = await request(app).get('/api/v1/auth/csrf');
    const csrfToken = csrfRes.body.csrfToken as string;
    const csrfCookie = (csrfRes.headers['set-cookie'] as unknown as string[])[0].split(';')[0];

    const selfGoalRes = await request(app)
      .post('/api/v1/performance/goals')
      .set('Cookie', [`pc_access_token=${mgrToken}`, csrfCookie])
      .set('x-csrf-token', csrfToken)
      .send({
        cycleId: cycle.id,
        employeeId: mgrEmp.id,
        title: 'Self Goal',
        description: 'Should be forbidden',
        targetDate: '2026-12-31',
      });
    expect(selfGoalRes.status).toBe(403);

    // Reconcile onboarding activates onbEmp
    const adminToken = signAccessToken({
      sub: mgrUser.id,
      email: mgrUser.email,
      orgId: org.id,
      membershipId: mgrMem.id,
      employeeId: mgrEmp.id,
      role: 'COMPANY_ADMIN',
    });
    const recRes = await request(app)
      .post('/api/v1/onboarding/reconcile')
      .set('Cookie', [`pc_access_token=${adminToken}`, csrfCookie])
      .set('x-csrf-token', csrfToken);
    expect(recRes.status).toBe(200);
    expect(recRes.body.reconciledCount).toBe(1);

    const refreshedEmp = await prisma.employee.findUnique({ where: { id: onbEmp.id } });
    expect(refreshedEmp?.status).toBe('ACTIVE');
  });

  it('completes full payroll reject -> recalculate -> resubmit -> approve -> publish -> payslip PDF -> bank CSV workflow', async () => {
    const suffix = Date.now();
    const org = await prisma.organization.create({
      data: {
        name: 'Payroll Flow Org',
        slug: `payflow-${suffix}`,
        employeeCodePrefix: `PF${String(suffix).slice(-3)}`,
        status: 'ACTIVE',
      },
    });
    createdOrgIds.push(org.id);

    const [adminUser, payrollUser, empUser] = await Promise.all([
      prisma.user.create({
        data: { email: `admin-${suffix}@payflow.example`, passwordHash: 'x', fullName: 'Admin One', isEmailVerified: true, isActive: true },
      }),
      prisma.user.create({
        data: { email: `pay-${suffix}@payflow.example`, passwordHash: 'x', fullName: 'Payroll One', isEmailVerified: true, isActive: true },
      }),
      prisma.user.create({
        data: { email: `emp-${suffix}@payflow.example`, passwordHash: 'x', fullName: 'Emp One', isEmailVerified: true, isActive: true },
      }),
    ]);
    createdUserIds.push(adminUser.id, payrollUser.id, empUser.id);

    const [adminMem, payrollMem, empMem] = await Promise.all([
      prisma.membership.create({ data: { userId: adminUser.id, organizationId: org.id, role: 'COMPANY_ADMIN', isActive: true } }),
      prisma.membership.create({ data: { userId: payrollUser.id, organizationId: org.id, role: 'PAYROLL_SPECIALIST', isActive: true } }),
      prisma.membership.create({ data: { userId: empUser.id, organizationId: org.id, role: 'EMPLOYEE', isActive: true } }),
    ]);

    const emp = await prisma.employee.create({
      data: {
        organizationId: org.id,
        membershipId: empMem.id,
        employeeCode: `${org.employeeCodePrefix}-EMP-0001`,
        employeeSeq: 1,
        fullName: 'Emp One',
        email: empUser.email,
        joiningDate: new Date('2026-12-01T00:00:00.000Z'),
        status: 'ACTIVE',
      },
    });

    const period = await prisma.payrollPeriod.create({
      data: {
        organizationId: org.id,
        year: 2026,
        month: 12,
        startDate: new Date('2026-12-01T00:00:00.000Z'),
        endDate: new Date('2026-12-31T00:00:00.000Z'),
      },
    });

    const run = await prisma.payrollRun.create({
      data: {
        organizationId: org.id,
        payrollPeriodId: period.id,
        status: 'UNDER_REVIEW',
        idempotencyKey: `flow-${suffix}`,
        preparedBy: payrollUser.id,
        employeeCount: 1,
        totalGross: 37000,
        totalDeductions: 0,
        totalNet: 37000,
        exceptionCount: 0,
        entries: {
          create: {
            employeeId: emp.id,
            eligibleDays: 31,
            payableDays: 31,
            unpaidLeaveDays: 0,
            overtimeHours: 0,
            grossEarnings: 37000,
            totalDeductions: 0,
            netPayable: 37000,
          },
        },
      },
    });

    const adminToken = signAccessToken({
      sub: adminUser.id,
      email: adminUser.email,
      orgId: org.id,
      membershipId: adminMem.id,
      employeeId: null,
      role: 'COMPANY_ADMIN',
    });
    const payrollToken = signAccessToken({
      sub: payrollUser.id,
      email: payrollUser.email,
      orgId: org.id,
      membershipId: payrollMem.id,
      employeeId: null,
      role: 'PAYROLL_SPECIALIST',
    });
    const empToken = signAccessToken({
      sub: empUser.id,
      email: empUser.email,
      orgId: org.id,
      membershipId: empMem.id,
      employeeId: emp.id,
      role: 'EMPLOYEE',
    });

    const csrfRes = await request(app).get('/api/v1/auth/csrf');
    const csrfToken = csrfRes.body.csrfToken as string;
    const csrfCookie = (csrfRes.headers['set-cookie'] as unknown as string[])[0].split(';')[0];

    // Empty body on approve must return 400
    const badApprove = await request(app)
      .post(`/api/v1/payroll/runs/${run.id}/approve`)
      .set('Cookie', [`pc_access_token=${adminToken}`, csrfCookie])
      .set('x-csrf-token', csrfToken)
      .send({});
    expect(badApprove.status).toBe(400);

    // Reject with reason returns run to DRAFT
    const rejectRes = await request(app)
      .post(`/api/v1/payroll/runs/${run.id}/approve`)
      .set('Cookie', [`pc_access_token=${adminToken}`, csrfCookie])
      .set('x-csrf-token', csrfToken)
      .send({ decision: 'REJECTED', comment: 'Recheck December attendance' });
    expect(rejectRes.status).toBe(200);
    expect(rejectRes.body.run.status).toBe('DRAFT');

    // Move back to CALCULATED and resubmit
    await prisma.payrollRun.update({ where: { id: run.id }, data: { status: 'CALCULATED' } });
    // Ensure emp has active salary structure for submit-review check
    const comp = await prisma.salaryComponent.create({
      data: { organizationId: org.id, name: 'Basic', code: 'BASIC', componentType: 'EARNING', calcMode: 'FIXED', defaultValue: 37000 },
    });
    const struct = await prisma.salaryStructure.create({
      data: {
        organizationId: org.id,
        name: 'Std',
        code: 'STD',
        items: { create: { salaryComponentId: comp.id, amountOrPercent: 37000 } },
      },
    });
    await prisma.employeeSalaryStructure.create({
      data: {
        organizationId: org.id,
        employeeId: emp.id,
        salaryStructureId: struct.id,
        effectiveFrom: new Date('2026-12-01T00:00:00.000Z'),
        monthlyCtc: 37000,
      },
    });

    const resubmitRes = await request(app)
      .post(`/api/v1/payroll/runs/${run.id}/submit-review`)
      .set('Cookie', [`pc_access_token=${payrollToken}`, csrfCookie])
      .set('x-csrf-token', csrfToken);
    expect(resubmitRes.status).toBe(200);
    expect(resubmitRes.body.run.status).toBe('UNDER_REVIEW');

    // Approve with { decision: 'APPROVED' }
    const approveRes = await request(app)
      .post(`/api/v1/payroll/runs/${run.id}/approve`)
      .set('Cookie', [`pc_access_token=${adminToken}`, csrfCookie])
      .set('x-csrf-token', csrfToken)
      .send({ decision: 'APPROVED' });
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.run.status).toBe('APPROVED');

    // Publish payslips via /publish
    const publishRes = await request(app)
      .post(`/api/v1/payroll/runs/${run.id}/publish`)
      .set('Cookie', [`pc_access_token=${payrollToken}`, csrfCookie])
      .set('x-csrf-token', csrfToken);
    expect(publishRes.status).toBe(200);
    expect(publishRes.body.run.status).toBe('PUBLISHED');

    // Employee views & downloads payslip PDF
    const listPayslips = await request(app)
      .get('/api/v1/payslips?scope=self')
      .set('Cookie', [`pc_access_token=${empToken}`]);
    expect(listPayslips.status).toBe(200);
    expect(listPayslips.body.payslips.length).toBe(1);

    const pdfRes = await request(app)
      .get(`/api/v1/payslips/${listPayslips.body.payslips[0].id}/pdf`)
      .set('Cookie', [`pc_access_token=${empToken}`]);
    expect(pdfRes.status).toBe(200);
    expect(pdfRes.headers['content-type']).toContain('application/pdf');

    // Payroll specialist exports simulated bank CSV via /export-bank-file
    const exportRes = await request(app)
      .post(`/api/v1/payroll/runs/${run.id}/export-bank-file`)
      .set('Cookie', [`pc_access_token=${payrollToken}`, csrfCookie])
      .set('x-csrf-token', csrfToken);
    expect(exportRes.status).toBe(201);
    expect(exportRes.body.export.csvContent).toContain('SIMULATION_ONLY');
  });
});
