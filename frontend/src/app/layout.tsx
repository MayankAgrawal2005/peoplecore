import type { Metadata } from 'next';
import './globals.css';
import { AppProviders } from '@/providers/AppProviders';

export const metadata: Metadata = {
  title: 'PeopleCore — Employee Lifecycle, Attendance, Leave & Payroll Platform',
  description:
    'Multi-tenant HRMS platform for onboarding, attendance, leave management, Decimal payroll processing, and AI-assisted HR workflows.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="min-h-screen antialiased font-sans">
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}
