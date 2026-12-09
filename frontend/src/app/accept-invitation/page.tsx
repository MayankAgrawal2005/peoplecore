'use client';

import React, { Suspense, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { toast } from 'sonner';
import { Loader2 } from 'lucide-react';
import { apiRequest, ApiError } from '@/lib/api';

function AcceptInvitationContent() {
  const params = useSearchParams();
  const router = useRouter();
  const token = params.get('token') || '';
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) {
      toast.error('Invitation token is missing.');
      return;
    }
    if (password !== confirmPassword) {
      toast.error('Passwords do not match.');
      return;
    }
    setSubmitting(true);
    try {
      await apiRequest('/invitations/accept', {
        method: 'POST',
        body: JSON.stringify({ token, password, confirmPassword }),
      });
      toast.success('Account activated! Please sign in.');
      router.push('/login');
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Unable to accept invitation.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-md w-full rounded-2xl border bg-[var(--bg-surface)] p-8 shadow-lg">
      <h1 className="text-2xl font-bold">Activate Your Account</h1>
      <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
        Create a secure password to accept your PeopleCore invitation.
      </p>
      <form onSubmit={handleSubmit} className="mt-6 space-y-4">
        <div>
          <label className="block text-sm font-medium mb-1">Create Password</label>
          <input
            type="password"
            required
            minLength={8}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="block text-sm font-medium mb-1">Confirm Password</label>
          <input
            type="password"
            required
            minLength={8}
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
          />
        </div>
        <button
          type="submit"
          disabled={submitting}
          className="w-full flex items-center justify-center gap-2 rounded-xl bg-teal-700 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
        >
          {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
          Activate Account
        </button>
      </form>
      <p className="mt-4 text-center text-sm text-[var(--text-secondary)]">
        <Link href="/login" className="text-teal-700 dark:text-teal-400 hover:underline">
          Back to Sign In
        </Link>
      </p>
    </div>
  );
}

export default function AcceptInvitationPage() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-[var(--bg-canvas)] px-4">
      <Suspense fallback={<Loader2 className="h-8 w-8 animate-spin text-teal-600" />}>
        <AcceptInvitationContent />
      </Suspense>
    </div>
  );
}
