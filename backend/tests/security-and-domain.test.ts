import { describe, it, expect } from 'vitest';
import { Role } from '@prisma/client';
import { hasPermission, PERMISSIONS, ROLE_PERMISSION_MATRIX } from '../src/security/permissions';
import { decryptText, encryptText, generateOpaqueToken, hashToken, sha256Json } from '../src/utils/crypto';
import { signAccessToken, verifyAccessToken } from '../src/security/jwt';

describe('RBAC & Permission Matrix', () => {
  it('defines permissions for all 6 PeopleCore roles', () => {
    const roles: Role[] = [
      'SUPER_ADMIN',
      'COMPANY_ADMIN',
      'HR_OFFICER',
      'MANAGER',
      'PAYROLL_SPECIALIST',
      'EMPLOYEE',
    ];
    for (const role of roles) {
      expect(ROLE_PERMISSION_MATRIX[role]).toBeDefined();
      expect(ROLE_PERMISSION_MATRIX[role].length).toBeGreaterThan(0);
    }
  });

  it('prevents HR_OFFICER and MANAGER from having unrestricted SALARY_READ_ALL or PAYROLL_APPROVE', () => {
    expect(hasPermission('HR_OFFICER', PERMISSIONS.SALARY_READ_ALL)).toBe(false);
    expect(hasPermission('HR_OFFICER', PERMISSIONS.PAYROLL_APPROVE)).toBe(false);
    expect(hasPermission('MANAGER', PERMISSIONS.SALARY_READ_ALL)).toBe(false);
    expect(hasPermission('PAYROLL_SPECIALIST', PERMISSIONS.PAYROLL_APPROVE)).toBe(false);
    expect(hasPermission('COMPANY_ADMIN', PERMISSIONS.PAYROLL_APPROVE)).toBe(true);
  });

  it('prevents SUPER_ADMIN from routine tenant salary access', () => {
    expect(hasPermission('SUPER_ADMIN', PERMISSIONS.SALARY_READ_ALL)).toBe(false);
    expect(hasPermission('SUPER_ADMIN', PERMISSIONS.PLATFORM_ORGS_MANAGE)).toBe(true);
  });
});

describe('Cryptography & Token Integrity', () => {
  it('hashes tokens deterministically and never equals raw token', () => {
    const raw = generateOpaqueToken(32);
    const hashed = hashToken(raw);
    expect(hashed).not.toEqual(raw);
    expect(hashToken(raw)).toEqual(hashed);
    expect(hashed.length).toBe(64);
  });

  it('encrypts and decrypts payloads using AES-256-GCM', () => {
    const secret = 'sensitive-oauth-token-123';
    const cipher = encryptText(secret);
    expect(cipher).not.toContain(secret);
    expect(decryptText(cipher)).toEqual(secret);
  });

  it('computes canonical JSON SHA-256 hashes for payroll input snapshots', () => {
    const h1 = sha256Json({ b: 2, a: 1 });
    const h2 = sha256Json({ a: 1, b: 2 });
    expect(h1).toEqual(h2);
  });

  it('signs and verifies JWT access tokens', () => {
    const token = signAccessToken({
      sub: 'user-1',
      email: 'emp@demo.peoplecore.example',
      orgId: 'org-1',
      membershipId: 'mem-1',
      employeeId: 'emp-1',
      role: 'EMPLOYEE',
    });
    const decoded = verifyAccessToken(token);
    expect(decoded.sub).toBe('user-1');
    expect(decoded.role).toBe('EMPLOYEE');
  });
});
