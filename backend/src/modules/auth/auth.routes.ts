import { Router, Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import { z } from 'zod';
import rateLimit from 'express-rate-limit';
import { OrgStatus, Role } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { env } from '../../config/env';
import {
  generateOpaqueToken,
  hashPassword,
  hashToken,
  verifyPassword,
} from '../../utils/crypto';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  UnauthorizedError,
} from '../../utils/errors';
import { signAccessToken, signRefreshToken, verifyRefreshToken } from '../../security/jwt';
import { ROLE_PERMISSION_MATRIX } from '../../security/permissions';
import { requireAuth } from '../../middleware/auth';
import { issueCsrfCookie } from '../../middleware/csrf';
import { recordAudit } from '../../services/audit.service';
import { allocateNextEmployeeCode, generateUniqueOrgPrefix } from '../../services/employeeCode.service';
import { buildEmailTemplate, sendTransactionalEmail } from '../../integrations/brevo';

export const authRouter = Router();

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: {
      code: 'RATE_LIMITED',
      message: 'Too many authentication attempts. Please try again later.',
    },
  },
});

const registerCompanySchema = z
  .object({
    companyName: z.string().min(2).max(120),
    slug: z
      .string()
      .min(2)
      .max(60)
      .regex(/^[a-z0-9-]+$/, 'Slug may only contain lowercase letters, numbers, and hyphens'),
    industry: z.string().min(2).max(80).optional(),
    companySize: z.string().min(1).max(40).optional(),
    country: z.string().min(2).max(80).default('India'),
    timezone: z.string().min(2).max(64).default('Asia/Kolkata'),
    ownerFullName: z.string().min(2).max(120),
    workEmail: z.string().email(),
    password: z.string().min(8).max(128),
    confirmPassword: z.string().min(8).max(128),
    termsAccepted: z.literal(true, {
      errorMap: () => ({ message: 'You must accept the terms of service' }),
    }),
  })
  .refine((d) => d.password === d.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

const verifyEmailSchema = z.object({
  token: z.string().min(10),
});

const forgotPasswordSchema = z.object({
  email: z.string().email(),
});

const resetPasswordSchema = z
  .object({
    token: z.string().min(10),
    newPassword: z.string().min(8).max(128),
    confirmPassword: z.string().min(8).max(128),
  })
  .refine((d) => d.newPassword === d.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1),
    newPassword: z.string().min(8).max(128),
    confirmPassword: z.string().min(8).max(128),
  })
  .refine((d) => d.newPassword === d.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

function setAuthCookies(res: Response, accessToken: string, refreshToken: string): void {
  const isProd = env.NODE_ENV === 'production';
  res.cookie('pc_access_token', accessToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isProd,
    maxAge: 15 * 60 * 1000,
    path: '/',
  });
  res.cookie('pc_refresh_token', refreshToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isProd,
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/api/v1/auth',
  });
  issueCsrfCookie(res);
}

function clearAuthCookies(res: Response): void {
  res.clearCookie('pc_access_token', { path: '/' });
  res.clearCookie('pc_refresh_token', { path: '/api/v1/auth' });
  res.clearCookie('pc_csrf_token', { path: '/' });
}

authRouter.post('/register-company', authLimiter, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const input = registerCompanySchema.parse(req.body);
    const email = input.workEmail.toLowerCase().trim();
    const slug = input.slug.toLowerCase().trim();

    const [existingOrg, existingUser] = await Promise.all([
      prisma.organization.findUnique({ where: { slug } }),
      prisma.user.findUnique({ where: { email } }),
    ]);

    if (existingOrg) {
      throw new ConflictError('An organization with this slug already exists.');
    }
    if (existingUser) {
      throw new ConflictError('An account with this work email already exists.');
    }

    const passwordHash = await hashPassword(input.password);
    const rawToken = generateOpaqueToken(32);
    const tokenHash = hashToken(rawToken);
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

    const created = await prisma.$transaction(async (tx) => {
      const prefix = await generateUniqueOrgPrefix(tx, input.companyName.trim());
      const org = await tx.organization.create({
        data: {
          name: input.companyName.trim(),
          slug,
          industry: input.industry?.trim() ?? null,
          companySize: input.companySize?.trim() ?? null,
          country: input.country,
          timezone: input.timezone,
          employeeCodePrefix: prefix,
          status: OrgStatus.PENDING_VERIFICATION,
        },
      });

      await tx.organizationSettings.create({
        data: {
          organizationId: org.id,
        },
      });

      const user = await tx.user.create({
        data: {
          email,
          fullName: input.ownerFullName.trim(),
          passwordHash,
          isEmailVerified: false,
          isActive: true,
        },
      });

      const membership = await tx.membership.create({
        data: {
          userId: user.id,
          organizationId: org.id,
          role: Role.COMPANY_ADMIN,
          isActive: true,
        },
      });

      const { employeeCode, employeeSeq } = await allocateNextEmployeeCode(tx, org.id);

      await tx.employee.create({
        data: {
          organizationId: org.id,
          membershipId: membership.id,
          employeeCode,
          employeeSeq,
          fullName: user.fullName,
          email,
          joiningDate: new Date(),
          status: 'ACTIVE',
        },
      });

      await tx.emailVerificationToken.create({
        data: {
          userId: user.id,
          tokenHash,
          expiresAt,
        },
      });

      return { org, user };
    });

    const verifyUrl = `${env.FRONTEND_URL}/verify-email?token=${encodeURIComponent(rawToken)}`;
    const emailResult = await sendTransactionalEmail({
      organizationId: created.org.id,
      toEmail: email,
      toName: created.user.fullName,
      subject: `Verify your PeopleCore company account — ${created.org.name}`,
      templateName: 'company_verification',
      htmlContent: buildEmailTemplate(
        'Verify your PeopleCore organization',
        `<p>Hello ${created.user.fullName},</p>
         <p>Thank you for registering <strong>${created.org.name}</strong> on PeopleCore.</p>
         <p><a href="${verifyUrl}" style="display:inline-block;padding:12px 20px;background:#0f766e;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:600;">Verify Email & Activate Company</a></p>
         <p>This link expires in 24 hours.</p>`
      ),
    });

    await recordAudit({
      organizationId: created.org.id,
      actorUserId: created.user.id,
      actorRole: Role.COMPANY_ADMIN,
      action: 'ORGANIZATION_REGISTERED',
      resourceType: 'Organization',
      resourceId: created.org.id,
      requestId: req.requestId,
      ipAddress: req.ip,
      afterState: { slug: created.org.slug, emailDelivery: emailResult.status },
    });

    res.status(201).json({
      message: 'Company registered. Please verify your email to activate your workspace.',
      organization: {
        id: created.org.id,
        name: created.org.name,
        slug: created.org.slug,
        status: created.org.status,
      },
      emailDeliveryStatus: emailResult.status,
    });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/verify-email', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { token } = verifyEmailSchema.parse(req.body);
    const tokenHash = hashToken(token);

    const record = await prisma.emailVerificationToken.findUnique({
      where: { tokenHash },
      include: {
        user: {
          include: { memberships: true },
        },
      },
    });

    if (!record || record.usedAt || record.expiresAt < new Date()) {
      throw new BadRequestError('Verification token is invalid or has expired.', 'INVALID_TOKEN');
    }

    await prisma.$transaction(async (tx) => {
      const updated = await tx.emailVerificationToken.updateMany({
        where: { id: record.id, usedAt: null },
        data: { usedAt: new Date() },
      });
      if (updated.count === 0) {
        throw new BadRequestError('Verification token has already been used.', 'TOKEN_USED');
      }

      await tx.user.update({
        where: { id: record.userId },
        data: { isEmailVerified: true },
      });

      const orgIds = record.user.memberships.map((m) => m.organizationId);
      if (orgIds.length > 0) {
        await tx.organization.updateMany({
          where: { id: { in: orgIds }, status: OrgStatus.PENDING_VERIFICATION },
          data: { status: OrgStatus.ACTIVE },
        });
      }
    });

    await recordAudit({
      actorUserId: record.userId,
      action: 'EMAIL_VERIFIED',
      resourceType: 'User',
      resourceId: record.userId,
      requestId: req.requestId,
      ipAddress: req.ip,
    });

    res.json({ message: 'Email verified and organization activated. You can now sign in.' });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/login', authLimiter, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const input = loginSchema.parse(req.body);
    const email = input.email.toLowerCase().trim();

    const user = await prisma.user.findUnique({
      where: { email },
      include: {
        memberships: {
          where: { isActive: true },
          include: {
            organization: true,
            employee: { select: { id: true, status: true } },
          },
        },
      },
    });

    if (!user) {
      throw new UnauthorizedError('Incorrect email or password.');
    }

    if (user.lockedUntil && user.lockedUntil > new Date()) {
      throw new ForbiddenError('Account temporarily locked due to repeated failed login attempts.', 'ACCOUNT_LOCKED');
    }

    const passwordValid = await verifyPassword(input.password, user.passwordHash);
    if (!passwordValid) {
      const nextCount = user.failedLoginCount + 1;
      const shouldLock = nextCount >= 5;
      await prisma.user.update({
        where: { id: user.id },
        data: {
          failedLoginCount: nextCount,
          lockedUntil: shouldLock ? new Date(Date.now() + 15 * 60 * 1000) : null,
        },
      });
      throw new UnauthorizedError('Incorrect email or password.');
    }

    if (!user.isActive) {
      throw new ForbiddenError('Your user account has been deactivated.');
    }

    if (!user.isEmailVerified) {
      throw new ForbiddenError('Please verify your email address before signing in.', 'EMAIL_UNVERIFIED');
    }

    const activeMembership = user.memberships[0] ?? null;
    if (!activeMembership) {
      throw new ForbiddenError('No active organization membership found.');
    }

    if (activeMembership.role !== Role.SUPER_ADMIN) {
      if (activeMembership.organization.status === OrgStatus.SUSPENDED) {
        throw new ForbiddenError('Your company account is currently suspended.', 'ORG_SUSPENDED');
      }
      if (activeMembership.organization.status !== OrgStatus.ACTIVE) {
        throw new ForbiddenError('Your company account is pending verification.', 'ORG_PENDING');
      }
    }

    const sessionId = crypto.randomUUID();
    const familyId = crypto.randomUUID();
    const refreshToken = signRefreshToken({ sub: user.id, sessionId, familyId });
    const accessToken = signAccessToken({
      sub: user.id,
      email: user.email,
      orgId: activeMembership.role === Role.SUPER_ADMIN ? null : activeMembership.organizationId,
      membershipId: activeMembership.id,
      employeeId: activeMembership.employee?.id ?? null,
      role: activeMembership.role,
    });

    await prisma.$transaction([
      prisma.user.update({
        where: { id: user.id },
        data: {
          failedLoginCount: 0,
          lockedUntil: null,
          lastLoginAt: new Date(),
        },
      }),
      prisma.refreshSession.create({
        data: {
          id: sessionId,
          userId: user.id,
          tokenHash: hashToken(refreshToken),
          familyId,
          expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
          userAgent: req.header('user-agent') ?? null,
          ipAddress: req.ip ?? null,
        },
      }),
    ]);

    setAuthCookies(res, accessToken, refreshToken);

    await recordAudit({
      organizationId: activeMembership.role === Role.SUPER_ADMIN ? null : activeMembership.organizationId,
      actorUserId: user.id,
      actorRole: activeMembership.role,
      action: 'USER_LOGIN',
      resourceType: 'User',
      resourceId: user.id,
      requestId: req.requestId,
      ipAddress: req.ip,
    });

    res.json({
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        role: activeMembership.role,
        organizationId: activeMembership.role === Role.SUPER_ADMIN ? null : activeMembership.organizationId,
        organizationName: activeMembership.organization.name,
        employeeId: activeMembership.employee?.id ?? null,
        permissions: ROLE_PERMISSION_MATRIX[activeMembership.role],
      },
    });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/refresh', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const rawRefresh = req.cookies?.pc_refresh_token as string | undefined;
    if (!rawRefresh) {
      throw new UnauthorizedError('Refresh token missing');
    }

    const payload = verifyRefreshToken(rawRefresh);
    const tokenHash = hashToken(rawRefresh);

    const session = await prisma.refreshSession.findUnique({
      where: { id: payload.sessionId },
      include: {
        user: {
          include: {
            memberships: {
              where: { isActive: true },
              include: { organization: true, employee: { select: { id: true } } },
            },
          },
        },
      },
    });

    if (!session || session.tokenHash !== tokenHash) {
      throw new UnauthorizedError('Invalid refresh session');
    }

    // Reuse detection: if session was already revoked, revoke whole family
    if (session.revokedAt) {
      await prisma.refreshSession.updateMany({
        where: { familyId: session.familyId },
        data: { revokedAt: new Date() },
      });
      clearAuthCookies(res);
      throw new UnauthorizedError('Refresh token reuse detected. Session revoked.');
    }

    if (session.expiresAt < new Date() || !session.user.isActive) {
      throw new UnauthorizedError('Refresh session expired');
    }

    const membership = session.user.memberships[0];
    if (!membership) {
      throw new UnauthorizedError('No active membership');
    }

    const newSessionId = crypto.randomUUID();
    const newRefresh = signRefreshToken({
      sub: session.userId,
      sessionId: newSessionId,
      familyId: session.familyId,
    });
    const newAccess = signAccessToken({
      sub: session.userId,
      email: session.user.email,
      orgId: membership.role === Role.SUPER_ADMIN ? null : membership.organizationId,
      membershipId: membership.id,
      employeeId: membership.employee?.id ?? null,
      role: membership.role,
    });

    await prisma.$transaction([
      prisma.refreshSession.update({
        where: { id: session.id },
        data: { revokedAt: new Date(), replacedBy: newSessionId },
      }),
      prisma.refreshSession.create({
        data: {
          id: newSessionId,
          userId: session.userId,
          tokenHash: hashToken(newRefresh),
          familyId: session.familyId,
          expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
          userAgent: req.header('user-agent') ?? null,
          ipAddress: req.ip ?? null,
        },
      }),
    ]);

    setAuthCookies(res, newAccess, newRefresh);
    res.json({ message: 'Session refreshed' });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/logout', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const rawRefresh = req.cookies?.pc_refresh_token as string | undefined;
    if (rawRefresh) {
      await prisma.refreshSession.updateMany({
        where: { tokenHash: hashToken(rawRefresh), revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
    clearAuthCookies(res);
    res.json({ message: 'Logged out successfully' });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/forgot-password', authLimiter, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { email } = forgotPasswordSchema.parse(req.body);
    const normalized = email.toLowerCase().trim();
    const user = await prisma.user.findUnique({ where: { email: normalized } });

    if (user && user.isActive) {
      const rawToken = generateOpaqueToken(32);
      await prisma.passwordResetToken.create({
        data: {
          userId: user.id,
          tokenHash: hashToken(rawToken),
          expiresAt: new Date(Date.now() + env.PASSWORD_RESET_EXPIRY_MINUTES * 60 * 1000),
        },
      });
      const resetUrl = `${env.FRONTEND_URL}/reset-password?token=${encodeURIComponent(rawToken)}`;
      await sendTransactionalEmail({
        toEmail: user.email,
        toName: user.fullName,
        subject: 'PeopleCore Password Reset Request',
        templateName: 'password_reset',
        htmlContent: buildEmailTemplate(
          'Reset your password',
          `<p>Hello ${user.fullName},</p>
           <p>Use the link below to reset your password. It expires in ${env.PASSWORD_RESET_EXPIRY_MINUTES} minutes.</p>
           <p><a href="${resetUrl}" style="display:inline-block;padding:12px 20px;background:#0f766e;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:600;">Reset Password</a></p>`
        ),
      });
    }

    // Enumeration-safe response
    res.json({
      message: 'If an account exists for that email, a password reset link has been sent.',
    });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/reset-password', authLimiter, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const input = resetPasswordSchema.parse(req.body);
    const tokenHash = hashToken(input.token);

    const record = await prisma.passwordResetToken.findUnique({ where: { tokenHash } });
    if (!record || record.usedAt || record.expiresAt < new Date()) {
      throw new BadRequestError('Password reset token is invalid or expired.', 'INVALID_TOKEN');
    }

    const newHash = await hashPassword(input.newPassword);
    await prisma.$transaction([
      prisma.passwordResetToken.update({
        where: { id: record.id },
        data: { usedAt: new Date() },
      }),
      prisma.user.update({
        where: { id: record.userId },
        data: { passwordHash: newHash, failedLoginCount: 0, lockedUntil: null },
      }),
      prisma.refreshSession.updateMany({
        where: { userId: record.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);

    await recordAudit({
      actorUserId: record.userId,
      action: 'PASSWORD_RESET',
      resourceType: 'User',
      resourceId: record.userId,
      requestId: req.requestId,
      ipAddress: req.ip,
    });

    res.json({ message: 'Password reset successful. Please sign in with your new password.' });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/change-password', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const input = changePasswordSchema.parse(req.body);
    const user = await prisma.user.findUnique({ where: { id: req.auth!.userId } });
    if (!user) throw new UnauthorizedError();

    const valid = await verifyPassword(input.currentPassword, user.passwordHash);
    if (!valid) {
      throw new UnauthorizedError('Current password is incorrect.');
    }

    const newHash = await hashPassword(input.newPassword);
    await prisma.$transaction([
      prisma.user.update({
        where: { id: user.id },
        data: { passwordHash: newHash },
      }),
      prisma.refreshSession.updateMany({
        where: { userId: user.id, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);

    await recordAudit({
      organizationId: req.auth!.orgId,
      actorUserId: user.id,
      actorRole: req.auth!.role,
      action: 'PASSWORD_CHANGED',
      resourceType: 'User',
      resourceId: user.id,
      requestId: req.requestId,
      ipAddress: req.ip,
    });

    res.json({ message: 'Password updated successfully.' });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/reauthenticate', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { password } = z.object({ password: z.string().min(1) }).parse(req.body);
    const user = await prisma.user.findUnique({ where: { id: req.auth!.userId } });
    if (!user || !(await verifyPassword(password, user.passwordHash))) {
      throw new UnauthorizedError('Invalid password for re-authentication.');
    }
    res.json({ verified: true, verifiedAt: new Date().toISOString() });
  } catch (err) {
    next(err);
  }
});

authRouter.get('/csrf', (_req: Request, res: Response) => {
  const csrfToken = issueCsrfCookie(res);
  res.json({ csrfToken });
});

authRouter.get('/me', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.auth!.userId },
      select: { id: true, email: true, fullName: true, isEmailVerified: true },
    });
    const org = req.auth!.orgId
      ? await prisma.organization.findUnique({
          where: { id: req.auth!.orgId },
          select: { id: true, name: true, slug: true, timezone: true, currency: true, status: true, logoUrl: true },
        })
      : null;

    res.json({
      user: {
        ...user,
        role: req.auth!.role,
        organizationId: req.auth!.orgId,
        employeeId: req.auth!.employeeId,
        permissions: ROLE_PERMISSION_MATRIX[req.auth!.role],
      },
      organization: org,
    });
  } catch (err) {
    next(err);
  }
});
