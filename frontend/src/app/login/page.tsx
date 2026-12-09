'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { CheckCircle2, Eye, EyeOff, Loader2, Lock, Mail, ShieldCheck } from 'lucide-react';
import { apiRequest, ApiError } from '@/lib/api';
import { notifyError, notifySuccess } from '@/lib/notify';
import { useAuth, UserRole } from '@/providers/AppProviders';

function roleToDashboardPath(role: UserRole): string {
  switch (role) {
    case 'SUPER_ADMIN':
      return '/dashboard/super-admin';
    case 'COMPANY_ADMIN':
      return '/dashboard/company-admin';
    case 'HR_OFFICER':
      return '/dashboard/hr';
    case 'MANAGER':
      return '/dashboard/manager';
    case 'PAYROLL_SPECIALIST':
      return '/dashboard/payroll';
    default:
      return '/dashboard/employee';
  }
}

export default function LoginPage() {
  const router = useRouter();
  const { refreshAuth } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const data = await apiRequest<{ user: { role: UserRole; fullName: string } }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      await refreshAuth();
      notifySuccess(`Welcome back, ${data.user.fullName}`);
      router.push(roleToDashboardPath(data.user.role));
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Unable to sign in. Please try again.';
      notifyError(msg, 'login-error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen grid lg:grid-cols-2 bg-[var(--bg-canvas)]">
      {/* Left Branded Split Panel */}
      <div className="hidden lg:flex flex-col justify-between bg-gradient-to-br from-slate-950 via-slate-900 to-blue-950 p-12 text-white">
        <Link href="/" className="flex items-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-600 text-white font-bold shadow-lg">
            P
          </div>
          <span className="text-xl font-extrabold tracking-tight">PeopleCore</span>
        </Link>

        <div className="space-y-6 max-w-md">
          <div className="inline-flex items-center gap-2 rounded-full bg-blue-500/20 px-3 py-1 text-xs font-semibold text-blue-300">
            <ShieldCheck className="h-4 w-4" />
            Enterprise Multi-Tenant HRMS
          </div>
          <h2 className="text-4xl font-bold leading-tight">
            Manage people, attendance, leave, and payroll with precision.
          </h2>
          <ul className="space-y-3 text-sm text-slate-300">
            {[
              'Role-scoped workspaces for Admins, HR, Managers, Payroll, and Staff',
              'Decimal-accurate payroll runs with separate approver governance',
              'Policy-grounded AI HR Assistant & Leave Assistance Agent',
            ].map((item) => (
              <li key={item} className="flex items-center gap-2.5">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-blue-400" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>

        <p className="text-xs text-slate-400">
          © {new Date().getFullYear()} PeopleCore HRMS Platform
        </p>
      </div>

      {/* Right Form Panel */}
      <div className="flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-md rounded-2xl border bg-[var(--bg-surface)] p-8 shadow-xl animate-fade-in-up">
          <div className="flex items-center gap-2.5 mb-6 lg:hidden">
            <Link href="/" className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-600 text-white font-bold">
                P
              </div>
              <span className="text-lg font-bold">PeopleCore</span>
            </Link>
          </div>

          <h1 className="text-2xl font-bold tracking-tight">Sign in to your workspace</h1>
          <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
            Enter your work email and password to continue.
          </p>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label className="block text-sm font-medium mb-1.5" htmlFor="email">
                Work Email
              </label>
              <div className="relative">
                <Mail className="absolute left-3 top-3 h-4 w-4 text-[var(--text-secondary)]" />
                <input
                  id="email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@company.example"
                  className="w-full rounded-xl border bg-[var(--bg-canvas)] pl-10 pr-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-sm font-medium" htmlFor="password">
                  Password
                </label>
                <Link href="/forgot-password" className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline">
                  Forgot password?
                </Link>
              </div>
              <div className="relative">
                <Lock className="absolute left-3 top-3 h-4 w-4 text-[var(--text-secondary)]" />
                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full rounded-xl border bg-[var(--bg-canvas)] pl-10 pr-10 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  aria-label="Toggle password visibility"
                  className="absolute right-3 top-2.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full flex items-center justify-center gap-2 rounded-xl btn-primary py-2.5 text-sm font-semibold disabled:opacity-60"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              {submitting ? 'Signing In...' : 'Sign In'}
            </button>
          </form>

          <p className="mt-6 text-center text-sm text-[var(--text-secondary)]">
            New organization?{' '}
            <Link href="/register-company" className="font-semibold text-blue-600 dark:text-blue-400 hover:underline">
              Register Your Company
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
