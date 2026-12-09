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
  Lock,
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
      'Multi-tenant directories, departments, designations, onboarding checklists, and auditable offboarding.',
  },
  {
    icon: Clock,
    title: 'Shift & Overnight Attendance',
    description:
      'Server-side UTC punch tracking with organization timezone display, overnight shifts, and correction approvals.',
  },
  {
    icon: CalendarCheck,
    title: 'Transactional Leave Engine',
    description:
      'Accruals, holiday & weekly-off exclusions, overlap detection, and Manager/HR approval chains.',
  },
  {
    icon: Wallet,
    title: 'Decimal Payroll Governance',
    description:
      'Idempotent payroll runs, immutable input snapshots, separate approver sign-off, and PDF payslips.',
  },
  {
    icon: FileText,
    title: 'Private Document Vault',
    description:
      'Tenant-isolated private storage with MIME/signature checks, signed URLs, and full access audit logs.',
  },
  {
    icon: Bot,
    title: 'Grounded AI HR Assistant',
    description:
      'Role-scoped policy retrieval and a confirmation-gated Leave Assistance Agent that respects approvals.',
  },
];

export default function LandingPage() {
  const { theme, toggleTheme } = useTheme();

  return (
    <div className="min-h-screen flex flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Navbar */}
      <header className="sticky top-0 z-30 border-b bg-[var(--bg-surface)]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3.5 sm:px-6 lg:px-8">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white font-bold shadow-sm">
              P
            </div>
            <span className="text-lg font-extrabold tracking-tight">
              People<span className="text-blue-600">Core</span>
            </span>
          </Link>

          <nav className="hidden md:flex items-center gap-8 text-sm font-medium text-[var(--text-secondary)]">
            <a href="#features" className="hover:text-blue-600 transition-colors">
              Features
            </a>
            <a href="#how-it-works" className="hover:text-blue-600 transition-colors">
              How It Works
            </a>
            <a href="#security" className="hover:text-blue-600 transition-colors">
              Security
            </a>
          </nav>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle theme"
              className="rounded-xl border bg-[var(--bg-surface)] p-2 text-[var(--text-secondary)] hover:bg-[var(--bg-muted)] transition-colors"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <Link
              href="/login"
              className="rounded-xl border bg-[var(--bg-surface)] px-4 py-2 text-sm font-semibold hover:bg-[var(--bg-muted)] transition-colors"
            >
              Sign In
            </Link>
            <Link
              href="/register-company"
              className="rounded-full btn-primary px-5 py-2 text-sm font-semibold shadow-sm"
            >
              Get Started
            </Link>
          </div>
        </div>
      </header>

      {/* Hero with soft wave backdrop inspired by enterprise SaaS reference */}
      <main className="flex-1">
        <section className="relative overflow-hidden border-b bg-gradient-to-br from-slate-50 via-white to-blue-50/80 dark:from-slate-950 dark:via-slate-900 dark:to-blue-950/30 py-16 sm:py-24">
          <div className="pointer-events-none absolute -right-24 -top-24 h-96 w-96 rounded-full bg-blue-500/10 blur-3xl" />
          <div className="pointer-events-none absolute -left-24 bottom-0 h-80 w-80 rounded-full bg-indigo-500/10 blur-3xl" />

          <div className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 grid gap-12 lg:grid-cols-2 lg:items-center">
            <div className="space-y-6 animate-fade-in-up">
              <div className="inline-flex items-center gap-2 rounded-full border border-blue-200 dark:border-blue-900 bg-blue-50 dark:bg-blue-950/50 px-3.5 py-1 text-xs font-semibold text-blue-700 dark:text-blue-300">
                <ShieldCheck className="h-3.5 w-3.5" />
                Multi-Tenant HRMS & Decimal Payroll Platform
              </div>
              <h1 className="text-4xl font-extrabold tracking-tight sm:text-5xl lg:text-6xl leading-[1.08] text-slate-900 dark:text-white">
                Workforce Operations{' '}
                <span className="text-blue-600 dark:text-blue-400">Built for Clarity.</span>
              </h1>
              <p className="max-w-xl text-base sm:text-lg text-[var(--text-secondary)] leading-relaxed">
                PeopleCore unifies company onboarding, shift-aware attendance, transactional leave
                approvals, Decimal-accurate payroll runs, and policy-grounded AI assistance in one
                secure workspace.
              </p>
              <div className="flex flex-wrap gap-4 pt-2">
                <Link
                  href="/register-company"
                  className="inline-flex items-center gap-2 rounded-full btn-primary px-7 py-3 text-sm font-semibold shadow-lg shadow-blue-600/20"
                >
                  Register Your Company
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  href="/login"
                  className="inline-flex items-center gap-2 rounded-full border bg-[var(--bg-surface)] px-7 py-3 text-sm font-semibold hover:bg-[var(--bg-muted)] transition-colors"
                >
                  Sign In to Workspace
                </Link>
              </div>
            </div>

            {/* Laptop + Mobile Product Preview Mockup */}
            <div className="relative animate-fade-in-up">
              <div className="rounded-2xl border bg-[var(--bg-surface)] p-6 shadow-2xl shadow-slate-900/10">
                <div className="flex items-center justify-between border-b pb-4">
                  <div className="flex items-center gap-2">
                    <span className="h-3 w-3 rounded-full bg-rose-400" />
                    <span className="h-3 w-3 rounded-full bg-amber-400" />
                    <span className="h-3 w-3 rounded-full bg-emerald-400" />
                    <span className="ml-2 text-xs font-semibold text-[var(--text-secondary)]">
                      PeopleCore Workspace
                    </span>
                  </div>
                  <span className="rounded-full bg-blue-600/10 px-3 py-1 text-xs font-semibold text-blue-600 dark:text-blue-400">
                    Role-Scoped RBAC
                  </span>
                </div>

                <div className="mt-5 grid grid-cols-2 gap-4">
                  <div className="rounded-xl border bg-slate-900 text-white p-4">
                    <p className="text-xs text-slate-300">Payroll Engine</p>
                    <p className="mt-1 text-xl font-bold">Decimal 0.01</p>
                    <p className="mt-1 text-xs text-blue-400">Idempotent & Audited</p>
                  </div>
                  <div className="rounded-xl border bg-blue-600 text-white p-4">
                    <p className="text-xs text-blue-100">Attendance & Shifts</p>
                    <p className="mt-1 text-xl font-bold">UTC + IANA</p>
                    <p className="mt-1 text-xs text-blue-100">Overnight Shift Ready</p>
                  </div>
                </div>

                <ul className="mt-5 space-y-2.5 text-sm text-[var(--text-secondary)]">
                  {[
                    'Strict multi-tenant isolation with PostgreSQL & Prisma',
                    'Separation of duties between Payroll Preparer & Approver',
                    'Confirmation-gated Leave Assistance Agent',
                  ].map((item) => (
                    <li key={item} className="flex items-center gap-2.5">
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </section>

        {/* Core Modules */}
        <section id="features" className="py-16 sm:py-24">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="max-w-2xl">
              <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">
                Complete Enterprise HRMS Modules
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
                    className="rounded-2xl border bg-[var(--bg-surface)] p-6 shadow-sm card-interactive"
                  >
                    <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-600/10 text-blue-600 dark:text-blue-400">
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
        <section id="how-it-works" className="border-t bg-[var(--bg-surface)] py-16 sm:py-20">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <h2 className="text-2xl font-bold sm:text-3xl">How PeopleCore Works</h2>
            <div className="mt-8 grid gap-6 md:grid-cols-4">
              {[
                { step: '01', title: 'Register Company', desc: 'Create your tenant workspace and verify your email.' },
                { step: '02', title: 'Configure Policies', desc: 'Set departments, designations, shifts, holidays, and leave rules.' },
                { step: '03', title: 'Invite Your Team', desc: 'Send secure activation links to HR, Managers, Payroll, and Staff.' },
                { step: '04', title: 'Run Operations', desc: 'Track attendance, approve leaves, and publish audited payslips.' },
              ].map((s) => (
                <div key={s.step} className="rounded-2xl border bg-[var(--bg-canvas)] p-5 card-interactive">
                  <span className="text-xs font-bold text-blue-600 dark:text-blue-400">STEP {s.step}</span>
                  <h3 className="mt-2 font-semibold">{s.title}</h3>
                  <p className="mt-1.5 text-sm text-[var(--text-secondary)]">{s.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Security */}
        <section id="security" className="border-t py-14 bg-slate-950 text-white">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 flex flex-col md:flex-row items-center justify-between gap-6">
            <div className="flex items-start gap-4 max-w-2xl">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-blue-600/20 text-blue-400">
                <Lock className="h-6 w-6" />
              </div>
              <div>
                <h3 className="text-xl font-bold">Tenant Isolation & Governance Built In</h3>
                <p className="mt-1.5 text-sm text-slate-300">
                  HTTP-only cookies, CSRF protection, rotating refresh sessions, field-level salary
                  authorization, and immutable audit logs protect every organization.
                </p>
              </div>
            </div>
            <Link
              href="/register-company"
              className="rounded-full btn-primary px-6 py-3 text-sm font-semibold shrink-0"
            >
              Create Company Workspace
            </Link>
          </div>
        </section>
      </main>

      <footer className="border-t bg-[var(--bg-surface)] py-8">
        <div className="mx-auto flex max-w-7xl flex-col sm:flex-row items-center justify-between gap-4 px-4 sm:px-6 lg:px-8 text-sm text-[var(--text-secondary)]">
          <p>© {new Date().getFullYear()} PeopleCore HRMS Platform. Educational & Synthetic Data Only.</p>
          <div className="flex items-center gap-6">
            <Link href="/login" className="hover:text-blue-600">
              Sign In
            </Link>
            <Link href="/register-company" className="hover:text-blue-600">
              Register Company
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
