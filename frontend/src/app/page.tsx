'use client';

import Link from 'next/link';
import { useTheme } from '@/providers/AppProviders';
import {
  ArrowRight,
  Bot,
  CalendarCheck,
  CheckCircle2,
  Clock,
  FileText,
  Moon,
  ShieldCheck,
  Sun,
  Users,
  Wallet,
} from 'lucide-react';

const FEATURES = [
  {
    icon: Users,
    title: 'Employee Lifecycle & Org Chart',
    description:
      'Multi-tenant directories, reporting hierarchies, structured onboarding checklists, and auditable offboarding.',
  },
  {
    icon: Clock,
    title: 'Shift & Overnight Attendance',
    description:
      'Server-side UTC punch tracking with organization timezone display, overnight shift association, and correction approvals.',
  },
  {
    icon: CalendarCheck,
    title: 'Transactional Leave Engine',
    description:
      'Accruals, holiday & weekly-off exclusions, overlap detection, and multi-stage Manager/HR approval chains.',
  },
  {
    icon: Wallet,
    title: 'Decimal Payroll Governance',
    description:
      'Idempotent payroll runs, immutable input snapshots, separate approver sign-off, PDF payslips, and simulated bank exports.',
  },
  {
    icon: FileText,
    title: 'Private Document Vault',
    description:
      'Tenant-isolated private storage with MIME/signature checks, short-lived signed URLs, and full access audit trails.',
  },
  {
    icon: Bot,
    title: 'Grounded AI HR Assistant',
    description:
      'Role-scoped policy retrieval and a confirmation-gated Leave Assistance Agent that respects normal approvals.',
  },
];

export default function LandingPage() {
  const { theme, toggleTheme } = useTheme();

  return (
    <div className="min-h-screen flex flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Navbar */}
      <header className="sticky top-0 z-30 border-b bg-[var(--bg-surface)]/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3.5 sm:px-6 lg:px-8">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-700 text-white font-bold shadow-sm">
              P
            </div>
            <span className="text-lg font-bold tracking-tight">PeopleCore</span>
          </Link>

          <nav className="hidden md:flex items-center gap-8 text-sm font-medium text-[var(--text-secondary)]">
            <a href="#features" className="hover:text-[var(--text-primary)] transition-colors">
              Features
            </a>
            <a href="#how-it-works" className="hover:text-[var(--text-primary)] transition-colors">
              How It Works
            </a>
            <a href="#security" className="hover:text-[var(--text-primary)] transition-colors">
              Governance
            </a>
          </nav>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle theme"
              className="rounded-lg border p-2 text-[var(--text-secondary)] hover:bg-[var(--bg-muted)] transition-colors"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <Link
              href="/login"
              className="rounded-lg border px-4 py-2 text-sm font-medium hover:bg-[var(--bg-muted)] transition-colors"
            >
              Sign In
            </Link>
            <Link
              href="/register-company"
              className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800 transition-colors shadow-sm"
            >
              Register Company
            </Link>
          </div>
        </div>
      </header>

      {/* Hero */}
      <main className="flex-1">
        <section className="relative overflow-hidden border-b py-16 sm:py-24">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 grid gap-12 lg:grid-cols-2 lg:items-center">
            <div className="space-y-6">
              <div className="inline-flex items-center gap-2 rounded-full border bg-[var(--bg-surface)] px-3.5 py-1 text-xs font-semibold text-teal-700 dark:text-teal-400">
                <ShieldCheck className="h-3.5 w-3.5" />
                Multi-Tenant HRMS & Payroll Platform
              </div>
              <h1 className="text-4xl font-extrabold tracking-tight sm:text-5xl lg:text-6xl leading-[1.1]">
                Every employee milestone,{' '}
                <span className="text-teal-700 dark:text-teal-400">governed in one place.</span>
              </h1>
              <p className="max-w-xl text-base sm:text-lg text-[var(--text-secondary)] leading-relaxed">
                PeopleCore unifies onboarding, shift-aware attendance, transactional leave approvals,
                Decimal-accurate payroll runs, and policy-grounded AI assistance for modern organizations.
              </p>
              <div className="flex flex-wrap gap-4 pt-2">
                <Link
                  href="/register-company"
                  className="inline-flex items-center gap-2 rounded-xl bg-teal-700 px-6 py-3 text-sm font-semibold text-white hover:bg-teal-800 transition-all shadow-md"
                >
                  Register Your Company
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  href="/login"
                  className="inline-flex items-center gap-2 rounded-xl border bg-[var(--bg-surface)] px-6 py-3 text-sm font-semibold hover:bg-[var(--bg-muted)] transition-colors"
                >
                  Sign In to Workspace
                </Link>
              </div>
            </div>

            {/* Visual Preview Card */}
            <div className="rounded-2xl border bg-[var(--bg-surface)] p-6 shadow-xl">
              <div className="flex items-center justify-between border-b pb-4">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-teal-700 dark:text-teal-400">
                    Payroll & Lifecycle Overview
                  </p>
                  <h2 className="text-lg font-bold mt-0.5">Monthly Operations Control</h2>
                </div>
                <span className="rounded-full bg-emerald-100 dark:bg-emerald-950/60 px-3 py-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                  Audit Verified
                </span>
              </div>
              <div className="mt-5 grid grid-cols-2 gap-4">
                <div className="rounded-xl border bg-[var(--bg-muted)]/60 p-4">
                  <p className="text-xs text-[var(--text-secondary)]">Attendance Precision</p>
                  <p className="mt-1 text-2xl font-bold">UTC + IANA</p>
                  <p className="mt-1 text-xs text-emerald-600 dark:text-emerald-400">
                    Overnight shift aware
                  </p>
                </div>
                <div className="rounded-xl border bg-[var(--bg-muted)]/60 p-4">
                  <p className="text-xs text-[var(--text-secondary)]">Payroll Engine</p>
                  <p className="mt-1 text-2xl font-bold">Decimal 0.01</p>
                  <p className="mt-1 text-xs text-teal-700 dark:text-teal-400">
                    Idempotent & snapshotted
                  </p>
                </div>
              </div>
              <ul className="mt-5 space-y-2.5 text-sm text-[var(--text-secondary)]">
                {[
                  'Strict tenant isolation and role-scoped permissions',
                  'Separation of duties between Payroll Preparer & Approver',
                  'Confirmation-gated Leave Assistance Agent',
                ].map((item) => (
                  <li key={item} className="flex items-center gap-2.5">
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-teal-600 dark:text-teal-400" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        {/* Features */}
        <section id="features" className="py-16 sm:py-24">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="max-w-2xl">
              <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">
                Built for complete HR & Payroll integrity
              </h2>
              <p className="mt-3 text-[var(--text-secondary)]">
                Every workflow runs against authoritative server-side records with full auditability.
              </p>
            </div>
            <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {FEATURES.map((feat) => {
                const Icon = feat.icon;
                return (
                  <div
                    key={feat.title}
                    className="rounded-2xl border bg-[var(--bg-surface)] p-6 shadow-sm hover:shadow-md transition-shadow"
                  >
                    <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-teal-700/10 text-teal-700 dark:text-teal-400">
                      <Icon className="h-5 w-5" />
                    </div>
                    <h3 className="mt-4 text-lg font-semibold">{feat.title}</h3>
                    <p className="mt-2 text-sm text-[var(--text-secondary)] leading-relaxed">
                      {feat.description}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* How it works */}
        <section id="how-it-works" className="border-t bg-[var(--bg-muted)]/40 py-16 sm:py-20">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <h2 className="text-2xl font-bold sm:text-3xl">How PeopleCore Works</h2>
            <div className="mt-8 grid gap-6 md:grid-cols-4">
              {[
                { step: '01', title: 'Register Company', desc: 'Create your tenant workspace and verify your email.' },
                { step: '02', title: 'Configure Policies', desc: 'Set departments, shifts, holidays, leave rules, and pay structures.' },
                { step: '03', title: 'Invite Your Team', desc: 'Send secure one-time activation links to HR, Managers, and Staff.' },
                { step: '04', title: 'Run Operations', desc: 'Track attendance, approve leaves, and publish audited payslips.' },
              ].map((s) => (
                <div key={s.step} className="rounded-xl border bg-[var(--bg-surface)] p-5">
                  <span className="text-xs font-bold text-teal-700 dark:text-teal-400">STEP {s.step}</span>
                  <h3 className="mt-2 font-semibold">{s.title}</h3>
                  <p className="mt-1.5 text-sm text-[var(--text-secondary)]">{s.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>

      <footer id="security" className="border-t bg-[var(--bg-surface)] py-8">
        <div className="mx-auto flex max-w-7xl flex-col sm:flex-row items-center justify-between gap-4 px-4 sm:px-6 lg:px-8 text-sm text-[var(--text-secondary)]">
          <p>© {new Date().getFullYear()} PeopleCore HRMS Platform. Educational & Synthetic Data Only.</p>
          <div className="flex items-center gap-6">
            <Link href="/login" className="hover:text-[var(--text-primary)]">
              Sign In
            </Link>
            <Link href="/register-company" className="hover:text-[var(--text-primary)]">
              Register Company
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
