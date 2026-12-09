import { Router, Request, Response, NextFunction } from 'express';
import PDFDocument from 'pdfkit';
import { Role } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { requireAuth, requireTenant } from '../../middleware/auth';
import { ForbiddenError, NotFoundError } from '../../utils/errors';
import { recordAudit } from '../../services/audit.service';

export const payslipRouter = Router();

payslipRouter.use(requireAuth, requireTenant);

payslipRouter.get('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const orgId = req.auth!.orgId!;
    const scopeSelf = req.query.scope === 'self';
    const isPayrollOrAdmin =
      req.auth!.role === Role.COMPANY_ADMIN || req.auth!.role === Role.PAYROLL_SPECIALIST;

    const where: Record<string, unknown> = { organizationId: orgId };
    if (scopeSelf || !isPayrollOrAdmin) {
      where.employeeId = req.auth!.employeeId ?? '__none__';
      where.isPublished = true;
    }

    const payslips = await prisma.payslip.findMany({
      where,
      include: {
        employee: { select: { id: true, fullName: true, employeeCode: true } },
      },
      orderBy: [{ year: 'desc' }, { month: 'desc' }],
      take: 60,
    });
    res.json({ payslips });
  } catch (err) {
    next(err);
  }
});

payslipRouter.get('/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const orgId = req.auth!.orgId!;
    const payslip = await prisma.payslip.findFirst({
      where: { id: String(req.params.id), organizationId: orgId },
    });
    if (!payslip) throw new NotFoundError('Payslip not found');

    const isPayrollOrAdmin =
      req.auth!.role === Role.COMPANY_ADMIN || req.auth!.role === Role.PAYROLL_SPECIALIST;

    if (!isPayrollOrAdmin && (payslip.employeeId !== req.auth!.employeeId || !payslip.isPublished)) {
      throw new ForbiddenError('You do not have permission to view this payslip.');
    }

    res.json({ payslip });
  } catch (err) {
    next(err);
  }
});

payslipRouter.get('/:id/pdf', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const orgId = req.auth!.orgId!;
    const payslip = await prisma.payslip.findFirst({
      where: { id: String(req.params.id), organizationId: orgId },
    });
    if (!payslip) throw new NotFoundError('Payslip not found');

    const isPayrollOrAdmin =
      req.auth!.role === Role.COMPANY_ADMIN || req.auth!.role === Role.PAYROLL_SPECIALIST;

    if (!isPayrollOrAdmin && (payslip.employeeId !== req.auth!.employeeId || !payslip.isPublished)) {
      throw new ForbiddenError('You do not have permission to view this payslip.');
    }

    const snap = payslip.snapshotJson as {
      organizationName: string;
      employeeName: string;
      employeeCode: string;
      department: string;
      designation: string;
      year: number;
      month: number;
      payableDays: string;
      eligibleDays: string;
      grossEarnings: string;
      totalDeductions: string;
      netPayable: string;
      components: Array<{ code: string; name: string; type: string; amount: string }>;
    };

    await recordAudit({
      organizationId: orgId,
      actorUserId: req.auth!.userId,
      actorRole: req.auth!.role,
      action: 'PAYSLIP_PDF_DOWNLOADED',
      resourceType: 'Payslip',
      resourceId: payslip.id,
      requestId: req.requestId,
      ipAddress: req.ip,
    });

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${payslip.referenceCode}.pdf"`);

    const doc = new PDFDocument({ margin: 48 });
    doc.pipe(res);

    doc.fontSize(20).fillColor('#0f766e').text(snap.organizationName, { align: 'left' });
    doc.fontSize(12).fillColor('#334155').text(`Payslip — ${snap.year}-${String(snap.month).padStart(2, '0')}`);
    doc.fontSize(10).fillColor('#64748b').text(`Reference: ${payslip.referenceCode} | SIMULATION / EDUCATIONAL RECORD`);
    doc.moveDown();

    doc.fontSize(11).fillColor('#0f172a');
    doc.text(`Employee: ${snap.employeeName} (${snap.employeeCode})`);
    doc.text(`Department: ${snap.department} | Designation: ${snap.designation}`);
    doc.text(`Payable Days: ${snap.payableDays} / ${snap.eligibleDays}`);
    doc.moveDown();

    doc.fontSize(12).text('Earnings & Deductions', { underline: true });
    doc.moveDown(0.5);
    for (const c of snap.components) {
      doc.fontSize(10).text(`${c.type.padEnd(10)} | ${c.name} (${c.code}): INR ${c.amount}`);
    }
    doc.moveDown();
    doc.fontSize(11).text(`Gross Earnings: INR ${snap.grossEarnings}`);
    doc.text(`Total Deductions: INR ${snap.totalDeductions}`);
    doc.fontSize(13).fillColor('#0f766e').text(`Net Payable: INR ${snap.netPayable}`);

    doc.end();
  } catch (err) {
    next(err);
  }
});
