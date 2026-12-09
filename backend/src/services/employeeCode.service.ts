import { Prisma } from '@prisma/client';

function deriveBasePrefix(companyName: string): string {
  const words = companyName
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  if (words.length >= 2) {
    return (words[0][0] + words[1][0]).toUpperCase();
  }
  const single = words[0] || 'ORG';
  // Extract capital letters if CamelCase (e.g. TechGini -> TG, DemoCorp -> DC)
  const caps = single.replace(/[^A-Z]/g, '');
  if (caps.length >= 2) {
    return caps.slice(0, 3);
  }
  return single.slice(0, 2).toUpperCase().padEnd(2, 'X');
}

export async function generateUniqueOrgPrefix(
  tx: Prisma.TransactionClient,
  companyName: string
): Promise<string> {
  const base = deriveBasePrefix(companyName);
  let candidate = base;
  let suffix = 2;

  // Collision-safe uniqueness check
  // eslint-disable-next-line no-constant-condition
  while (true) {
    const existing = await tx.organization.findUnique({
      where: { employeeCodePrefix: candidate },
      select: { id: true },
    });
    if (!existing) return candidate;
    candidate = `${base}${suffix}`;
    suffix++;
  }
}

export async function allocateNextEmployeeCode(
  tx: Prisma.TransactionClient,
  organizationId: string
): Promise<{ employeeCode: string; employeeSeq: number; prefix: string }> {
  // Atomic row-level increment in PostgreSQL
  const rows = await tx.$queryRaw<Array<{ employeeCodePrefix: string | null; lastEmployeeSeq: number }>>`
    UPDATE "Organization"
    SET "lastEmployeeSeq" = "lastEmployeeSeq" + 1
    WHERE "id" = ${organizationId}
    RETURNING "employeeCodePrefix", "lastEmployeeSeq"
  `;

  if (!rows.length) {
    throw new Error('Organization not found while allocating employee code');
  }

  let prefix = rows[0].employeeCodePrefix;
  if (!prefix) {
    const org = await tx.organization.findUniqueOrThrow({
      where: { id: organizationId },
      select: { name: true },
    });
    prefix = await generateUniqueOrgPrefix(tx, org.name);
    await tx.organization.update({
      where: { id: organizationId },
      data: { employeeCodePrefix: prefix },
    });
  }

  const seq = rows[0].lastEmployeeSeq;
  const seqStr = String(seq).padStart(4, '0');
  return {
    employeeCode: `${prefix}-EMP-${seqStr}`,
    employeeSeq: seq,
    prefix,
  };
}
