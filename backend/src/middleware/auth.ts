import { Request, Response, NextFunction } from 'express';
import { OrgStatus, Role } from '@prisma/client';
import { prisma } from '../config/prisma';
import { verifyAccessToken } from '../security/jwt';
import { hasPermission, Permission } from '../security/permissions';
import { ForbiddenError, UnauthorizedError } from '../utils/errors';

export async function requireAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const cookieToken = req.cookies?.pc_access_token as string | undefined;
    const authHeader = req.header('authorization');
    const bearerToken = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : undefined;
    const token = cookieToken || bearerToken;

    if (!token) {
      return next(new UnauthorizedError('Authentication required'));
    }

    const payload = verifyAccessToken(token);

    const user = await prisma.user.findUnique({
      where: { id: payload.sub },
      select: { id: true, isActive: true, isEmailVerified: true },
    });

    if (!user || !user.isActive) {
      return next(new UnauthorizedError('Account is inactive or does not exist'));
    }

    if (payload.role !== 'SUPER_ADMIN') {
      if (!payload.orgId || !payload.membershipId) {
        return next(new UnauthorizedError('Organization membership required'));
      }

      const membership = await prisma.membership.findFirst({
        where: {
          id: payload.membershipId,
          userId: user.id,
          organizationId: payload.orgId,
          isActive: true,
        },
        include: {
          organization: { select: { status: true } },
        },
      });

      if (!membership) {
        return next(new UnauthorizedError('Membership is inactive or revoked'));
      }

      if (membership.organization.status === OrgStatus.SUSPENDED) {
        return next(new ForbiddenError('Your company account is currently suspended.', 'ORG_SUSPENDED'));
      }

      if (membership.organization.status !== OrgStatus.ACTIVE) {
        return next(new ForbiddenError('Company account is pending verification.', 'ORG_PENDING'));
      }
    }

    req.auth = {
      userId: payload.sub,
      email: payload.email,
      orgId: payload.orgId,
      membershipId: payload.membershipId,
      employeeId: payload.employeeId,
      role: payload.role,
    };

    next();
  } catch {
    next(new UnauthorizedError('Invalid or expired authentication token'));
  }
}

export function requireRole(...allowedRoles: Role[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.auth) {
      return next(new UnauthorizedError('Authentication required'));
    }
    if (!allowedRoles.includes(req.auth.role)) {
      return next(new ForbiddenError('You do not have permission to access this resource'));
    }
    next();
  };
}

export function requirePermission(permission: Permission) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.auth) {
      return next(new UnauthorizedError('Authentication required'));
    }
    if (!hasPermission(req.auth.role, permission)) {
      return next(new ForbiddenError(`Missing required permission: ${permission}`));
    }
    next();
  };
}

export function requireTenant(req: Request, _res: Response, next: NextFunction): void {
  if (!req.auth || !req.auth.orgId) {
    return next(new ForbiddenError('Tenant organization context is required'));
  }
  next();
}

export async function assertCanManageEmployee(
  actor: NonNullable<Request['auth']>,
  targetEmployeeId: string
): Promise<{ id: string; organizationId: string; reportingManagerId: string | null }> {
  const employee = await prisma.employee.findFirst({
    where: {
      id: targetEmployeeId,
      organizationId: actor.orgId ?? undefined,
    },
    select: {
      id: true,
      organizationId: true,
      reportingManagerId: true,
    },
  });

  if (!employee) {
    throw new ForbiddenError('Employee not found in your organization');
  }

  if (actor.role === 'COMPANY_ADMIN' || actor.role === 'HR_OFFICER' || actor.role === 'PAYROLL_SPECIALIST') {
    return employee;
  }

  if (actor.role === 'MANAGER') {
    if (employee.reportingManagerId === actor.employeeId || employee.id === actor.employeeId) {
      return employee;
    }
    throw new ForbiddenError('You can only access employees in your reporting team');
  }

  if (employee.id === actor.employeeId) {
    return employee;
  }

  throw new ForbiddenError('You do not have permission to access this employee');
}
