'use client';

import React from 'react';
import { AlertCircle, Inbox, RefreshCw } from 'lucide-react';

export function PageHeader({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6 animate-fade-in-up">
      <div>
        <h2 className="text-xl font-bold tracking-tight text-[var(--text-primary)]">{title}</h2>
        {subtitle && <p className="text-sm text-[var(--text-secondary)] mt-0.5">{subtitle}</p>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

export function StatCard({
  label,
  value,
  subtext,
  icon: Icon,
  tone = 'blue',
  loading = false,
}: {
  label: string;
  value: string | number;
  subtext?: string;
  icon: React.ComponentType<{ className?: string }>;
  tone?: 'blue' | 'emerald' | 'amber' | 'indigo' | 'rose';
  loading?: boolean;
}) {
  const toneClasses: Record<string, string> = {
    blue: 'bg-blue-600/10 text-blue-600 dark:text-blue-400',
    emerald: 'bg-emerald-600/10 text-emerald-600 dark:text-emerald-400',
    amber: 'bg-amber-600/10 text-amber-600 dark:text-amber-400',
    indigo: 'bg-indigo-600/10 text-indigo-600 dark:text-indigo-400',
    rose: 'bg-rose-600/10 text-rose-600 dark:text-rose-400',
  };

  if (loading) {
    return (
      <div className="rounded-2xl border bg-[var(--bg-surface)] p-5 space-y-3">
        <div className="h-3.5 w-24 rounded skeleton-shimmer" />
        <div className="h-7 w-16 rounded skeleton-shimmer" />
        <div className="h-3 w-28 rounded skeleton-shimmer" />
      </div>
    );
  }

  return (
    <div className="rounded-2xl border bg-[var(--bg-surface)] p-5 card-interactive animate-fade-in-up">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium text-[var(--text-secondary)]">{label}</p>
          <p className="mt-1.5 text-2xl font-bold tracking-tight">{value}</p>
          {subtext && <p className="mt-1 text-xs text-[var(--text-secondary)]">{subtext}</p>}
        </div>
        <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${toneClasses[tone]}`}>
          <Icon className="h-5 w-5" />
        </div>
      </div>
    </div>
  );
}

export function TableSkeleton({ rows = 5, cols = 5 }: { rows?: number; cols?: number }) {
  return (
    <div className="rounded-2xl border bg-[var(--bg-surface)] overflow-hidden">
      <div className="border-b px-6 py-4">
        <div className="h-4 w-40 rounded skeleton-shimmer" />
      </div>
      <div className="p-4 space-y-3">
        {Array.from({ length: rows }).map((_, r) => (
          <div key={r} className="grid gap-4" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
            {Array.from({ length: cols }).map((__, c) => (
              <div key={c} className="h-4 rounded skeleton-shimmer" />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

export function StatusBadge({ status }: { status: string }) {
  const s = status.toUpperCase();
  let cls = 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300';
  if (['ACTIVE', 'APPROVED', 'PUBLISHED', 'CONNECTED', 'COMPLETED', 'SENT', 'VERIFIED', 'UP', 'SUCCESS'].includes(s)) {
    cls = 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300';
  } else if (['PENDING', 'PENDING_VERIFICATION', 'PENDING_DELIVERY', 'CALCULATING', 'UNDER_REVIEW', 'CONFIGURED', 'ONBOARDING', 'ON_NOTICE'].includes(s)) {
    cls = 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300';
  } else if (['SUSPENDED', 'REJECTED', 'FAILED', 'DELIVERY_FAILED', 'DEAD_LETTER', 'UNAVAILABLE', 'DOWN', 'REVOKED', 'EXPIRED', 'OFFBOARDED'].includes(s)) {
    cls = 'bg-rose-100 text-rose-800 dark:bg-rose-950/70 dark:text-rose-300';
  } else if (['DRAFT', 'CALCULATED', 'IN_PROGRESS', 'SUBMITTED'].includes(s)) {
    cls = 'bg-blue-100 text-blue-800 dark:bg-blue-950/70 dark:text-blue-300';
  }

  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${cls}`}>
      {status.replace(/_/g, ' ')}
    </span>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="rounded-2xl border bg-[var(--bg-surface)] p-10 text-center animate-fade-in-up">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-600/10 text-blue-600 dark:text-blue-400">
        <Inbox className="h-6 w-6" />
      </div>
      <h3 className="mt-4 text-base font-semibold">{title}</h3>
      <p className="mt-1.5 max-w-md mx-auto text-sm text-[var(--text-secondary)]">{description}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function ErrorBanner({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="rounded-2xl border border-rose-300 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 p-5 flex items-center justify-between gap-4">
      <div className="flex items-center gap-3 text-sm text-rose-800 dark:text-rose-200">
        <AlertCircle className="h-5 w-5 shrink-0 text-rose-600 dark:text-rose-400" />
        <span>{message}</span>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center gap-1.5 rounded-xl border border-rose-300 dark:border-rose-800 px-3 py-1.5 text-xs font-semibold text-rose-700 dark:text-rose-200 hover:bg-rose-100 dark:hover:bg-rose-900/40"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Retry
        </button>
      )}
    </div>
  );
}

export function ConfirmModal({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  destructive = false,
  loading = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  destructive?: boolean;
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm animate-fade-in-up">
      <div className="w-full max-w-md rounded-2xl border bg-[var(--bg-surface)] p-6 shadow-2xl space-y-4">
        <h3 className="text-lg font-bold">{title}</h3>
        <p className="text-sm text-[var(--text-secondary)]">{description}</p>
        <div className="flex justify-end gap-3 pt-2">
          <button
            type="button"
            disabled={loading}
            onClick={onCancel}
            className="rounded-xl border px-4 py-2 text-sm font-medium hover:bg-[var(--bg-muted)]"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={onConfirm}
            className={`rounded-xl px-4 py-2 text-sm font-semibold text-white disabled:opacity-60 ${
              destructive ? 'bg-rose-600 hover:bg-rose-700' : 'btn-primary'
            }`}
          >
            {loading ? 'Processing...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
