import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { EmploymentType, InvitationStatus, OrgStatus, Role } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { env } from '../../config/env';
import { generateOpaqueToken, hashPassword, hashToken } from '../../utils/crypto';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../../utils/errors';
import { requireAuth, requirePermission, requireTenant } from '../../middleware/auth';
import { PERMISSIONS } from '../../security/permissions';
import { recordAudit } from '../../services/audit.service';
import { buildEmailTemplate, sendTransactionalEmail } from '../../integrations/brevo';

export const invitationRouter = Router();

const createInvitationSchema = z.object({
  fullName: z.string().min(2).max(120),
  email: z.string().email(),
  employeeCode: z.string().min(2).max(32),
  role: z.enum(['COMPANY_ADMIN', 'HR_OFFICER', 'MANAGER', 'PAYROLL_SPECIALIST', 'EMPLOYEE']),
  departmentId: z.string().optional(),
  designationId: z.string().optional(),
  reportingManagerId: z.string().optional(),
  joiningDate: z.string().datetime().or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)),
  employmentType: z.nativeEnum(EmploymentType).default(EmploymentType.FULL_TIME),
  shiftId: z.string().optional(),
});

const acceptInvitationSchema = z
  .object({
    token: z.string().min(10),
    password: z.string().min(8).max(128),
    confirmPassword: z.string().min(8).max(128),
  })
  .refine((d) => d.password === d.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

invitationRouter.get(
  '/',
  requireAuth,
  requireTenant,
  requirePermission(PERMISSIONS.EMPLOYEE_READ_ALL),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const invitations = await prisma.invitation.findMany({
        where: { organizationId: req.auth!.orgId! },
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          email: true,
          fullName: true,
          employeeCode: true,
          role: true,
          status: true,
          joiningDate: true,
          employmentType: true,
          expiresAt: true,
          acceptedAt: true,
          revokedAt: true,
          createdAt: true,
        },
      });
      res.json({ invitations });
    } catch (err) {
      next(err);
    }
  }
);

invitationRouter.post(
  '/',
  requireAuth,
  requireTenant,
  requirePermission(PERMISSIONS.EMPLOYEE_INVITE_BASIC),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const input = createInvitationSchema.parse(req.body);
      const orgId = req.auth!.orgId!;

      if (input.role !== 'EMPLOYEE' && req.auth!.role !== Role.COMPANY_ADMIN) {
        throw new ForbiddenError('Only Company Administrators can invite HR, Managers, or Payroll Specialists.');
      }

      const email = input.email.toLowerCase().trim();
      const employeeCode = input.employeeCode.trim().toUpperCase();

      const [existingEmpByEmail, existingEmpByCode, existingPendingInvite] = await Promise.all([
        prisma.employee.findUnique({ where: { organizationId_email: { organizationId: orgId, email } } }),
        prisma.employee.findUnique({ where: { organizationId_employeeCode: { organizationId: orgId, employeeCode } } }),
        prisma.invitation.findFirst({
          where: { organizationId: orgId, email, status: { in: [InvitationStatus.PENDING_DELIVERY, InvitationStatus.SENT] } },
        }),
      ]);

      if (existingEmpByEmail) throw new ConflictError('An employee with this email already exists in this organization.');
      if (existingEmpByCode) throw new ConflictError('An employee with this employee code already exists in this organization.');
      if (existingPendingInvite) throw new ConflictError('An active invitation already exists for this email.');

      const rawToken = generateOpaqueToken(32);
      const tokenHash = hashToken(rawToken);
      const expiresAt = new Date(Date.now() + env.INVITATION_EXPIRY_HOURS * 60 * 60 * 1000);
      const joiningDate = new Date(input.joiningDate);

      const { invitation, employee, org } = await prisma.$transaction(async (tx) => {
        const org = await tx.organization.findUniqueOrThrow({ where: { id: orgId } });
        const employee = await tx.employee.create({
          data: {
            organizationId: orgId,
            employeeCode,
            fullName: input.fullName.trim(),
            email,
            departmentId: input.departmentId ?? null,
            designationId: input.designationId ?? null,
            reportingManagerId: input.reportingManagerId ?? null,
            joiningDate,
            employmentType: input.employmentType,
            status: 'INVITED',
          },
        });

        const invitation = await tx.invitation.create({
          data: {
            organizationId: orgId,
            email,
            fullName: input.fullName.trim(),
            employeeCode,
            role: input.role as Role,
            departmentId: input.departmentId ?? null,
            designationId: input.designationId ?? null,
            reportingManagerId: input.reportingManagerId ?? null,
            joiningDate,
            employmentType: input.employmentType,
            shiftId: input.shiftId ?? null,
            tokenHash,
            status: InvitationStatus.PENDING_DELIVERY,
            expiresAt,
            invitedByUserId: req.auth!.userId,
          },
        });

        return { invitation, employee, org };
      });

      const acceptUrl = `${env.FRONTEND_URL}/accept-invitation?token=${encodeURIComponent(rawToken)}`;
      const emailResult = await sendTransactionalEmail({
        organizationId: orgId,
        toEmail: email,
        toName: invitation.fullName,
        subject: `You are invited to join ${org.name} on PeopleCore`,
        templateName: 'employee_invitation',
        htmlContent: buildEmailTemplate(
          `Welcome to ${org.name}`,
          `<p>Hello ${invitation.fullName},</p>
           <p>You have been invited to join <strong>${org.name}</strong> as <strong>${invitation.role}</strong>.</p>
           <p><a href="${acceptUrl}" style="display:inline-block;padding:12px 20px;background:#0f766e;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:600;">Accept Invitation & Create Password</a></p>
           <p>This invitation expires in ${env.INVITATION_EXPIRY_HOURS} hours.</p>`
        ),
      });

      const deliveryStatus =
        emailResult.status === 'SENT' ? InvitationStatus.SENT : InvitationStatus.DELIVERY_FAILED;

      const updatedInvite = await prisma.invitation.update({
        where: { id: invitation.id },
        data: { status: deliveryStatus },
        select: {
          id: true,
          email: true,
          fullName: true,
          employeeCode: true,
          role: true,
          status: true,
          expiresAt: true,
          createdAt: true,
        },
      });

      await recordAudit({
        organizationId: orgId,
        actorUserId: req.auth!.userId,
        actorRole: req.auth!.role,
        action: 'INVITATION_CREATED',
        resourceType: 'Invitation',
        resourceId: invitation.id,
        requestId: req.requestId,
        ipAddress: req.ip,
        afterState: { employeeId: employee.id, role: invitation.role, deliveryStatus },
      });

      res.status(201).json({
        invitation: updatedInvite,
        deliveryMessage:
          emailResult.status === 'SENT'
            ? 'Invitation sent successfully.'
            : 'Invitation created, but email delivery failed. You can retry delivery.',
      });
    } catch (err) {
      next(err);
    }
  }
);

invitationRouter.post(
  '/:id/resend',
  requireAuth,
  requireTenant,
  requirePermission(PERMISSIONS.EMPLOYEE_INVITE_BASIC),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const orgId = req.auth!.orgId!;
      const invitation = await prisma.invitation.findFirst({
        where: { id: String(req.params.id), organizationId: orgId },
        include: { organization: true },
      });

      if (!invitation) throw new NotFoundError('Invitation not found');
      if (invitation.status === InvitationStatus.ACCEPTED || invitation.status === InvitationStatus.REVOKED) {
        throw new BadRequestError('Cannot resend an accepted or revoked invitation.');
      }

      const rawToken = generateOpaqueToken(32);
      const tokenHash = hashToken(rawToken);
      const expiresAt = new Date(Date.now() + env.INVITATION_EXPIRY_HOURS * 60 * 60 * 1000);

      await prisma.invitation.update({
        where: { id: invitation.id },
        data: { tokenHash, expiresAt, status: InvitationStatus.PENDING_DELIVERY },
      });

      const acceptUrl = `${env.FRONTEND_URL}/accept-invitation?token=${encodeURIComponent(rawToken)}`;
      const emailResult = await sendTransactionalEmail({
        organizationId: orgId,
        toEmail: invitation.email,
        toName: invitation.fullName,
        subject: `Reminder: Join ${invitation.organization.name} on PeopleCore`,
        templateName: 'employee_invitation',
        htmlContent: buildEmailTemplate(
          `Invitation to ${invitation.organization.name}`,
          `<p>Hello ${invitation.fullName},</p>
           <p>Here is your refreshed invitation link to join <strong>${invitation.organization.name}</strong>.</p>
           <p><a href="${acceptUrl}" style="display:inline-block;padding:12px 20px;background:#0f766e;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:600;">Accept Invitation</a></p>`
        ),
      });

      const status = emailResult.status === 'SENT' ? InvitationStatus.SENT : InvitationStatus.DELIVERY_FAILED;
      await prisma.invitation.update({ where: { id: invitation.id }, data: { status } });

      res.json({ status, message: status === 'SENT' ? 'Invitation resent.' : 'Email delivery failed.' });
    } catch (err) {
      next(err);
    }
  }
);

invitationRouter.post(
  '/:id/revoke',
  requireAuth,
  requireTenant,
  requirePermission(PERMISSIONS.EMPLOYEE_INVITE_BASIC),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const orgId = req.auth!.orgId!;
      const invitation = await prisma.invitation.findFirst({
        where: { id: String(req.params.id), organizationId: orgId },
      });
      if (!invitation) throw new NotFoundError('Invitation not found');
      if (invitation.status === InvitationStatus.ACCEPTED) {
        throw new BadRequestError('Cannot revoke an already accepted invitation.');
      }

      await prisma.invitation.update({
        where: { id: invitation.id },
        data: { status: InvitationStatus.REVOKED, revokedAt: new Date() },
      });

      await recordAudit({
        organizationId: orgId,
        actorUserId: req.auth!.userId,
        actorRole: req.auth!.role,
        action: 'INVITATION_REVOKED',
        resourceType: 'Invitation',
        resourceId: invitation.id,
        requestId: req.requestId,
        ipAddress: req.ip,
      });

      res.json({ message: 'Invitation revoked.' });
    } catch (err) {
      next(err);
    }
  }
);

invitationRouter.post('/accept', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const input = acceptInvitationSchema.parse(req.body);
    const tokenHash = hashToken(input.token);

    const invitation = await prisma.invitation.findUnique({
      where: { tokenHash },
      include: { organization: true },
    });

    if (!invitation) {
      throw new BadRequestError('Invalid invitation link.', 'INVALID_INVITATION');
    }
    if (invitation.status === InvitationStatus.REVOKED || invitation.revokedAt) {
      throw new BadRequestError('This invitation has been revoked.', 'INVITATION_REVOKED');
    }
    if (invitation.status === InvitationStatus.ACCEPTED || invitation.acceptedAt) {
      throw new BadRequestError('This invitation has already been accepted.', 'INVITATION_USED');
    }
    if (invitation.expiresAt < new Date()) {
      await prisma.invitation.update({
        where: { id: invitation.id },
        data: { status: InvitationStatus.EXPIRED },
      });
      throw new BadRequestError('This invitation has expired. Request a new invitation.', 'INVITATION_EXPIRED');
    }
    if (invitation.organization.status !== OrgStatus.ACTIVE) {
      throw new ForbiddenError('The organization for this invitation is not active.');
    }

    const passwordHash = await hashPassword(input.password);

    await prisma.$transaction(async (tx) => {
      const claimed = await tx.invitation.updateMany({
        where: { id: invitation.id, acceptedAt: null, revokedAt: null },
        data: { status: InvitationStatus.ACCEPTED, acceptedAt: new Date() },
      });
      if (claimed.count === 0) {
        throw new BadRequestError('This invitation has already been consumed.');
      }

      let user = await tx.user.findUnique({ where: { email: invitation.email } });
      if (!user) {
        user = await tx.user.create({
          data: {
            email: invitation.email,
            fullName: invitation.fullName,
            passwordHash,
            isEmailVerified: true,
            isActive: true,
          },
        });
      }

      const membership = await tx.membership.create({
        data: {
          userId: user.id,
          organizationId: invitation.organizationId,
          role: invitation.role,
          isActive: true,
        },
      });

      const employee = await tx.employee.update({
        where: {
          organizationId_email: {
            organizationId: invitation.organizationId,
            email: invitation.email,
          },
        },
        data: {
          membershipId: membership.id,
          status: 'ONBOARDING',
        },
      });

      if (invitation.shiftId) {
        await tx.shiftAssignment.create({
          data: {
            organizationId: invitation.organizationId,
            employeeId: employee.id,
            shiftId: invitation.shiftId,
            effectiveFrom: invitation.joiningDate,
          },
        });
      }
    });

    await recordAudit({
      organizationId: invitation.organizationId,
      action: 'INVITATION_ACCEPTED',
      resourceType: 'Invitation',
      resourceId: invitation.id,
      requestId: req.requestId,
      ipAddress: req.ip,
    });

    res.json({ message: 'Account activated successfully. You can now sign in.' });
  } catch (err) {
    next(err);
  }
});
