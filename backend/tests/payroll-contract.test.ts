import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';

const mockPrisma = vi.hoisted(() => ({
  $queryRaw: vi.fn(),
  $transaction: vi.fn(),
  organization: { findUnique: vi.fn(), findUniqueOrThrow: vi.fn() },
  user: { findUnique: vi.fn() },
  membership: { findFirst: vi.fn() },
  payrollRun: { findFirst: vi.fn(), updateMany: vi.fn(), findUniqueOrThrow: vi.fn() },
  payrollApproval: { create: vi.fn() },
  payslip: { upsert: vi.fn() },
  attendanceRecord: { updateMany: vi.fn() },
  bankFileExport: { create: vi.fn() },
  auditLog: { create: vi.fn() },
}));

vi.mock('../src/config/prisma', () => ({ prisma: mockPrisma }));
vi.mock('../src/config/redis', () => ({
  checkRedisHealth: vi.fn().mockResolvedValue({ status: 'up' }),
  redis: { status: 'ready' },
}));
vi.mock('../src/services/audit.service', () => ({
  recordAudit: vi.fn().mockResolvedValue(undefined),
}));

import { createApp } from '../src/app';
import { signAccessToken } from '../src/security/jwt';

describe('Payroll API Contract & Validation Regression', () => {
  const app = createApp();
  const adminToken = signAccessToken({
    sub: 'admin-user-1',
    email: 'admin@technova.example',
    orgId: 'org-1',
    membershipId: 'mem-admin',
    employeeId: 'emp-admin',
    role: 'COMPANY_ADMIN',
  });
  const payrollToken = signAccessToken({
    sub: 'payroll-user-1',
    email: 'payroll@technova.example',
    orgId: 'org-1',
    membershipId: 'mem-payroll',
    employeeId: 'emp-payroll',
    role: 'PAYROLL_SPECIALIST',
  });

  beforeEach(() => {
    vi.clearAllMocks();
    mockPrisma.organization.findUnique.mockResolvedValue({ id: 'org-1', status: 'ACTIVE' });
    mockPrisma.organization.findUniqueOrThrow.mockResolvedValue({ id: 'org-1', name: 'TechNova' });
    mockPrisma.user.findUnique.mockResolvedValue({ id: 'user-1', isActive: true, isEmailVerified: true });
    mockPrisma.membership.findFirst.mockResolvedValue({
      id: 'mem-1',
      isActive: true,
      organization: { status: 'ACTIVE' },
    });
    mockPrisma.$transaction.mockImplementation(async (fn: (tx: typeof mockPrisma) => Promise<unknown>) => fn(mockPrisma));
  });

  async function getCsrf() {
    const csrfRes = await request(app).get('/api/v1/auth/csrf');
    return {
      token: csrfRes.body.csrfToken as string,
      cookie: (csrfRes.headers['set-cookie'] as unknown as string[])[0].split(';')[0],
    };
  }

  it('rejects empty payload on POST /api/v1/payroll/runs/:id/approve with 400', async () => {
    const csrf = await getCsrf();
    const res = await request(app)
      .post('/api/v1/payroll/runs/run-1/approve')
      .set('Cookie', [`pc_access_token=${adminToken}`, csrf.cookie])
      .set('x-csrf-token', csrf.token)
      .send({});
    expect(res.status).toBe(400);
  });

  it('requires rejection comment on REJECTED decision', async () => {
    const csrf = await getCsrf();
    const res = await request(app)
      .post('/api/v1/payroll/runs/run-1/approve')
      .set('Cookie', [`pc_access_token=${adminToken}`, csrf.cookie])
      .set('x-csrf-token', csrf.token)
      .send({ decision: 'REJECTED' });
    expect(res.status).toBe(400);
  });

  it('blocks approval when unresolved exceptions exist', async () => {
    mockPrisma.payrollRun.findFirst.mockResolvedValue({
      id: 'run-1',
      organizationId: 'org-1',
      status: 'UNDER_REVIEW',
      preparedBy: 'payroll-user-1',
      exceptionCount: 1,
    });
    const csrf = await getCsrf();
    const res = await request(app)
      .post('/api/v1/payroll/runs/run-1/approve')
      .set('Cookie', [`pc_access_token=${adminToken}`, csrf.cookie])
      .set('x-csrf-token', csrf.token)
      .send({ decision: 'APPROVED' });
    expect(res.status).toBe(400);
    expect(res.body.error.message).toContain('unresolved exceptions');
  });

  it('approves UNDER_REVIEW payroll with {"decision":"APPROVED"}', async () => {
    mockPrisma.payrollRun.findFirst.mockResolvedValue({
      id: 'run-1',
      organizationId: 'org-1',
      status: 'UNDER_REVIEW',
      preparedBy: 'payroll-user-1',
      exceptionCount: 0,
    });
    mockPrisma.payrollRun.updateMany.mockResolvedValue({ count: 1 });
    mockPrisma.payrollRun.findUniqueOrThrow.mockResolvedValue({ id: 'run-1', status: 'APPROVED' });

    const csrf = await getCsrf();
    const res = await request(app)
      .post('/api/v1/payroll/runs/run-1/approve')
      .set('Cookie', [`pc_access_token=${adminToken}`, csrf.cookie])
      .set('x-csrf-token', csrf.token)
      .send({ decision: 'APPROVED' });
    expect(res.status).toBe(200);
    expect(res.body.run.status).toBe('APPROVED');
  });

  it('publishes payslips via POST /api/v1/payroll/runs/:id/publish', async () => {
    mockPrisma.payrollRun.findFirst.mockResolvedValue({
      id: 'run-1',
      organizationId: 'org-1',
      status: 'APPROVED',
      exceptionCount: 0,
      payrollPeriod: { year: 2026, month: 12, startDate: new Date('2026-12-01'), endDate: new Date('2026-12-31') },
      entries: [],
    });
    mockPrisma.payrollRun.updateMany.mockResolvedValue({ count: 1 });
    mockPrisma.payrollRun.findUniqueOrThrow.mockResolvedValue({ id: 'run-1', status: 'PUBLISHED' });

    const csrf = await getCsrf();
    const res = await request(app)
      .post('/api/v1/payroll/runs/run-1/publish')
      .set('Cookie', [`pc_access_token=${payrollToken}`, csrf.cookie])
      .set('x-csrf-token', csrf.token)
      .send({});
    expect(res.status).toBe(200);
    expect(res.body.run.status).toBe('PUBLISHED');
  });

  it('exports simulated bank CSV via POST /api/v1/payroll/runs/:id/export-bank-file', async () => {
    mockPrisma.payrollRun.findFirst.mockResolvedValue({
      id: 'run-1',
      organizationId: 'org-1',
      status: 'PUBLISHED',
      totalNet: '65290.33',
      payrollPeriod: { year: 2026, month: 12 },
      entries: [
        {
          netPayable: '37000.00',
          employee: { employeeCode: 'TN-EMP-0005', fullName: 'Rahul Sharma' },
        },
      ],
    });
    mockPrisma.bankFileExport.create.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
      id: 'exp-1',
      ...data,
    }));

    const csrf = await getCsrf();
    const res = await request(app)
      .post('/api/v1/payroll/runs/run-1/export-bank-file')
      .set('Cookie', [`pc_access_token=${payrollToken}`, csrf.cookie])
      .set('x-csrf-token', csrf.token)
      .send({});
    expect(res.status).toBe(201);
    expect(res.body.export.csvContent).toContain('SIMULATION_ONLY');
    expect(res.body.export.csvContent).toContain('TN-EMP-0005');
  });
});
