import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { prisma } from '../src/config/prisma';
import { createApp } from '../src/app';
import { allocateNextEmployeeCode, generateUniqueOrgPrefix } from '../src/services/employeeCode.service';
import { signAccessToken } from '../src/security/jwt';

const isIsolatedTestDb =
  (process.env.DATABASE_URL || '').includes('localhost:5433') ||
  (process.env.DATABASE_URL || '').includes('127.0.0.1:5433');

describe.skipIf(!isIsolatedTestDb)('Auto Employee Code & CSRF Integration (Isolated PostgreSQL)', () => {
  const app = createApp();
  const createdOrgIds: string[] = [];
  const createdUserIds: string[] = [];

  beforeAll(async () => {
    await prisma.$connect();
  });

  afterAll(async () => {
    if (createdOrgIds.length > 0) {
      await prisma.auditLog.deleteMany({ where: { organizationId: { in: createdOrgIds } } });
      await prisma.outboxEvent.deleteMany({ where: { organizationId: { in: createdOrgIds } } });
      await prisma.invitation.deleteMany({ where: { organizationId: { in: createdOrgIds } } });
      await prisma.leaveBalance.deleteMany({ where: { organizationId: { in: createdOrgIds } } });
      await prisma.employee.deleteMany({ where: { organizationId: { in: createdOrgIds } } });
      await prisma.membership.deleteMany({ where: { organizationId: { in: createdOrgIds } } });
      await prisma.organization.deleteMany({ where: { id: { in: createdOrgIds } } });
    }
    if (createdUserIds.length > 0) {
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    }
    await prisma.$disconnect();
  });

  it('generates unique collision-safe org prefixes and independent sequential employee codes', async () => {
    const prefix1 = await prisma.$transaction((tx) => generateUniqueOrgPrefix(tx, 'TechGini Test'));
    expect(prefix1).toBe('TT');

    const org1 = await prisma.organization.create({
      data: {
        name: 'TechGini Test',
        slug: `techgini-test-${Date.now()}`,
        employeeCodePrefix: prefix1,
        status: 'ACTIVE',
      },
    });
    createdOrgIds.push(org1.id);

    const prefix2 = await prisma.$transaction((tx) => generateUniqueOrgPrefix(tx, 'TechGini Test'));
    expect(prefix2).toBe('TT2');

    const org2 = await prisma.organization.create({
      data: {
        name: 'TechGini Test Two',
        slug: `techgini-test-two-${Date.now()}`,
        employeeCodePrefix: prefix2,
        status: 'ACTIVE',
      },
    });
    createdOrgIds.push(org2.id);

    const code1A = await prisma.$transaction((tx) => allocateNextEmployeeCode(tx, org1.id));
    const code1B = await prisma.$transaction((tx) => allocateNextEmployeeCode(tx, org1.id));
    const code2A = await prisma.$transaction((tx) => allocateNextEmployeeCode(tx, org2.id));

    expect(code1A.employeeCode).toBe('TT-EMP-0001');
    expect(code1B.employeeCode).toBe('TT-EMP-0002');
    expect(code2A.employeeCode).toBe('TT2-EMP-0001');
  });

  it('allocates strictly unique gapless codes under concurrent transactions', async () => {
    const org = await prisma.organization.create({
      data: {
        name: 'Concurrency Labs',
        slug: `concurrency-labs-${Date.now()}`,
        employeeCodePrefix: `CL${Math.floor(Math.random() * 90 + 10)}`,
        status: 'ACTIVE',
      },
    });
    createdOrgIds.push(org.id);

    const results = await Promise.all(
      Array.from({ length: 10 }, () =>
        prisma.$transaction((tx) => allocateNextEmployeeCode(tx, org.id))
      )
    );

    const seqs = results.map((r) => r.employeeSeq).sort((a, b) => a - b);
    const codes = new Set(results.map((r) => r.employeeCode));

    expect(seqs).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(codes.size).toBe(10);
  });

  it('issues CSRF cookie via /auth/csrf, rejects missing CSRF on protected POST, and allows /invitations/accept without CSRF', async () => {
    const csrfRes = await request(app).get('/api/v1/auth/csrf');
    expect(csrfRes.status).toBe(200);
    expect(csrfRes.body.csrfToken).toBeTruthy();
    const cookies = csrfRes.headers['set-cookie'] as unknown as string[];
    expect(cookies.some((c) => c.startsWith('pc_csrf_token='))).toBe(true);

    // Protected write without CSRF must fail with 403 CSRF_INVALID
    const noCsrfRes = await request(app)
      .post('/api/v1/invitations')
      .send({ fullName: 'Blocked', email: 'blocked@example.com' });
    expect(noCsrfRes.status).toBe(403);
    expect(noCsrfRes.body.error?.code).toBe('CSRF_INVALID');

    // Public invitation acceptance must NOT fail with CSRF_INVALID even without CSRF cookie
    const acceptNoCsrf = await request(app)
      .post('/api/v1/invitations/accept')
      .send({
        token: 'nonexistent-test-token-123456',
        password: 'Password@123',
        confirmPassword: 'Password@123',
      });
    expect(acceptNoCsrf.status).not.toBe(403);
    expect(acceptNoCsrf.body.error?.code).not.toBe('CSRF_INVALID');
  });

  it('auto-generates employee codes on invitations, preserves sequence on revoke/delete, and never leaks raw tokens', async () => {
    const suffix = Date.now();
    const org = await prisma.organization.create({
      data: {
        name: 'Sequence Corp',
        slug: `sequence-corp-${suffix}`,
        employeeCodePrefix: `SC${String(suffix).slice(-3)}`,
        status: 'ACTIVE',
      },
    });
    createdOrgIds.push(org.id);

    const adminUser = await prisma.user.create({
      data: {
        email: `admin-${suffix}@sequence.example`,
        passwordHash: 'hash',
        fullName: 'Sequence Admin',
        isEmailVerified: true,
        isActive: true,
      },
    });
    createdUserIds.push(adminUser.id);

    const adminMem = await prisma.membership.create({
      data: {
        userId: adminUser.id,
        organizationId: org.id,
        role: 'COMPANY_ADMIN',
        isActive: true,
      },
    });

    const adminEmp = await prisma.employee.create({
      data: {
        organizationId: org.id,
        membershipId: adminMem.id,
        employeeCode: `${org.employeeCodePrefix}-EMP-0001`,
        employeeSeq: 1,
        fullName: 'Sequence Admin',
        email: adminUser.email,
        joiningDate: new Date(),
        status: 'ACTIVE',
      },
    });
    await prisma.organization.update({ where: { id: org.id }, data: { lastEmployeeSeq: 1 } });

    const accessToken = signAccessToken({
      sub: adminUser.id,
      email: adminUser.email,
      orgId: org.id,
      membershipId: adminMem.id,
      employeeId: adminEmp.id,
      role: 'COMPANY_ADMIN',
    });

    const csrfRes = await request(app).get('/api/v1/auth/csrf');
    const csrfToken = csrfRes.body.csrfToken as string;
    const csrfCookie = (csrfRes.headers['set-cookie'] as unknown as string[])[0].split(';')[0];

    const inv1Res = await request(app)
      .post('/api/v1/invitations')
      .set('Cookie', [`pc_access_token=${accessToken}`, csrfCookie])
      .set('x-csrf-token', csrfToken)
      .send({
        fullName: 'First HR',
        email: `hr-${suffix}@sequence.example`,
        role: 'HR_OFFICER',
        employmentType: 'FULL_TIME',
        joiningDate: '2026-12-10',
      });
    expect(inv1Res.status).toBe(201);
    expect(inv1Res.body.invitation.employeeCode).toBe(`${org.employeeCodePrefix}-EMP-0002`);

    const inv2Res = await request(app)
      .post('/api/v1/invitations')
      .set('Cookie', [`pc_access_token=${accessToken}`, csrfCookie])
      .set('x-csrf-token', csrfToken)
      .send({
        fullName: 'First Manager',
        email: `mgr-${suffix}@sequence.example`,
        role: 'MANAGER',
        employmentType: 'FULL_TIME',
        joiningDate: '2026-12-10',
      });
    expect(inv2Res.status).toBe(201);
    expect(inv2Res.body.invitation.employeeCode).toBe(`${org.employeeCodePrefix}-EMP-0003`);

    // List invitations must never expose tokenHash or raw token
    const listRes = await request(app)
      .get('/api/v1/invitations')
      .set('Cookie', [`pc_access_token=${accessToken}`]);
    expect(listRes.status).toBe(200);
    expect(JSON.stringify(listRes.body)).not.toContain('tokenHash');

    // Revoke & Delete inv1 -> sequence must remain at 3, next invite gets 0004
    const inv1Id = inv1Res.body.invitation.id as string;
    const revokeRes = await request(app)
      .post(`/api/v1/invitations/${inv1Id}/revoke`)
      .set('Cookie', [`pc_access_token=${accessToken}`, csrfCookie])
      .set('x-csrf-token', csrfToken);
    expect(revokeRes.status).toBe(200);

    const delRes = await request(app)
      .delete(`/api/v1/invitations/${inv1Id}`)
      .set('Cookie', [`pc_access_token=${accessToken}`, csrfCookie])
      .set('x-csrf-token', csrfToken);
    expect(delRes.status).toBe(200);

    const inv3Res = await request(app)
      .post('/api/v1/invitations')
      .set('Cookie', [`pc_access_token=${accessToken}`, csrfCookie])
      .set('x-csrf-token', csrfToken)
      .send({
        fullName: 'Second Payroll',
        email: `pay-${suffix}@sequence.example`,
        role: 'PAYROLL_SPECIALIST',
        employmentType: 'FULL_TIME',
        joiningDate: '2026-12-10',
      });
    expect(inv3Res.status).toBe(201);
    expect(inv3Res.body.invitation.employeeCode).toBe(`${org.employeeCodePrefix}-EMP-0004`);
  });
});
