'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Building2, CheckCircle2, Eye, EyeOff, Loader2, ShieldCheck } from 'lucide-react';
import { apiRequest, ApiError } from '@/lib/api';
import { notifyError, notifySuccess } from '@/lib/notify';

export default function RegisterCompanyPage() {
  const [form, setForm] = useState({
    companyName: '',
    slug: '',
    industry: 'Technology',
    companySize: '10-50',
    country: 'India',
    timezone: 'Asia/Kolkata',
    ownerFullName: '',
    workEmail: '',
    password: '',
    confirmPassword: '',
    termsAccepted: false,
  });
  const [slugEdited, setSlugEdited] = useState(false);
  const [showPass, setShowPass] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.password !== form.confirmPassword) {
      notifyError('Passwords do not match.', 'reg-pw');
      return;
    }
    if (!form.termsAccepted) {
      notifyError('Please accept the terms of service.', 'reg-terms');
      return;
    }
    setSubmitting(true);
    try {
      await apiRequest('/auth/register-company', {
        method: 'POST',
        body: JSON.stringify(form),
      });
      setDone(true);
      notifySuccess('Company registered! Check your email for verification.');
    } catch (err) {
      notifyError(err instanceof ApiError ? err.message : 'Registration failed.', 'reg-err');
    } finally {
      setSubmitting(false);
    }
  };

  if (done) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--bg-canvas)] px-4">
        <div className="max-w-md w-full rounded-2xl border bg-[var(--bg-surface)] p-8 text-center shadow-xl animate-fade-in-up">
          <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-600" />
          <h1 className="mt-4 text-2xl font-bold">Verify your email</h1>
          <p className="mt-2 text-sm text-[var(--text-secondary)]">
            We created <strong>{form.companyName}</strong> and sent a verification link to{' '}
            <strong>{form.workEmail}</strong>. Activate your company to start configuring your workspace.
          </p>
          <Link
            href="/login"
            className="mt-6 inline-block rounded-xl btn-primary px-6 py-2.5 text-sm font-semibold"
          >
            Go to Sign In
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen grid lg:grid-cols-2 bg-[var(--bg-canvas)]">
      <div className="hidden lg:flex flex-col justify-between bg-gradient-to-br from-slate-950 via-slate-900 to-blue-950 p-12 text-white">
        <Link href="/" className="flex items-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-600 text-white font-bold">
            P
          </div>
          <span className="text-xl font-extrabold">PeopleCore</span>
        </Link>
        <div className="space-y-5 max-w-md">
          <div className="inline-flex items-center gap-2 rounded-full bg-blue-500/20 px-3 py-1 text-xs font-semibold text-blue-300">
            <ShieldCheck className="h-4 w-4" />
            Isolated Multi-Tenant Workspace
          </div>
          <h2 className="text-4xl font-bold leading-tight">Launch your organization in minutes.</h2>
          <p className="text-sm text-slate-300 leading-relaxed">
            Register your company to configure departments, designations, shifts, holidays, leave
            policies, and invite your HR, Managers, and Payroll team.
          </p>
        </div>
        <p className="text-xs text-slate-400">© {new Date().getFullYear()} PeopleCore HRMS</p>
      </div>

      <div className="flex items-center justify-center px-4 py-10">
        <div className="w-full max-w-xl rounded-2xl border bg-[var(--bg-surface)] p-8 shadow-xl animate-fade-in-up">
          <div className="flex items-center gap-2.5 mb-2">
            <Building2 className="h-6 w-6 text-blue-600" />
            <h1 className="text-2xl font-bold">Register Your Company</h1>
          </div>
          <p className="text-sm text-[var(--text-secondary)] mb-6">
            Create a dedicated multi-tenant PeopleCore workspace.
          </p>

          <form onSubmit={handleSubmit} className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium mb-1">Company Name</label>
              <input
                required
                value={form.companyName}
                onChange={(e) => {
                  const name = e.target.value;
                  const autoSlug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
                  setForm((f) => ({ ...f, companyName: name, slug: slugEdited ? f.slug : autoSlug }));
                }}
                className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Organization Slug</label>
              <input
                required
                pattern="^[a-z0-9-]+$"
                value={form.slug}
                onChange={(e) => {
                  setSlugEdited(true);
                  setForm((f) => ({ ...f, slug: e.target.value.toLowerCase() }));
                }}
                placeholder="acme-india"
                className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Industry</label>
              <input
                value={form.industry}
                onChange={(e) => setForm((f) => ({ ...f, industry: e.target.value }))}
                className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Time Zone</label>
              <select
                value={form.timezone}
                onChange={(e) => setForm((f) => ({ ...f, timezone: e.target.value }))}
                className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
              >
                <option value="Asia/Kolkata">Asia/Kolkata (IST)</option>
                <option value="UTC">UTC</option>
                <option value="America/New_York">America/New_York</option>
                <option value="Europe/London">Europe/London</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Owner Full Name</label>
              <input
                required
                value={form.ownerFullName}
                onChange={(e) => setForm((f) => ({ ...f, ownerFullName: e.target.value }))}
                className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Work Email</label>
              <input
                type="email"
                required
                value={form.workEmail}
                onChange={(e) => setForm((f) => ({ ...f, workEmail: e.target.value }))}
                className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
              />
            </div>
            <div className="relative">
              <label className="block text-xs font-medium mb-1">Password</label>
              <input
                type={showPass ? 'text' : 'password'}
                required
                minLength={8}
                value={form.password}
                onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
                className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 pr-9 text-sm"
              />
              <button
                type="button"
                onClick={() => setShowPass((s) => !s)}
                className="absolute right-3 top-7 text-[var(--text-secondary)]"
              >
                {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Confirm Password</label>
              <input
                type={showPass ? 'text' : 'password'}
                required
                minLength={8}
                value={form.confirmPassword}
                onChange={(e) => setForm((f) => ({ ...f, confirmPassword: e.target.value }))}
                className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
              />
            </div>

            <label className="sm:col-span-2 flex items-center gap-2 text-xs text-[var(--text-secondary)] mt-1">
              <input
                type="checkbox"
                checked={form.termsAccepted}
                onChange={(e) => setForm((f) => ({ ...f, termsAccepted: e.target.checked }))}
              />
              I acknowledge that PeopleCore uses synthetic educational data and agree to the Terms.
            </label>

            <button
              type="submit"
              disabled={submitting}
              className="sm:col-span-2 mt-2 flex items-center justify-center gap-2 rounded-xl btn-primary py-2.5 text-sm font-semibold disabled:opacity-60"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              {submitting ? 'Creating Workspace...' : 'Create Company Account'}
            </button>
          </form>

          <p className="mt-5 text-center text-sm text-[var(--text-secondary)]">
            Already registered?{' '}
            <Link href="/login" className="font-semibold text-blue-600 dark:text-blue-400 hover:underline">
              Sign In
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
