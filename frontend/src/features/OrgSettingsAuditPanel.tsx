'use client';

import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, Save, Search } from 'lucide-react';
import { apiRequest, ApiError } from '@/lib/api';
import { notifyError, notifySuccess } from '@/lib/notify';
import { EmptyState, ErrorBanner, PageHeader, TableSkeleton } from '@/components/ui/DesignSystem';

interface AuditLogItem {
  id: string;
  action: string;
  resourceType: string;
  actorRole: string | null;
  requestId: string | null;
  createdAt: string;
}

export function OrgAuditLogsPanel() {
  const [search, setSearch] = useState('');
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['org-audit-logs'],
    queryFn: () => apiRequest<{ logs: AuditLogItem[] }>('/org/audit-logs'),
  });

  const logs = (data?.logs ?? []).filter(
    (l) =>
      !search ||
      l.action.toLowerCase().includes(search.toLowerCase()) ||
      l.resourceType.toLowerCase().includes(search.toLowerCase())
  );

  const exportCsv = () => {
    const csv = [
      'Timestamp,ActorRole,Action,ResourceType,RequestId',
      ...logs.map((l) => `${l.createdAt},${l.actorRole || ''},${l.action},${l.resourceType},${l.requestId || ''}`),
    ].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'organization-audit-logs.csv';
    a.click();
    URL.revokeObjectURL(url);
    notifySuccess('Audit logs exported');
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Organization Audit Logs"
        subtitle="Immutable record of administrative, role, payroll, and security events in your company."
        action={
          <button
            type="button"
            onClick={exportCsv}
            className="inline-flex items-center gap-1.5 rounded-xl border bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-semibold hover:bg-[var(--bg-muted)]"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>
        }
      />

      <div className="relative max-w-sm">
        <Search className="absolute left-3 top-2.5 h-4 w-4 text-[var(--text-secondary)]" />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Filter by action or resource..."
          className="w-full rounded-xl border bg-[var(--bg-surface)] pl-9 pr-3 py-2 text-sm"
        />
      </div>

      {isLoading ? (
        <TableSkeleton rows={6} cols={4} />
      ) : isError ? (
        <ErrorBanner message="Failed to load organization audit logs." onRetry={() => void refetch()} />
      ) : logs.length === 0 ? (
        <EmptyState title="No audit events found" description="Activity will appear here as actions are performed." />
      ) : (
        <div className="rounded-2xl border bg-[var(--bg-surface)] overflow-hidden">
          <div className="max-h-[460px] overflow-auto">
            <table className="w-full text-sm">
              <thead className="sticky top-0 z-10 bg-[var(--bg-elevated)] text-left text-xs uppercase text-[var(--text-secondary)] shadow-xs">
                <tr>
                  <th className="px-4 py-3">Timestamp</th>
                  <th className="px-4 py-3">Actor Role</th>
                  <th className="px-4 py-3">Action</th>
                  <th className="px-4 py-3">Resource</th>
                  <th className="px-4 py-3">Request ID</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {logs.map((l) => (
                  <tr key={l.id} className="hover:bg-[var(--bg-elevated)]/60">
                    <td className="px-4 py-3 text-xs">{new Date(l.createdAt).toLocaleString()}</td>
                    <td className="px-4 py-3">{l.actorRole || 'SYSTEM'}</td>
                    <td className="px-4 py-3 font-medium">{l.action}</td>
                    <td className="px-4 py-3">{l.resourceType}</td>
                    <td className="px-4 py-3 font-mono text-xs text-[var(--text-secondary)]">
                      {l.requestId?.slice(0, 12) || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

export function OrgSettingsPanel() {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ['setup-progress'],
    queryFn: () =>
      apiRequest<{
        organization: {
          name: string;
          industry: string | null;
          timezone: string;
          settings: { payrollCutoffDay: number; payDay: number; graceMinutesDefault: number } | null;
        };
      }>('/org/setup-progress'),
  });

  const [form, setForm] = useState({
    name: '',
    industry: '',
    timezone: 'Asia/Kolkata',
    payrollCutoffDay: 25,
    payDay: 1,
    graceMinutesDefault: 15,
  });

  useEffect(() => {
    if (data?.organization) {
      setForm({
        name: data.organization.name || '',
        industry: data.organization.industry || '',
        timezone: data.organization.timezone || 'Asia/Kolkata',
        payrollCutoffDay: data.organization.settings?.payrollCutoffDay ?? 25,
        payDay: data.organization.settings?.payDay ?? 1,
        graceMinutesDefault: data.organization.settings?.graceMinutesDefault ?? 15,
      });
    }
  }, [data]);

  const saveMutation = useMutation({
    mutationFn: () => apiRequest('/org/settings', { method: 'PATCH', body: JSON.stringify(form) }),
    onSuccess: () => {
      notifySuccess('Organization settings saved');
      void qc.invalidateQueries({ queryKey: ['setup-progress'] });
    },
    onError: (err) => notifyError(err instanceof ApiError ? err.message : 'Unable to save settings'),
  });

  if (isLoading) return <TableSkeleton rows={4} cols={2} />;

  return (
    <div className="space-y-4 max-w-2xl">
      <PageHeader title="Organization Settings" subtitle="Update company branding, time zone, and payroll defaults." />
      <form
        onSubmit={(e) => {
          e.preventDefault();
          saveMutation.mutate();
        }}
        className="rounded-2xl border bg-[var(--bg-surface)] p-6 grid gap-4 sm:grid-cols-2"
      >
        <div>
          <label className="block text-xs font-medium mb-1">Company Name</label>
          <input
            required
            value={form.name}
            onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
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
          <label className="block text-xs font-medium mb-1">Default Grace Period (mins)</label>
          <input
            type="number"
            min={0}
            max={120}
            value={form.graceMinutesDefault}
            onChange={(e) => setForm((f) => ({ ...f, graceMinutesDefault: Number(e.target.value) }))}
            className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
          />
        </div>
        <div className="sm:col-span-2 pt-2">
          <button
            type="submit"
            disabled={saveMutation.isPending}
            className="inline-flex items-center gap-2 rounded-xl btn-primary px-5 py-2 text-sm font-semibold disabled:opacity-60"
          >
            <Save className="h-4 w-4" />
            {saveMutation.isPending ? 'Saving...' : 'Save Settings'}
          </button>
        </div>
      </form>
    </div>
  );
}
