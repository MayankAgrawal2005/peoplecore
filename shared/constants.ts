/**
 * Shared PeopleCore domain constants and contract types.
 */
export const ROLES = [
  'SUPER_ADMIN',
  'COMPANY_ADMIN',
  'HR_OFFICER',
  'MANAGER',
  'PAYROLL_SPECIALIST',
  'EMPLOYEE',
] as const;

export type Role = (typeof ROLES)[number];

export const EMPLOYEE_STATUSES = [
  'INVITED',
  'ONBOARDING',
  'ACTIVE',
  'ON_NOTICE',
  'OFFBOARDED',
  'INACTIVE',
] as const;

export type EmployeeStatus = (typeof EMPLOYEE_STATUSES)[number];

export const PAYROLL_STATUSES = [
  'DRAFT',
  'VALIDATING',
  'CALCULATING',
  'CALCULATED',
  'UNDER_REVIEW',
  'APPROVED',
  'PUBLISHED',
  'CLOSED',
  'FAILED',
] as const;

export type PayrollStatus = (typeof PAYROLL_STATUSES)[number];

export const REVIEW_STATUSES = [
  'DRAFT',
  'SELF_ASSESSMENT',
  'MANAGER_REVIEW',
  'HR_REVIEW',
  'PUBLISHED',
  'ACKNOWLEDGED',
] as const;

export type ReviewStatus = (typeof REVIEW_STATUSES)[number];
