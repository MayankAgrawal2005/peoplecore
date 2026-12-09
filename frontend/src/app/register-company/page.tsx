'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import { Building2, CheckCircle2, Eye, EyeOff, Loader2 } from 'lucide-react';
import { apiRequest, ApiError } from '@/lib/api';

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
  const [showPass, setShowPass] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.password !== form.confirmPassword) {
      toast.error('Passwords do not match.');
      return;
    }
    if (!form.termsAccepted) {
      toast.error('Please accept the terms of service.');
      return;
    }
    setSubmitting(true);
    try {
      await apiRequest('/auth/register-company', {
        method: 'POST',
        body: JSON.stringify(form),
      });
      setDone(true);
      toast.success('Company registered! Check your email for the verification link.');
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Registration failed.');
    } finally {
      setSubmitting(false);
    }
  };

  if (done) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--bg-canvas)] px-4">
        <div className="max-w-md w-full rounded-2xl border bg-[var(--bg-surface)] p-8 text-center shadow-lg">
          <CheckCircle2 className="mx-auto h-12 w-12 text-teal-600" />
          <h1 className="mt-4 text-2xl font-bold">Verify your email</h1>
          <p className="mt-2 text-sm text-[var(--text-secondary)]">
            We created <strong>{form.companyName}</strong> and sent a verification link to{' '}
            <strong>{form.workEmail}</strong>. Activate your company to start the setup wizard.
          </p>
          <Link
            href="/login"
            className="mt-6 inline-block rounded-xl bg-teal-700 px-6 py-2.5 text-sm font-semibold text-white hover:bg-teal-800"
          >
            Go to Sign In
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-[var(--bg-canvas)] px-4 py-10">
      <div className="w-full max-w-2xl rounded-2xl border bg-[var(--bg-surface)] p-8 shadow-lg">
        <div className="flex items-center gap-2.5 mb-4">
          <Building2 className="h-6 w-6 text-teal-700 dark:text-teal-400" />
          <h1 className="text-2xl font-bold">Register Your Company</h1>
        </div>
        <p className="text-sm text-[var(--text-secondary)] mb-6">
          Create a dedicated multi-tenant PeopleCore workspace for your organization.
        </p>

        <form onSubmit={handleSubmit} className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-sm font-medium mb-1">Company Name</label>
            <input
              required
              value={form.companyName}
              onChange={(e) => {
                const name = e.target.value;
                const autoSlug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
                setForm((f) => ({ ...f, companyName: name, slug: f.slug || autoSlug }));
              }}
              className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">Organization Slug</label>
            <input
              required
              pattern="^[a-z0-9-]+$"
              value={form.slug}
              onChange={(e) => setForm((f) => ({ ...f, slug: e.target.value.toLowerCase() }))}
              placeholder="acme-india"
              className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">Industry</label>
            <input
              value={form.industry}
              onChange={(e) => setForm((f) => ({ ...f, industry: e.target.value }))}
              className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">Time Zone</label>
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
            <label className="block text-sm font-medium mb-1">Owner Full Name</label>
            <input
              required
              value={form.ownerFullName}
              onChange={(e) => setForm((f) => ({ ...f, ownerFullName: e.target.value }))}
              className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">Work Email</label>
            <input
              type="email"
              required
              value={form.workEmail}
              onChange={(e) => setForm((f) => ({ ...f, workEmail: e.target.value }))}
              className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
            />
          </div>
          <div className="relative">
            <label className="block text-sm font-medium mb-1">Password</label>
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
              className="absolute right-3 top-8 text-[var(--text-secondary)]"
            >
              {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">Confirm Password</label>
            <input
              type={showPass ? 'text' : 'password'}
              required
              minLength={8}
              value={form.confirmPassword}
              onChange={(e) => setForm((f) => ({ ...f, confirmPassword: e.target.value }))}
              className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
            />
          </div>

          <label className="sm:col-span-2 flex items-center gap-2 text-sm text-[var(--text-secondary)] mt-1">
            <input
              type="checkbox"
              checked={form.termsAccepted}
              onChange={(e) => setForm((f) => ({ ...f, termsAccepted: e.target.checked }))}
              className="rounded border"
            />
            I acknowledge that PeopleCore uses synthetic educational data and agree to the Terms.
          </label>

          <button
            type="submit"
            disabled={submitting}
            className="sm:col-span-2 mt-2 flex items-center justify-center gap-2 rounded-xl bg-teal-700 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
          >
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            {submitting ? 'Creating Workspace...' : 'Create Company Account'}
          </button>
        </form>

        <p className="mt-5 text-center text-sm text-[var(--text-secondary)]">
          Already registered?{' '}
          <Link href="/login" className="font-semibold text-teal-700 dark:text-teal-400 hover:underline">
            Sign In
          </Link>
        </p>
      </div>
    </div>
  );
}
