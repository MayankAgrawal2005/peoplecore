'use client';

import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { CheckCircle2, Loader2, XCircle } from 'lucide-react';
import { apiRequest, ApiError } from '@/lib/api';

function VerifyEmailContent() {
  const params = useSearchParams();
  const token = params.get('token') || '';
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>('loading');
  const [message, setMessage] = useState('Verifying your email...');

  useEffect(() => {
    if (!token) {
      setStatus('error');
      setMessage('Verification token is missing.');
      return;
    }
    apiRequest<{ message: string }>('/auth/verify-email', {
      method: 'POST',
      body: JSON.stringify({ token }),
    })
      .then((res) => {
        setStatus('success');
        setMessage(res.message);
      })
      .catch((err) => {
        setStatus('error');
        setMessage(err instanceof ApiError ? err.message : 'Verification failed.');
      });
  }, [token]);

  return (
    <div className="max-w-md w-full rounded-2xl border bg-[var(--bg-surface)] p-8 text-center shadow-lg">
      {status === 'loading' && <Loader2 className="mx-auto h-10 w-10 animate-spin text-teal-600" />}
      {status === 'success' && <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-600" />}
      {status === 'error' && <XCircle className="mx-auto h-12 w-12 text-red-500" />}
      <h1 className="mt-4 text-xl font-bold">Email Verification</h1>
      <p className="mt-2 text-sm text-[var(--text-secondary)]">{message}</p>
      <Link
        href="/login"
        className="mt-6 inline-block rounded-xl bg-teal-700 px-6 py-2.5 text-sm font-semibold text-white hover:bg-teal-800"
      >
        Continue to Sign In
      </Link>
    </div>
  );
}

export default function VerifyEmailPage() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-[var(--bg-canvas)] px-4">
      <Suspense fallback={<Loader2 className="h-8 w-8 animate-spin text-teal-600" />}>
        <VerifyEmailContent />
      </Suspense>
    </div>
  );
}
