import 'dotenv/config';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const [orgs, users, memberships, employees, depts, desigs, shifts, holidays, leaveTypes, leaveBalances, salaryStructs, knowledgeDocs, cycles] =
    await Promise.all([
      prisma.organization.count(),
      prisma.user.count(),
      prisma.membership.count(),
      prisma.employee.count(),
      prisma.department.count(),
      prisma.designation.count(),
      prisma.shift.count(),
      prisma.holiday.count(),
      prisma.leaveType.count(),
      prisma.leaveBalance.count(),
      prisma.salaryStructure.count(),
      prisma.knowledgeDocument.count(),
      prisma.performanceCycle.count(),
    ]);

  console.log(
    JSON.stringify(
      {
        orgs,
        users,
        memberships,
        employees,
        depts,
        desigs,
        shifts,
        holidays,
        leaveTypes,
        leaveBalances,
        salaryStructs,
        knowledgeDocs,
        cycles,
      },
      null,
      2
    )
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
