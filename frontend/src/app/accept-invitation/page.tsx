'use client';

import React, { Suspense, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Eye, EyeOff, Loader2, ShieldCheck } from 'lucide-react';
import { apiRequest, ApiError } from '@/lib/api';
import { notifyError, notifySuccess } from '@/lib/notify';

function AcceptInvitationContent() {
  const params = useSearchParams();
  const router = useRouter();
  const token = params.get('token') || '';
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const passwordsMismatch = confirmPassword.length > 0 && password !== confirmPassword;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) {
      notifyError('Invitation token is missing or invalid.');
      return;
    }
    if (password.length < 8) {
      notifyError('Password must be at least 8 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      notifyError('Passwords do not match.');
      return;
    }
    setSubmitting(true);
    try {
      // Clear any previous user session in this browser so sequential activations never collide
      await apiRequest('/auth/logout', { method: 'POST' }).catch(() => {});
      await apiRequest('/invitations/accept', {
        method: 'POST',
        body: JSON.stringify({ token, password, confirmPassword }),
      });
      notifySuccess('Account activated! Please sign in with your new credentials.');
      router.push('/login');
    } catch (err) {
      notifyError(err instanceof ApiError ? err.message : 'Unable to accept invitation.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-md w-full rounded-2xl border bg-[var(--bg-surface)] p-8 shadow-xl">
      <div className="flex items-center gap-3 mb-4">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-600/10 text-blue-600 dark:text-blue-400">
          <ShieldCheck className="h-5 w-5" />
        </div>
        <div>
          <h1 className="text-xl font-bold">Activate Your Account</h1>
          <p className="text-xs text-[var(--text-secondary)]">PeopleCore Invitation Onboarding</p>
        </div>
      </div>
      <p className="text-sm text-[var(--text-secondary)]">
        Create a secure password to accept your organization invitation and activate your workspace access.
      </p>
      <form onSubmit={handleSubmit} className="mt-6 space-y-4">
        <div>
          <label htmlFor="accept-password" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
            Create Password *
          </label>
          <div className="relative">
            <input
              id="accept-password"
              type={showPassword ? 'text' : 'password'}
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimum 8 characters"
              className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2.5 pr-10 text-sm"
            />
            <button
              type="button"
              onClick={() => setShowPassword((s) => !s)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
          <p className="mt-1 text-[11px] text-[var(--text-secondary)]">Must be at least 8 characters.</p>
        </div>

        <div>
          <label htmlFor="accept-confirm" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
            Confirm Password *
          </label>
          <div className="relative">
            <input
              id="accept-confirm"
              type={showConfirm ? 'text' : 'password'}
              required
              minLength={8}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Re-enter your password"
              className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2.5 pr-10 text-sm"
            />
            <button
              type="button"
              onClick={() => setShowConfirm((s) => !s)}
              aria-label={showConfirm ? 'Hide password' : 'Show password'}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              {showConfirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
          {passwordsMismatch && (
            <p className="mt-1 text-[11px] text-rose-600 dark:text-rose-400">Passwords do not match.</p>
          )}
        </div>

        <button
          type="submit"
          disabled={submitting || passwordsMismatch}
          className="w-full flex items-center justify-center gap-2 rounded-xl btn-primary py-2.5 text-sm font-semibold disabled:opacity-60"
        >
          {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
          {submitting ? 'Activating Account...' : 'Activate Account'}
        </button>
      </form>
      <p className="mt-5 text-center text-sm text-[var(--text-secondary)]">
        <Link href="/login" className="text-blue-600 dark:text-blue-400 font-medium hover:underline">
          Back to Sign In
        </Link>
      </p>
    </div>
  );
}

export default function AcceptInvitationPage() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-[var(--bg-canvas)] px-4">
      <Suspense fallback={<Loader2 className="h-8 w-8 animate-spin text-blue-600" />}>
        <AcceptInvitationContent />
      </Suspense>
    </div>
  );
}
