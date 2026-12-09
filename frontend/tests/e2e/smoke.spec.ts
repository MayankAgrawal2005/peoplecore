import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';

function getSeedPassword(): string {
  if (process.env.SEED_PASSWORD) return process.env.SEED_PASSWORD;
  const envPath = path.resolve(__dirname, '../../../backend/.env');
  if (fs.existsSync(envPath)) {
    const lines = fs.readFileSync(envPath, 'utf-8').split(/\r?\n/);
    for (const l of lines) {
      if (l.startsWith('SEED_PASSWORD=')) {
        return l.split('=', 2)[1].trim().replace(/^["']|["']$/g, '');
      }
    }
  }
  return '12345678';
}

const VIEWPORTS = [
  { name: 'mobile', width: 390, height: 844 },
  { name: 'tablet', width: 768, height: 1024 },
  { name: 'desktop', width: 1440, height: 900 },
];

const ARTIFACT_DIR = 'C:/Users/agraw/.gemini/antigravity/brain/3bfdbada-c219-4178-849f-8066c2706b7a';

for (const vp of VIEWPORTS) {
  test(`landing and login pages render without horizontal overflow at ${vp.name} (${vp.width}px)`, async ({ page }) => {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await page.goto('/');
    await expect(page.getByText('Workforce Operations')).toBeVisible();
    if (vp.width === 1440) {
      await page.screenshot({ path: `${ARTIFACT_DIR}/screenshot-landing.png` });
    }

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    expect(overflow).toBe(false);

    await page.goto('/login');
    await expect(page.getByRole('heading', { name: /Sign in/i })).toBeVisible();
    if (vp.width === 1440) {
      await page.screenshot({ path: `${ARTIFACT_DIR}/screenshot-login.png` });
    }
  });
}

test('invalid login shows 2s auto-dismissing toast without permanent banner', async ({ page }) => {
  await page.goto('/login');
  await page.fill('#email', 'employee@demo.peoplecore.example');
  await page.fill('#password', 'wrong-password-123');
  await page.click('button[type="submit"]');

  const toast = page.getByText('Incorrect email or password.');
  await expect(toast).toBeVisible({ timeout: 5000 });
  // Auto-dismiss after ~2000ms
  await expect(toast).toBeHidden({ timeout: 4500 });
});

test('Super Admin dashboard renders TechNova and all real modules without placeholders', async ({ page }) => {
  const pw = getSeedPassword();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/login');
  await page.fill('#email', 'superadmin@peoplecore.example');
  await page.fill('#password', pw);
  await page.click('button[type="submit"]');

  await page.waitForURL('**/dashboard/super-admin', { timeout: 15000 });
  await expect(page.getByText('Platform Command Center')).toBeVisible();

  await page.getByRole('button', { name: 'Organizations' }).click();
  await expect(page.getByText('TechNova', { exact: true })).toBeVisible({ timeout: 10000 });
  await expect(page.getByText('DemoCorp Technologies')).toBeVisible();
  await page.screenshot({ path: `${ARTIFACT_DIR}/screenshot-super-admin-orgs.png` });

  for (const tabName of ['Platform Users', 'Integrations', 'Background Jobs', 'Audit Logs', 'System Health', 'AI Operations']) {
    await page.getByRole('button', { name: tabName }).click();
    await expect(page.getByText(/Operational telemetry view/i)).toHaveCount(0);
    if (tabName === 'Background Jobs' || tabName === 'Audit Logs') {
      const theadPosition = await page.locator('thead').first().evaluate((el) => getComputedStyle(el).position);
      expect(theadPosition).toBe('sticky');
    }
  }
});

test('Company Admin, HR, Manager, Payroll, and Employee dashboards load real data', async ({ page }) => {
  test.setTimeout(90000);
  const pw = getSeedPassword();
  await page.setViewportSize({ width: 1440, height: 900 });

  const checks: Array<{ email: string; urlPart: string; expectedText: string }> = [
    { email: 'admin@demo.peoplecore.example', urlPart: '/dashboard/company-admin', expectedText: 'Company Setup Checklist' },
    { email: 'hr@demo.peoplecore.example', urlPart: '/dashboard/hr', expectedText: 'Total Headcount' },
    { email: 'manager@demo.peoplecore.example', urlPart: '/dashboard/manager', expectedText: 'Team Leave Approvals' },
    { email: 'payroll@demo.peoplecore.example', urlPart: '/dashboard/payroll', expectedText: 'Payroll Runs' },
    { email: 'employee@demo.peoplecore.example', urlPart: '/dashboard/employee', expectedText: 'Daily Attendance Punch' },
  ];

  for (const c of checks) {
    await page.goto('/login');
    await page.fill('#email', c.email);
    await page.fill('#password', pw);
    await page.click('button[type="submit"]');
    await page.waitForURL(`**${c.urlPart}`, { timeout: 15000 });
    await expect(page.getByText(c.expectedText).first()).toBeVisible({ timeout: 10000 });
    if (c.urlPart === '/dashboard/hr') {
      await page.getByRole('button', { name: 'Documents' }).click();
      await expect(page.getByRole('button', { name: 'Upload Document' })).toBeVisible({ timeout: 10000 });
      await expect(page.getByText('Upload to Private Vault')).toHaveCount(0);
    }
    if (c.urlPart === '/dashboard/payroll') {
      await page.getByRole('button', { name: 'Salary Structures' }).click();
      await expect(page.getByRole('button', { name: 'Add Component' })).toBeVisible({ timeout: 10000 });
      await page.getByRole('button', { name: 'Payroll Periods' }).click();
      await expect(page.getByText('Create / Update Payroll Period')).toBeVisible({ timeout: 10000 });
      await page.getByRole('button', { name: 'Payroll Exceptions' }).click();
      await expect(page.getByRole('heading', { name: 'Payroll Exceptions' })).toBeVisible({ timeout: 10000 });
      await page.getByRole('button', { name: 'Simulated Bank Exports' }).click();
      await expect(page.getByText('SIMULATION — NO REAL MONEY TRANSFER').first()).toBeVisible({ timeout: 10000 });
      await page.getByRole('button', { name: 'My Workspace' }).click();
      await expect(page.getByRole('heading', { name: 'My Workspace & Account Settings' })).toBeVisible({ timeout: 10000 });
      await page.getByRole('button', { name: 'My Attendance' }).click();
      await expect(page.getByRole('heading', { name: 'Daily Attendance Punch' })).toBeVisible({ timeout: 10000 });
    }
    if (c.urlPart === '/dashboard/company-admin') {
      await page.screenshot({ path: `${ARTIFACT_DIR}/screenshot-company-admin.png` });
      await page.getByRole('button', { name: 'Staff Invitations' }).click();
      await expect(page.getByText(/Employee codes are generated automatically/i)).toBeVisible({ timeout: 10000 });
      await expect(page.locator('input[placeholder*="Employee Code"]')).toHaveCount(0);
    }
    if (c.urlPart === '/dashboard/employee') {
      await page.screenshot({ path: `${ARTIFACT_DIR}/screenshot-employee.png` });
    }
    await page.getByRole('button', { name: 'Sign Out' }).click();
    await page.waitForURL('**/login', { timeout: 10000 });
  }
});

test('accept-invitation page does not trigger CSRF errors in fresh browser context', async ({ page }) => {
  await page.goto('/accept-invitation?token=invalid-e2e-token-12345');
  await page.fill('#accept-password', 'SecurePass@123');
  await page.fill('#accept-confirm', 'SecurePass@123');
  await page.click('button[type="submit"]');

  await expect(page.getByText(/Invalid or missing CSRF token/i)).toHaveCount(0);
  await expect(page.getByText(/invalid|expired/i).first()).toBeVisible({ timeout: 10000 });
});
