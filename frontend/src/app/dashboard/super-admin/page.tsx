'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  Bot,
  Building2,
  Cpu,
  Download,
  FileSearch,
  LayoutDashboard,
  RefreshCw,
  Search,
  Server,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { DashboardShell, NavItem } from '@/components/DashboardShell';
import { apiRequest, ApiError } from '@/lib/api';
import { notifyError, notifySuccess } from '@/lib/notify';
import {
  ConfirmModal,
  EmptyState,
  ErrorBanner,
  PageHeader,
  StatCard,
  StatusBadge,
  TableSkeleton,
} from '@/components/ui/DesignSystem';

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

interface OrgRow {
  id: string;
  name: string;
  slug: string;
  industry: string | null;
  status: string;
  isInternal: boolean;
  createdAt: string;
  companyAdmin: { fullName: string; email: string } | null;
  _count: { memberships: number; employees: number };
}

export default function SuperAdminDashboard() {
  const qc = useQueryClient();
  const [tab, setTab] = useState('overview');
  const [orgSearch, setOrgSearch] = useState('');
  const [orgStatus, setOrgStatus] = useState('');
  const [userSearch, setUserSearch] = useState('');
  const [userRole, setUserRole] = useState('');
  const [auditSearch, setAuditSearch] = useState('');
  const [confirmOrg, setConfirmOrg] = useState<OrgRow | null>(null);

  const overviewQuery = useQuery({
    queryKey: ['platform-overview'],
    queryFn: () =>
      apiRequest<{
        organizations: { total: number; customerTotal: number; active: number; pendingVerification: number; suspended: number };
        totalUsers: number;
        totalEmployees: number;
        jobs: { completed: number; failed: number };
        aiMetrics: { totalRequests: number; totalTokens: number; avgLatencyMs: number; fallbackCount: number };
        recentOrgs: Array<{ id: string; name: string; slug: string; status: string; createdAt: string }>;
        recentAudits: Array<{ id: string; action: string; resourceType: string; actorRole: string | null; createdAt: string }>;
      }>('/platform/overview'),
  });

  const orgsQuery = useQuery({
    queryKey: ['platform-orgs', orgSearch, orgStatus],
    queryFn: () =>
      apiRequest<{ organizations: OrgRow[] }>(
        `/platform/organizations?search=${encodeURIComponent(orgSearch)}&status=${encodeURIComponent(orgStatus)}`
      ),
  });

  const usersQuery = useQuery({
    queryKey: ['platform-users', userSearch, userRole],
    enabled: tab === 'users',
    queryFn: () =>
      apiRequest<{
        users: Array<{
          id: string;
          email: string;
          fullName: string;
          isActive: boolean;
          isEmailVerified: boolean;
          lastLoginAt: string | null;
          createdAt: string;
          memberships: Array<{ role: string; organization: { name: string } }>;
        }>;
      }>(`/platform/users?search=${encodeURIComponent(userSearch)}&role=${encodeURIComponent(userRole)}`),
  });

  const integrationsQuery = useQuery({
    queryKey: ['platform-integrations'],
    enabled: tab === 'integrations',
    queryFn: () =>
      apiRequest<{
        statuses: Array<{ name: string; category: string; status: string; detail: string }>;
        emailLogs: Array<{ id: string; templateName: string; provider: string; status: string; errorMessage: string | null; createdAt: string }>;
        checkedAt: string;
      }>('/platform/integrations'),
  });

  const jobsQuery = useQuery({
    queryKey: ['platform-jobs'],
    enabled: tab === 'jobs',
    queryFn: () =>
      apiRequest<{
        jobs: Array<{ id: string; queueName: string; jobName: string; status: string; attempts: number; error: string | null; createdAt: string }>;
        outbox: Array<{ id: string; eventType: string; status: string; attempts: number; lastError: string | null; createdAt: string }>;
      }>('/platform/jobs'),
  });

  const auditQuery = useQuery({
    queryKey: ['platform-audit', auditSearch],
    enabled: tab === 'audit',
    queryFn: () =>
      apiRequest<{
        logs: Array<{
          id: string;
          action: string;
          resourceType: string;
          actorRole: string | null;
          requestId: string | null;
          createdAt: string;
          organization: { name: string } | null;
        }>;
      }>(`/platform/audit-logs?search=${encodeURIComponent(auditSearch)}`),
  });

  const healthQuery = useQuery({
    queryKey: ['platform-health'],
    enabled: tab === 'health',
    queryFn: () =>
      apiRequest<{
        api: string;
        database: string;
        databaseLatencyMs: number;
        redis: string;
        redisLatencyMs: number | null;
        python: string;
        pythonLatencyMs: number | null;
        worker: string;
        uptimeSeconds: number;
        timestamp: string;
      }>('/platform/health'),
  });

  const aiQuery = useQuery({
    queryKey: ['platform-ai'],
    enabled: tab === 'ai',
    queryFn: () =>
      apiRequest<{
        summary: { totalRequests: number; totalTokens: number; avgLatencyMs: number; fallbackCount: number; provider: string; model: string };
        logs: Array<{ id: string; provider: string; model: string; status: string; latencyMs: number; wasFallback: boolean; createdAt: string }>;
      }>('/platform/ai-metrics'),
  });

  const toggleOrgMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: 'ACTIVE' | 'SUSPENDED' }) =>
      apiRequest(`/platform/organizations/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) }),
    onSuccess: (_, vars) => {
      notifySuccess(`Organization ${vars.status === 'SUSPENDED' ? 'suspended' : 'reactivated'} successfully`);
      setConfirmOrg(null);
      void qc.invalidateQueries({ queryKey: ['platform-orgs'] });
      void qc.invalidateQueries({ queryKey: ['platform-overview'] });
    },
    onError: (err) => notifyError(err instanceof ApiError ? err.message : 'Unable to update organization'),
  });

  const toggleUserMutation = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      apiRequest(`/platform/users/${id}/status`, { method: 'PATCH', body: JSON.stringify({ isActive }) }),
    onSuccess: () => {
      notifySuccess('User account status updated');
      void qc.invalidateQueries({ queryKey: ['platform-users'] });
    },
    onError: (err) => notifyError(err instanceof ApiError ? err.message : 'Unable to update user'),
  });

  const retryOutboxMutation = useMutation({
    mutationFn: (id: string) => apiRequest(`/platform/outbox/${id}/retry`, { method: 'POST' }),
    onSuccess: () => {
      notifySuccess('Outbox event queued for retry');
      void qc.invalidateQueries({ queryKey: ['platform-jobs'] });
    },
    onError: (err) => notifyError(err instanceof ApiError ? err.message : 'Retry failed'),
  });

  const ov = overviewQuery.data;
  const orgChartData = ov
    ? [
        { label: 'Active', count: ov.organizations.active },
        { label: 'Pending', count: ov.organizations.pendingVerification },
        { label: 'Suspended', count: ov.organizations.suspended },
      ]
    : [];

  return (
    <DashboardShell
      allowedRoles={['SUPER_ADMIN']}
      title="Platform Super Admin"
      navItems={NAV}
      activeTab={tab}
      onSelectTab={setTab}
    >
      {tab === 'overview' && (
        <div className="space-y-6">
          <PageHeader
            title="Platform Command Center"
            subtitle="Multi-tenant organization health, user activity, background queues, and AI telemetry."
          />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              label="Customer Organizations"
              value={ov?.organizations.customerTotal ?? 0}
              subtext={`${ov?.organizations.active ?? 0} active • ${ov?.organizations.suspended ?? 0} suspended`}
              icon={Building2}
              tone="blue"
              loading={overviewQuery.isLoading}
            />
            <StatCard
              label="Platform Users"
              value={ov?.totalUsers ?? 0}
              subtext={`${ov?.totalEmployees ?? 0} employee records`}
              icon={Users}
              tone="indigo"
              loading={overviewQuery.isLoading}
            />
            <StatCard
              label="Background Jobs"
              value={ov?.jobs.completed ?? 0}
              subtext={`${ov?.jobs.failed ?? 0} failed / dead-letter`}
              icon={Cpu}
              tone="emerald"
              loading={overviewQuery.isLoading}
            />
            <StatCard
              label="AI Requests"
              value={ov?.aiMetrics.totalRequests ?? 0}
              subtext={`Avg ${ov?.aiMetrics.avgLatencyMs ?? 0}ms • ${ov?.aiMetrics.totalTokens ?? 0} tokens`}
              icon={Bot}
              tone="amber"
              loading={overviewQuery.isLoading}
            />
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <div className="rounded-2xl border bg-[var(--bg-surface)] p-6">
              <h3 className="font-semibold mb-4">Organization Status Distribution</h3>
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={orgChartData}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                    <XAxis dataKey="label" fontSize={12} />
                    <YAxis allowDecimals={false} fontSize={12} />
                    <Tooltip />
                    <Bar dataKey="count" fill="#2563EB" radius={[8, 8, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="rounded-2xl border bg-[var(--bg-surface)] p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-semibold">Recent Organizations</h3>
                <button type="button" onClick={() => setTab('organizations')} className="text-xs font-semibold text-blue-600 hover:underline">
                  View All
                </button>
              </div>
              <div className="divide-y">
                {(ov?.recentOrgs ?? []).map((o) => (
                  <div key={o.id} className="py-2.5 flex items-center justify-between text-sm">
                    <div>
                      <p className="font-medium">{o.name}</p>
                      <p className="text-xs text-[var(--text-secondary)]">/{o.slug}</p>
                    </div>
                    <StatusBadge status={o.status} />
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === 'organizations' && (
        <div className="space-y-5">
          <PageHeader
            title="Registered Organizations"
            subtitle="Manage tenant workspaces, verify statuses, and enforce platform suspension policies."
          />

          <div className="flex flex-wrap gap-3">
            <div className="relative flex-1 min-w-[220px] max-w-sm">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-[var(--text-secondary)]" />
              <input
                value={orgSearch}
                onChange={(e) => setOrgSearch(e.target.value)}
                placeholder="Search by name, slug, or industry..."
                className="w-full rounded-xl border bg-[var(--bg-surface)] pl-9 pr-3 py-2 text-sm"
              />
            </div>
            <select
              value={orgStatus}
              onChange={(e) => setOrgStatus(e.target.value)}
              className="rounded-xl border bg-[var(--bg-surface)] px-3 py-2 text-sm"
            >
              <option value="">All Statuses</option>
              <option value="ACTIVE">Active</option>
              <option value="PENDING_VERIFICATION">Pending Verification</option>
              <option value="SUSPENDED">Suspended</option>
            </select>
          </div>

          {orgsQuery.isLoading ? (
            <TableSkeleton rows={5} cols={6} />
          ) : orgsQuery.isError ? (
            <ErrorBanner message="Failed to load organizations." onRetry={() => void orgsQuery.refetch()} />
          ) : (orgsQuery.data?.organizations ?? []).length === 0 ? (
            <EmptyState title="No organizations match your filter" description="Try clearing the search or status filter." />
          ) : (
            <div className="rounded-2xl border bg-[var(--bg-surface)] overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-[var(--bg-elevated)] text-left text-xs uppercase text-[var(--text-secondary)]">
                    <tr>
                      <th className="px-4 py-3">Organization</th>
                      <th className="px-4 py-3">Industry</th>
                      <th className="px-4 py-3">Administrator</th>
                      <th className="px-4 py-3">Employees</th>
                      <th className="px-4 py-3">Users</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {(orgsQuery.data?.organizations ?? []).map((o) => (
                      <tr key={o.id} className="hover:bg-[var(--bg-elevated)]/60">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-600/10 text-blue-600 font-bold text-xs">
                              {o.name.slice(0, 2).toUpperCase()}
                            </div>
                            <div>
                              <p className="font-semibold">
                                {o.name}{' '}
                                {o.isInternal && (
                                  <span className="ml-1 rounded bg-slate-200 dark:bg-slate-800 px-1.5 py-0.5 text-[10px] font-semibold">
                                    INTERNAL
                                  </span>
                                )}
                              </p>
                              <p className="text-xs font-mono text-[var(--text-secondary)]">/{o.slug}</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3">{o.industry || '—'}</td>
                        <td className="px-4 py-3">
                          {o.companyAdmin ? (
                            <div>
                              <p className="font-medium">{o.companyAdmin.fullName}</p>
                              <p className="text-xs text-[var(--text-secondary)]">{o.companyAdmin.email}</p>
                            </div>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="px-4 py-3">{o._count.employees}</td>
                        <td className="px-4 py-3">{o._count.memberships}</td>
                        <td className="px-4 py-3"><StatusBadge status={o.status} /></td>
                        <td className="px-4 py-3 text-right">
                          {!o.isInternal && (
                            <button
                              type="button"
                              onClick={() => setConfirmOrg(o)}
                              className={`rounded-xl px-3 py-1.5 text-xs font-semibold border ${
                                o.status === 'ACTIVE'
                                  ? 'border-rose-300 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40'
                                  : 'border-emerald-300 text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/40'
                              }`}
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
            </div>
          )}

          <ConfirmModal
            open={Boolean(confirmOrg)}
            title={confirmOrg?.status === 'ACTIVE' ? `Suspend ${confirmOrg?.name}?` : `Reactivate ${confirmOrg?.name}?`}
            description={
              confirmOrg?.status === 'ACTIVE'
                ? 'Suspending this organization immediately blocks all its members from accessing protected APIs.'
                : 'Reactivating restores protected workspace access for active members.'
            }
            confirmLabel={confirmOrg?.status === 'ACTIVE' ? 'Suspend Organization' : 'Reactivate'}
            destructive={confirmOrg?.status === 'ACTIVE'}
            loading={toggleOrgMutation.isPending}
            onCancel={() => setConfirmOrg(null)}
            onConfirm={() => {
              if (confirmOrg) {
                toggleOrgMutation.mutate({
                  id: confirmOrg.id,
                  status: confirmOrg.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE',
                });
              }
            }}
          />
        </div>
      )}

      {tab === 'users' && (
        <div className="space-y-5">
          <PageHeader title="Platform Users" subtitle="Search users across tenants and manage account activation state." />
          <div className="flex flex-wrap gap-3">
            <div className="relative flex-1 min-w-[220px] max-w-sm">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-[var(--text-secondary)]" />
              <input
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="Search by name or email..."
                className="w-full rounded-xl border bg-[var(--bg-surface)] pl-9 pr-3 py-2 text-sm"
              />
            </div>
            <select
              value={userRole}
              onChange={(e) => setUserRole(e.target.value)}
              className="rounded-xl border bg-[var(--bg-surface)] px-3 py-2 text-sm"
            >
              <option value="">All Roles</option>
              <option value="SUPER_ADMIN">Super Admin</option>
              <option value="COMPANY_ADMIN">Company Admin</option>
              <option value="HR_OFFICER">HR Officer</option>
              <option value="MANAGER">Manager</option>
              <option value="PAYROLL_SPECIALIST">Payroll Specialist</option>
              <option value="EMPLOYEE">Employee</option>
            </select>
          </div>

          {usersQuery.isLoading ? (
            <TableSkeleton rows={6} cols={5} />
          ) : usersQuery.isError ? (
            <ErrorBanner message="Failed to load platform users." onRetry={() => void usersQuery.refetch()} />
          ) : (
            <div className="rounded-2xl border bg-[var(--bg-surface)] overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-[var(--bg-elevated)] text-left text-xs uppercase text-[var(--text-secondary)]">
                    <tr>
                      <th className="px-4 py-3">User</th>
                      <th className="px-4 py-3">Organization & Role</th>
                      <th className="px-4 py-3">Verified</th>
                      <th className="px-4 py-3">Last Login</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {(usersQuery.data?.users ?? []).map((u) => (
                      <tr key={u.id} className="hover:bg-[var(--bg-elevated)]/60">
                        <td className="px-4 py-3">
                          <p className="font-medium">{u.fullName}</p>
                          <p className="text-xs text-[var(--text-secondary)]">{u.email}</p>
                        </td>
                        <td className="px-4 py-3">
                          {u.memberships.map((m, i) => (
                            <p key={i} className="text-xs">
                              {m.organization.name} • <strong>{m.role}</strong>
                            </p>
                          ))}
                        </td>
                        <td className="px-4 py-3"><StatusBadge status={u.isEmailVerified ? 'VERIFIED' : 'PENDING'} /></td>
                        <td className="px-4 py-3 text-xs">{u.lastLoginAt ? new Date(u.lastLoginAt).toLocaleString() : 'Never'}</td>
                        <td className="px-4 py-3"><StatusBadge status={u.isActive ? 'ACTIVE' : 'SUSPENDED'} /></td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => toggleUserMutation.mutate({ id: u.id, isActive: !u.isActive })}
                            className="rounded-lg border px-2.5 py-1 text-xs font-semibold hover:bg-[var(--bg-muted)]"
                          >
                            {u.isActive ? 'Deactivate' : 'Activate'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'integrations' && (
        <div className="space-y-6">
          <PageHeader
            title="External Integrations"
            subtitle="Live connection and configuration status across database, storage, email, queue, payment, and AI providers."
            action={
              <button type="button" onClick={() => void integrationsQuery.refetch()} className="inline-flex items-center gap-1.5 rounded-xl border bg-[var(--bg-surface)] px-3 py-2 text-xs font-semibold">
                <RefreshCw className="h-3.5 w-3.5" />
                Refresh
              </button>
            }
          />
          {integrationsQuery.isLoading ? (
            <TableSkeleton rows={4} cols={3} />
          ) : (
            <>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {(integrationsQuery.data?.statuses ?? []).map((st) => (
                  <div key={st.name} className="rounded-2xl border bg-[var(--bg-surface)] p-5 card-interactive">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-blue-600">{st.category}</span>
                      <StatusBadge status={st.status} />
                    </div>
                    <h3 className="mt-2 font-semibold">{st.name}</h3>
                    <p className="mt-1 text-xs text-[var(--text-secondary)]">{st.detail}</p>
                  </div>
                ))}
              </div>
              <div className="rounded-2xl border bg-[var(--bg-surface)] overflow-hidden">
                <div className="border-b px-6 py-4 font-semibold text-sm">Recent Email Delivery Logs</div>
                <table className="w-full text-sm">
                  <thead className="bg-[var(--bg-elevated)] text-left text-xs uppercase text-[var(--text-secondary)]">
                    <tr>
                      <th className="px-4 py-3">Template</th>
                      <th className="px-4 py-3">Provider</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Timestamp</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {(integrationsQuery.data?.emailLogs ?? []).map((el) => (
                      <tr key={el.id}>
                        <td className="px-4 py-3 font-medium">{el.templateName}</td>
                        <td className="px-4 py-3">{el.provider}</td>
                        <td className="px-4 py-3"><StatusBadge status={el.status} /></td>
                        <td className="px-4 py-3 text-xs">{new Date(el.createdAt).toLocaleString()}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}

      {tab === 'jobs' && (
        <div className="space-y-6">
          <PageHeader title="Background Jobs & Outbox" subtitle="Monitor BullMQ worker executions and retry failed outbox events." />
          {jobsQuery.isLoading ? (
            <TableSkeleton rows={5} cols={4} />
          ) : (jobsQuery.data?.jobs ?? []).length === 0 && (jobsQuery.data?.outbox ?? []).length === 0 ? (
            <EmptyState title="No background jobs recorded yet" description="Scheduled BullMQ jobs and transactional outbox events will appear here." />
          ) : (
            <div className="space-y-6">
              {(jobsQuery.data?.outbox ?? []).length > 0 && (
                <div className="rounded-2xl border bg-[var(--bg-surface)] overflow-hidden">
                  <div className="border-b px-6 py-4 font-semibold text-sm">Transactional Outbox Events</div>
                  <div className="max-h-[420px] overflow-y-auto">
                  <table className="w-full text-sm">
                    <thead className="sticky top-0 z-10 bg-[var(--bg-elevated)] text-left text-xs uppercase text-[var(--text-secondary)] shadow-xs">
                      <tr>
                        <th className="px-4 py-3">Event Type</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3">Attempts</th>
                        <th className="px-4 py-3">Error</th>
                        <th className="px-4 py-3 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {(jobsQuery.data?.outbox ?? []).map((ob) => (
                        <tr key={ob.id}>
                          <td className="px-4 py-3 font-medium">{ob.eventType}</td>
                          <td className="px-4 py-3"><StatusBadge status={ob.status} /></td>
                          <td className="px-4 py-3">{ob.attempts}</td>
                          <td className="px-4 py-3 text-xs text-rose-600">{ob.lastError || '—'}</td>
                          <td className="px-4 py-3 text-right">
                            {['FAILED', 'DEAD_LETTER'].includes(ob.status) && (
                              <button type="button" onClick={() => retryOutboxMutation.mutate(ob.id)} className="rounded-lg btn-primary px-2.5 py-1 text-xs font-semibold">
                                Retry
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  </div>
                </div>
              )}
              {(jobsQuery.data?.jobs ?? []).length > 0 && (
                <div className="rounded-2xl border bg-[var(--bg-surface)] overflow-hidden">
                  <div className="border-b px-6 py-4 font-semibold text-sm">Worker Job Executions</div>
                  <div className="max-h-[420px] overflow-y-auto">
                  <table className="w-full text-sm">
                    <thead className="sticky top-0 z-10 bg-[var(--bg-elevated)] text-left text-xs uppercase text-[var(--text-secondary)] shadow-xs">
                      <tr>
                        <th className="px-4 py-3">Queue</th>
                        <th className="px-4 py-3">Job Name</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3">Created</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {(jobsQuery.data?.jobs ?? []).map((j) => (
                        <tr key={j.id}>
                          <td className="px-4 py-3 font-mono text-xs">{j.queueName}</td>
                          <td className="px-4 py-3 font-medium">{j.jobName}</td>
                          <td className="px-4 py-3"><StatusBadge status={j.status} /></td>
                          <td className="px-4 py-3 text-xs">{new Date(j.createdAt).toLocaleString()}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {tab === 'audit' && (
        <div className="space-y-4">
          <PageHeader
            title="Platform Audit Logs"
            subtitle="Cross-platform security, tenant lifecycle, and administrative audit trail."
            action={
              <button
                type="button"
                onClick={() => {
                  const logs = auditQuery.data?.logs ?? [];
                  const csv = ['Timestamp,Org,ActorRole,Action,ResourceType,RequestId', ...logs.map((l) => `${l.createdAt},${l.organization?.name || 'Platform'},${l.actorRole || ''},${l.action},${l.resourceType},${l.requestId || ''}`)].join('\n');
                  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = 'platform-audit-logs.csv';
                  a.click();
                  URL.revokeObjectURL(url);
                  notifySuccess('Platform audit logs exported');
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border bg-[var(--bg-surface)] px-3 py-2 text-xs font-semibold"
              >
                <Download className="h-3.5 w-3.5" />
                Export CSV
              </button>
            }
          />
          <div className="relative max-w-sm">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-[var(--text-secondary)]" />
            <input
              value={auditSearch}
              onChange={(e) => setAuditSearch(e.target.value)}
              placeholder="Search action, resource, or request ID..."
              className="w-full rounded-xl border bg-[var(--bg-surface)] pl-9 pr-3 py-2 text-sm"
            />
          </div>
          {auditQuery.isLoading ? (
            <TableSkeleton rows={6} cols={5} />
          ) : (
            <div className="rounded-2xl border bg-[var(--bg-surface)] overflow-hidden">
              <div className="max-h-[460px] overflow-y-auto">
              <table className="w-full text-sm">
                <thead className="sticky top-0 z-10 bg-[var(--bg-elevated)] text-left text-xs uppercase text-[var(--text-secondary)] shadow-xs">
                  <tr>
                    <th className="px-4 py-3">Timestamp</th>
                    <th className="px-4 py-3">Organization</th>
                    <th className="px-4 py-3">Actor Role</th>
                    <th className="px-4 py-3">Action</th>
                    <th className="px-4 py-3">Resource</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {(auditQuery.data?.logs ?? []).map((l) => (
                    <tr key={l.id}>
                      <td className="px-4 py-3 text-xs">{new Date(l.createdAt).toLocaleString()}</td>
                      <td className="px-4 py-3">{l.organization?.name || 'Platform'}</td>
                      <td className="px-4 py-3">{l.actorRole || 'SYSTEM'}</td>
                      <td className="px-4 py-3 font-medium">{l.action}</td>
                      <td className="px-4 py-3">{l.resourceType}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'health' && (
        <div className="space-y-6">
          <PageHeader
            title="System Health"
            subtitle="Live dependency probes and response latencies across PeopleCore services."
            action={
              <button type="button" onClick={() => void healthQuery.refetch()} className="inline-flex items-center gap-1.5 rounded-xl btn-primary px-3.5 py-2 text-xs font-semibold">
                <RefreshCw className="h-3.5 w-3.5" />
                Run Health Check
              </button>
            }
          />
          {healthQuery.isLoading ? (
            <TableSkeleton rows={3} cols={3} />
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <StatCard label="Express API" value={(healthQuery.data?.api || 'down').toUpperCase()} subtext={`Uptime: ${healthQuery.data?.uptimeSeconds ?? 0}s`} icon={Server} tone="blue" />
              <StatCard label="Supabase PostgreSQL" value={(healthQuery.data?.database || 'down').toUpperCase()} subtext={`Latency: ${healthQuery.data?.databaseLatencyMs ?? 0}ms`} icon={ShieldCheck} tone="emerald" />
              <StatCard label="Redis Cache & Queue" value={(healthQuery.data?.redis || 'down').toUpperCase()} subtext={healthQuery.data?.redisLatencyMs ? `Latency: ${healthQuery.data.redisLatencyMs}ms` : 'Unavailable'} icon={Cpu} tone={healthQuery.data?.redis === 'up' ? 'emerald' : 'rose'} />
              <StatCard label="Python FastAPI Engine" value={(healthQuery.data?.python || 'down').toUpperCase()} subtext={healthQuery.data?.pythonLatencyMs ? `Latency: ${healthQuery.data.pythonLatencyMs}ms` : 'Unavailable'} icon={Activity} tone={healthQuery.data?.python === 'up' ? 'emerald' : 'rose'} />
            </div>
          )}
        </div>
      )}

      {tab === 'ai' && (
        <div className="space-y-6">
          <PageHeader title="AI Operations" subtitle="Provider usage, token consumption, latency metrics, and fallback monitoring." />
          {aiQuery.isLoading ? (
            <TableSkeleton rows={4} cols={4} />
          ) : (
            <>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <StatCard label="Total AI Requests" value={aiQuery.data?.summary.totalRequests ?? 0} subtext={`Provider: ${aiQuery.data?.summary.provider}`} icon={Bot} tone="blue" />
                <StatCard label="Total Tokens" value={aiQuery.data?.summary.totalTokens ?? 0} subtext={`Model: ${aiQuery.data?.summary.model}`} icon={Cpu} tone="indigo" />
                <StatCard label="Average Latency" value={`${aiQuery.data?.summary.avgLatencyMs ?? 0}ms`} icon={Activity} tone="emerald" />
                <StatCard label="Fallbacks" value={aiQuery.data?.summary.fallbackCount ?? 0} icon={ShieldCheck} tone="amber" />
              </div>
              <div className="rounded-2xl border bg-[var(--bg-surface)] overflow-hidden">
                <div className="border-b px-6 py-4 font-semibold text-sm">Recent AI Request Logs</div>
                <table className="w-full text-sm">
                  <thead className="bg-[var(--bg-elevated)] text-left text-xs uppercase text-[var(--text-secondary)]">
                    <tr>
                      <th className="px-4 py-3">Provider / Model</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Latency</th>
                      <th className="px-4 py-3">Fallback</th>
                      <th className="px-4 py-3">Timestamp</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {(aiQuery.data?.logs ?? []).map((l) => (
                      <tr key={l.id}>
                        <td className="px-4 py-3 font-medium">{l.provider} • {l.model}</td>
                        <td className="px-4 py-3"><StatusBadge status={l.status} /></td>
                        <td className="px-4 py-3">{l.latencyMs}ms</td>
                        <td className="px-4 py-3">{l.wasFallback ? 'Yes' : 'No'}</td>
                        <td className="px-4 py-3 text-xs">{new Date(l.createdAt).toLocaleString()}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}
    </DashboardShell>
  );
}
