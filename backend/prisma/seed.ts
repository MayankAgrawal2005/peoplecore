import 'dotenv/config';
import { PrismaClient, Role, OrgStatus, EmployeeStatus, ComponentType, CalcMode, ShiftType, PayrollStatus, AttendanceStatus, ApprovalStatus, ReviewStatus } from '@prisma/client';
import { hashPassword } from '../src/utils/crypto';
import { sha256Json } from '../src/utils/crypto';

const prisma = new PrismaClient();

async function main() {
  if (process.env.SEED_ENABLED !== 'true') {
    console.log('SEED_ENABLED is not true; skipping seed.');
    return;
  }
  const seedPassword = process.env.SEED_PASSWORD;
  if (!seedPassword || seedPassword.length < 6) {
    throw new Error('SEED_PASSWORD environment variable must be set (min 6 chars for local dev).');
  }
  if (process.env.NODE_ENV === 'production' && seedPassword === '12345678') {
    throw new Error('Weak shared seed password is blocked in production mode.');
  }

  const passwordHash = await hashPassword(seedPassword);

  // 1. Platform Super Admin
  const superAdminEmail = (process.env.SEED_SUPER_ADMIN_EMAIL || 'superadmin@peoplecore.example').toLowerCase();
  const superAdmin = await prisma.user.upsert({
    where: { email: superAdminEmail },
    update: {},
    create: {
      email: superAdminEmail,
      fullName: 'Platform Super Admin',
      passwordHash,
      isEmailVerified: true,
      isActive: true,
    },
  });

  // Platform anchor org for Super Admin membership
  const platformOrg = await prisma.organization.upsert({
    where: { slug: 'peoplecore-platform' },
    update: {},
    create: {
      name: 'PeopleCore Platform',
      slug: 'peoplecore-platform',
      industry: 'SaaS Infrastructure',
      status: OrgStatus.ACTIVE,
    },
  });

  await prisma.membership.upsert({
    where: { userId_organizationId: { userId: superAdmin.id, organizationId: platformOrg.id } },
    update: {},
    create: {
      userId: superAdmin.id,
      organizationId: platformOrg.id,
      role: Role.SUPER_ADMIN,
      isActive: true,
    },
  });

  if (process.env.SEED_DEMO_DATA !== 'true') {
    console.log('SEED_DEMO_DATA is not true; skipping demo companies.');
    return;
  }

  // 2. Primary Demo Company: DemoCorp India Pvt Ltd
  const demoOrg = await prisma.organization.upsert({
    where: { slug: 'demo-corp' },
    update: {},
    create: {
      name: 'DemoCorp Technologies (Synthetic)',
      slug: 'demo-corp',
      industry: 'Technology',
      companySize: '50-200',
      country: 'India',
      timezone: 'Asia/Kolkata',
      currency: 'INR',
      status: OrgStatus.ACTIVE,
    },
  });

  await prisma.organizationSettings.upsert({
    where: { organizationId: demoOrg.id },
    update: {},
    create: {
      organizationId: demoOrg.id,
      workingDays: [1, 2, 3, 4, 5],
      payrollCutoffDay: 25,
      payDay: 1,
      overtimeMultiplier: 1.5,
      graceMinutesDefault: 15,
    },
  });

  // Second Company for Tenant Isolation Testing
  const secondOrg = await prisma.organization.upsert({
    where: { slug: 'acme-labs' },
    update: {},
    create: {
      name: 'Acme Synthetic Labs',
      slug: 'acme-labs',
      industry: 'Biotech',
      companySize: '10-50',
      country: 'India',
      timezone: 'Asia/Kolkata',
      currency: 'INR',
      status: OrgStatus.ACTIVE,
    },
  });

  const acmeAdmin = await prisma.user.upsert({
    where: { email: 'admin@acme.peoplecore.example' },
    update: {},
    create: {
      email: 'admin@acme.peoplecore.example',
      fullName: 'Acme Admin',
      passwordHash,
      isEmailVerified: true,
      isActive: true,
    },
  });
  const acmeMem = await prisma.membership.upsert({
    where: { userId_organizationId: { userId: acmeAdmin.id, organizationId: secondOrg.id } },
    update: {},
    create: { userId: acmeAdmin.id, organizationId: secondOrg.id, role: Role.COMPANY_ADMIN },
  });
  await prisma.employee.upsert({
    where: { organizationId_employeeCode: { organizationId: secondOrg.id, employeeCode: 'ACME-001' } },
    update: {},
    create: {
      organizationId: secondOrg.id,
      membershipId: acmeMem.id,
      employeeCode: 'ACME-001',
      fullName: 'Acme Admin',
      email: 'admin@acme.peoplecore.example',
      joiningDate: new Date('2025-01-10T00:00:00.000Z'),
      status: EmployeeStatus.ACTIVE,
    },
  });

  // Departments for DemoCorp
  const deptSpecs = [
    { name: 'Engineering', code: 'ENG' },
    { name: 'Human Resources', code: 'HR' },
    { name: 'Finance & Payroll', code: 'FIN' },
    { name: 'Sales', code: 'SLS' },
    { name: 'Operations', code: 'OPS' },
  ];
  const depts: Record<string, string> = {};
  for (const d of deptSpecs) {
    const rec = await prisma.department.upsert({
      where: { organizationId_code: { organizationId: demoOrg.id, code: d.code } },
      update: {},
      create: { organizationId: demoOrg.id, name: d.name, code: d.code },
    });
    depts[d.code] = rec.id;
  }

  // Designations
  const desigSpecs = [
    { title: 'VP Engineering', level: 5 },
    { title: 'Engineering Manager', level: 4 },
    { title: 'Senior Software Engineer', level: 3 },
    { title: 'Software Engineer', level: 2 },
    { title: 'HR Business Partner', level: 3 },
    { title: 'Payroll Specialist', level: 3 },
    { title: 'Operations Associate', level: 2 },
  ];
  const desigs: Record<string, string> = {};
  for (const dg of desigSpecs) {
    const rec = await prisma.designation.upsert({
      where: { organizationId_title: { organizationId: demoOrg.id, title: dg.title } },
      update: {},
      create: { organizationId: demoOrg.id, title: dg.title, level: dg.level },
    });
    desigs[dg.title] = rec.id;
  }

  // Shifts
  const dayShift = await prisma.shift.upsert({
    where: { organizationId_code: { organizationId: demoOrg.id, code: 'DAY-IST' } },
    update: {},
    create: {
      organizationId: demoOrg.id,
      name: 'Standard Day Shift (9:30–18:30)',
      code: 'DAY-IST',
      shiftType: ShiftType.DAY,
      startTimeMinutes: 570,
      endTimeMinutes: 1110,
      isOvernight: false,
    },
  });
  await prisma.shift.upsert({
    where: { organizationId_code: { organizationId: demoOrg.id, code: 'NIGHT-IST' } },
    update: {},
    create: {
      organizationId: demoOrg.id,
      name: 'Overnight Support Shift (22:00–06:30)',
      code: 'NIGHT-IST',
      shiftType: ShiftType.OVERNIGHT,
      startTimeMinutes: 1320,
      endTimeMinutes: 390,
      isOvernight: true,
    },
  });

  // Core Demo Accounts
  const coreAccounts: Array<{
    email: string;
    fullName: string;
    role: Role;
    code: string;
    dept: string;
    desig: string;
  }> = [
    { email: (process.env.SEED_COMPANY_ADMIN_EMAIL || 'admin@demo.peoplecore.example').toLowerCase(), fullName: 'Aarav Sharma', role: Role.COMPANY_ADMIN, code: 'PC-001', dept: 'OPS', desig: 'VP Engineering' },
    { email: 'hr@demo.peoplecore.example', fullName: 'Priya Nair', role: Role.HR_OFFICER, code: 'PC-002', dept: 'HR', desig: 'HR Business Partner' },
    { email: 'manager@demo.peoplecore.example', fullName: 'Rohan Verma', role: Role.MANAGER, code: 'PC-003', dept: 'ENG', desig: 'Engineering Manager' },
    { email: 'payroll@demo.peoplecore.example', fullName: 'Neha Kulkarni', role: Role.PAYROLL_SPECIALIST, code: 'PC-004', dept: 'FIN', desig: 'Payroll Specialist' },
    { email: 'employee@demo.peoplecore.example', fullName: 'Karan Mehta', role: Role.EMPLOYEE, code: 'PC-005', dept: 'ENG', desig: 'Software Engineer' },
  ];

  const empIds: Record<string, string> = {};
  for (const acc of coreAccounts) {
    const user = await prisma.user.upsert({
      where: { email: acc.email },
      update: {},
      create: {
        email: acc.email,
        fullName: acc.fullName,
        passwordHash,
        isEmailVerified: true,
        isActive: true,
      },
    });
    const mem = await prisma.membership.upsert({
      where: { userId_organizationId: { userId: user.id, organizationId: demoOrg.id } },
      update: {},
      create: { userId: user.id, organizationId: demoOrg.id, role: acc.role, isActive: true },
    });
    const emp = await prisma.employee.upsert({
      where: { organizationId_employeeCode: { organizationId: demoOrg.id, employeeCode: acc.code } },
      update: {},
      create: {
        organizationId: demoOrg.id,
        membershipId: mem.id,
        employeeCode: acc.code,
        fullName: acc.fullName,
        email: acc.email,
        departmentId: depts[acc.dept],
        designationId: desigs[acc.desig],
        reportingManagerId: acc.code === 'PC-005' ? empIds['PC-003'] : null,
        joiningDate: new Date('2025-02-01T00:00:00.000Z'),
        status: EmployeeStatus.ACTIVE,
      },
    });
    empIds[acc.code] = emp.id;
  }

  // Ensure PC-005 reports to PC-003
  if (empIds['PC-005'] && empIds['PC-003']) {
    await prisma.employee.update({
      where: { id: empIds['PC-005'] },
      data: { reportingManagerId: empIds['PC-003'] },
    });
  }

  // Additional 11 synthetic employees (16 total in DemoCorp)
  for (let i = 6; i <= 16; i++) {
    const code = `PC-${String(i).padStart(3, '0')}`;
    const deptKeys = ['ENG', 'SLS', 'OPS', 'HR', 'FIN'];
    const deptCode = deptKeys[i % deptKeys.length];
    const emp = await prisma.employee.upsert({
      where: { organizationId_employeeCode: { organizationId: demoOrg.id, employeeCode: code } },
      update: {},
      create: {
        organizationId: demoOrg.id,
        employeeCode: code,
        fullName: `Synthetic Employee ${i}`,
        email: `emp${i}@demo.peoplecore.example`,
        departmentId: depts[deptCode],
        designationId: desigs['Software Engineer'],
        reportingManagerId: empIds['PC-003'] ?? null,
        joiningDate: new Date('2025-04-01T00:00:00.000Z'),
        status: i === 16 ? EmployeeStatus.ONBOARDING : EmployeeStatus.ACTIVE,
      },
    });
    empIds[code] = emp.id;
  }

  // Assign default shift to core employee
  if (empIds['PC-005']) {
    const existingAssign = await prisma.shiftAssignment.findFirst({
      where: { organizationId: demoOrg.id, employeeId: empIds['PC-005'] },
    });
    if (!existingAssign) {
      await prisma.shiftAssignment.create({
        data: {
          organizationId: demoOrg.id,
          employeeId: empIds['PC-005'],
          shiftId: dayShift.id,
          effectiveFrom: new Date('2025-02-01T00:00:00.000Z'),
        },
      });
    }
  }

  // Holidays
  const year = new Date().getUTCFullYear();
  await prisma.holiday.upsert({
    where: { organizationId_date: { organizationId: demoOrg.id, date: new Date(`${year}-01-26T00:00:00.000Z`) } },
    update: {},
    create: { organizationId: demoOrg.id, name: 'Republic Day', date: new Date(`${year}-01-26T00:00:00.000Z`) },
  });
  await prisma.holiday.upsert({
    where: { organizationId_date: { organizationId: demoOrg.id, date: new Date(`${year}-08-15T00:00:00.000Z`) } },
    update: {},
    create: { organizationId: demoOrg.id, name: 'Independence Day', date: new Date(`${year}-08-15T00:00:00.000Z`) },
  });

  // Leave Types, Policies, and Balances
  const leaveSpecs = [
    { name: 'Casual Leave', code: 'CL', isPaid: true, entitlement: 12 },
    { name: 'Sick Leave', code: 'SL', isPaid: true, entitlement: 10 },
    { name: 'Earned Leave', code: 'EL', isPaid: true, entitlement: 15 },
    { name: 'Unpaid Leave', code: 'LWP', isPaid: false, entitlement: 0 },
  ];
  for (const ls of leaveSpecs) {
    const lt = await prisma.leaveType.upsert({
      where: { organizationId_code: { organizationId: demoOrg.id, code: ls.code } },
      update: {},
      create: { organizationId: demoOrg.id, name: ls.name, code: ls.code, isPaid: ls.isPaid },
    });
    await prisma.leavePolicy.upsert({
      where: { organizationId_leaveTypeId_year: { organizationId: demoOrg.id, leaveTypeId: lt.id, year } },
      update: {},
      create: {
        organizationId: demoOrg.id,
        leaveTypeId: lt.id,
        year,
        annualEntitlement: ls.entitlement,
      },
    });
    if (empIds['PC-005'] && ls.isPaid) {
      await prisma.leaveBalance.upsert({
        where: {
          organizationId_employeeId_leaveTypeId_year: {
            organizationId: demoOrg.id,
            employeeId: empIds['PC-005'],
            leaveTypeId: lt.id,
            year,
          },
        },
        update: {},
        create: {
          organizationId: demoOrg.id,
          employeeId: empIds['PC-005'],
          leaveTypeId: lt.id,
          year,
          opening: ls.entitlement,
          available: ls.entitlement,
        },
      });
    }
  }

  // Salary Components & Structure
  const basicComp = await prisma.salaryComponent.upsert({
    where: { organizationId_code: { organizationId: demoOrg.id, code: 'BASIC' } },
    update: {},
    create: { organizationId: demoOrg.id, name: 'Basic Salary', code: 'BASIC', componentType: ComponentType.EARNING, calcMode: CalcMode.PERCENT_OF_GROSS, defaultValue: 50 },
  });
  const hraComp = await prisma.salaryComponent.upsert({
    where: { organizationId_code: { organizationId: demoOrg.id, code: 'HRA' } },
    update: {},
    create: { organizationId: demoOrg.id, name: 'House Rent Allowance', code: 'HRA', componentType: ComponentType.EARNING, calcMode: CalcMode.PERCENT_OF_BASIC, defaultValue: 40 },
  });
  const specialComp = await prisma.salaryComponent.upsert({
    where: { organizationId_code: { organizationId: demoOrg.id, code: 'SPECIAL' } },
    update: {},
    create: { organizationId: demoOrg.id, name: 'Special Allowance', code: 'SPECIAL', componentType: ComponentType.EARNING, calcMode: CalcMode.PERCENT_OF_GROSS, defaultValue: 30 },
  });
  const pfComp = await prisma.salaryComponent.upsert({
    where: { organizationId_code: { organizationId: demoOrg.id, code: 'PF_DEMO' } },
    update: {},
    create: { organizationId: demoOrg.id, name: 'Provident Fund (Demo)', code: 'PF_DEMO', componentType: ComponentType.DEDUCTION, calcMode: CalcMode.PERCENT_OF_BASIC, defaultValue: 12 },
  });

  const structure = await prisma.salaryStructure.upsert({
    where: { organizationId_name_version: { organizationId: demoOrg.id, name: 'Standard Tech Structure', version: 1 } },
    update: {},
    create: {
      organizationId: demoOrg.id,
      name: 'Standard Tech Structure',
      version: 1,
      effectiveFrom: new Date('2025-01-01T00:00:00.000Z'),
      items: {
        create: [
          { salaryComponentId: basicComp.id, amountOrPercent: 50 },
          { salaryComponentId: hraComp.id, amountOrPercent: 40 },
          { salaryComponentId: specialComp.id, amountOrPercent: 30 },
          { salaryComponentId: pfComp.id, amountOrPercent: 12 },
        ],
      },
    },
  });

  for (const code of ['PC-001', 'PC-002', 'PC-003', 'PC-004', 'PC-005']) {
    const eid = empIds[code];
    if (!eid) continue;
    const exists = await prisma.employeeSalaryStructure.findFirst({ where: { organizationId: demoOrg.id, employeeId: eid } });
    if (!exists) {
      await prisma.employeeSalaryStructure.create({
        data: {
          organizationId: demoOrg.id,
          employeeId: eid,
          salaryStructureId: structure.id,
          monthlyCtc: code === 'PC-001' ? 150000 : code === 'PC-003' ? 110000 : 75000,
          effectiveFrom: new Date('2025-01-01T00:00:00.000Z'),
        },
      });
    }
  }

  // AI Knowledge Policy Document
  const policyText =
    'DemoCorp Leave Policy: Full-time employees receive 12 Casual Leaves, 10 Sick Leaves, and 15 Earned Leaves per calendar year. Half-day leaves are permitted for Casual and Sick Leave. All leave requests require Manager approval.';
  const existingDoc = await prisma.knowledgeDocument.findFirst({
    where: { organizationId: demoOrg.id, title: 'DemoCorp Leave & Attendance Policy' },
  });
  if (!existingDoc) {
    await prisma.knowledgeDocument.create({
      data: {
        organizationId: demoOrg.id,
        title: 'DemoCorp Leave & Attendance Policy',
        category: 'HR_POLICY',
        contentHash: sha256Json({ text: policyText }),
        allowedRoles: [Role.COMPANY_ADMIN, Role.HR_OFFICER, Role.MANAGER, Role.PAYROLL_SPECIALIST, Role.EMPLOYEE],
        embeddingModel: 'mock-embed-384',
        embeddingVersion: '1.0',
        chunks: {
          create: [
            {
              organizationId: demoOrg.id,
              chunkIndex: 0,
              content: policyText,
              allowedRoles: [Role.COMPANY_ADMIN, Role.HR_OFFICER, Role.MANAGER, Role.PAYROLL_SPECIALIST, Role.EMPLOYEE],
              embeddingModel: 'mock-embed-384',
            },
          ],
        },
      },
    });
  }

  // Performance Cycle
  const existingCycle = await prisma.performanceCycle.findFirst({
    where: { organizationId: demoOrg.id, name: `Annual Review ${year}` },
  });
  if (!existingCycle && empIds['PC-005']) {
    const cycle = await prisma.performanceCycle.create({
      data: {
        organizationId: demoOrg.id,
        name: `Annual Review ${year}`,
        startDate: new Date(`${year}-01-01T00:00:00.000Z`),
        endDate: new Date(`${year}-12-31T00:00:00.000Z`),
      },
    });
    await prisma.performanceGoal.create({
      data: {
        organizationId: demoOrg.id,
        cycleId: cycle.id,
        employeeId: empIds['PC-005'],
        title: 'Deliver PeopleCore Payroll Module',
        description: 'Complete integration tests and documentation for payroll workflow.',
        targetDate: new Date(`${year}-11-30T00:00:00.000Z`),
        progressPct: 65,
        createdBy: superAdmin.id,
      },
    });
  }

  console.log('PeopleCore seed completed idempotently.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
