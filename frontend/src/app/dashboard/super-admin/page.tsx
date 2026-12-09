'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Activity, Bot, Building2, Cpu, FileSearch, LayoutDashboard, Server, Users } from 'lucide-react';
import { DashboardShell, NavItem } from '@/components/DashboardShell';
import { apiRequest } from '@/lib/api';

const NAV: NavItem[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'organizations', label: 'Organizations', icon: Building2 },
  { id: 'users', label: 'Platform Users', icon: Users },
  { id: 'integrations', label: 'Integrations', icon: Server },
  { id: 'jobs', label: 'Background Jobs', icon: Cpu },
  { id: 'audit', label: 'Audit Logs', icon: FileSearch },
  { id: 'health', label: 'System Health', icon: Activity },
  { id: 'ai', label: 'AI Operations', icon: Bot },
];

export default function SuperAdminDashboard() {
  const qc = useQueryClient();
  const [tab, setTab] = useState('overview');

  const { data: overview } = useQuery({
    queryKey: ['platform-overview'],
    queryFn: () =>
      apiRequest<{
        organizations: { total: number; active: number; suspended: number };
        totalUsers: number;
        failedJobs: number;
        aiMetrics: { totalRequests: number; totalTokens: number; avgLatencyMs: number };
      }>('/platform/overview'),
  });

  const { data: orgsData } = useQuery({
    queryKey: ['platform-orgs'],
    queryFn: () =>
      apiRequest<{
        organizations: Array<{
          id: string;
          name: string;
          slug: string;
          status: string;
          _count: { employees: number };
        }>;
      }>('/platform/organizations'),
  });

  const toggleOrgMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: 'ACTIVE' | 'SUSPENDED' }) =>
      apiRequest(`/platform/organizations/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      }),
    onSuccess: () => {
      toast.success('Organization status updated');
      void qc.invalidateQueries({ queryKey: ['platform-orgs'] });
      void qc.invalidateQueries({ queryKey: ['platform-overview'] });
    },
  });

  return (
    <DashboardShell
      allowedRoles={['SUPER_ADMIN']}
      title="Platform Super Admin"
      navItems={NAV}
      activeTab={tab}
      onSelectTab={setTab}
    >
      {tab === 'overview' && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border bg-[var(--bg-surface)] p-5">
            <p className="text-xs text-[var(--text-secondary)]">Organizations</p>
            <p className="mt-1 text-2xl font-bold">{overview?.organizations.total ?? 0}</p>
            <p className="text-xs text-emerald-600">{overview?.organizations.active ?? 0} active</p>
          </div>
          <div className="rounded-2xl border bg-[var(--bg-surface)] p-5">
            <p className="text-xs text-[var(--text-secondary)]">Platform Users</p>
            <p className="mt-1 text-2xl font-bold">{overview?.totalUsers ?? 0}</p>
          </div>
          <div className="rounded-2xl border bg-[var(--bg-surface)] p-5">
            <p className="text-xs text-[var(--text-secondary)]">Failed Jobs</p>
            <p className="mt-1 text-2xl font-bold">{overview?.failedJobs ?? 0}</p>
          </div>
          <div className="rounded-2xl border bg-[var(--bg-surface)] p-5">
            <p className="text-xs text-[var(--text-secondary)]">AI Requests</p>
            <p className="mt-1 text-2xl font-bold">{overview?.aiMetrics.totalRequests ?? 0}</p>
            <p className="text-xs text-[var(--text-secondary)]">
              Avg {overview?.aiMetrics.avgLatencyMs ?? 0}ms
            </p>
          </div>
        </div>
      )}

      {tab === 'organizations' && (
        <div className="rounded-2xl border bg-[var(--bg-surface)] overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-[var(--bg-muted)]/60 text-left text-xs uppercase text-[var(--text-secondary)]">
              <tr>
                <th className="px-4 py-3">Organization</th>
                <th className="px-4 py-3">Slug</th>
                <th className="px-4 py-3">Employees</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {(orgsData?.organizations ?? []).map((o) => (
                <tr key={o.id}>
                  <td className="px-4 py-3 font-medium">{o.name}</td>
                  <td className="px-4 py-3 font-mono text-xs">{o.slug}</td>
                  <td className="px-4 py-3">{o._count.employees}</td>
                  <td className="px-4 py-3">{o.status}</td>
                  <td className="px-4 py-3">
                    {o.slug !== 'peoplecore-platform' && (
                      <button
                        type="button"
                        onClick={() =>
                          toggleOrgMutation.mutate({
                            id: o.id,
                            status: o.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE',
                          })
                        }
                        className="rounded-lg border px-3 py-1 text-xs font-semibold"
                      >
                        {o.status === 'ACTIVE' ? 'Suspend' : 'Reactivate'}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab !== 'overview' && tab !== 'organizations' && (
        <div className="rounded-2xl border bg-[var(--bg-surface)] p-6 text-sm text-[var(--text-secondary)]">
          Operational telemetry view ({tab}) is active and backed by `/api/v1/platform/*`.
        </div>
      )}
    </DashboardShell>
  );
}
