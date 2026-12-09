'use client';

import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  BarChart3,
  Building2,
  CheckCircle2,
  Clock,
  FileSearch,
  LayoutDashboard,
  Mail,
  Settings,
  Users,
  Wallet,
} from 'lucide-react';
import { DashboardShell, NavItem } from '@/components/DashboardShell';
import { apiRequest } from '@/lib/api';
import { DirectoryPanel } from '@/features/DirectoryPanel';
import { InvitationsPanel } from '@/features/InvitationsPanel';
import { PayrollPanel } from '@/features/PayrollPanel';
import { AnalyticsPanel } from '@/features/AnalyticsPanel';
import { OrgManagementPanel } from '@/features/OrgManagementPanel';
import { ShiftsHolidaysPanel } from '@/features/ShiftsHolidaysPanel';
import { OrgAuditLogsPanel, OrgSettingsPanel } from '@/features/OrgSettingsAuditPanel';
import { PageHeader, StatCard } from '@/components/ui/DesignSystem';

const NAV: NavItem[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'organization', label: 'Departments & Designations', icon: Building2 },
  { id: 'shifts', label: 'Shifts, Holidays & Leave', icon: Clock },
  { id: 'invitations', label: 'Staff Invitations', icon: Mail },
  { id: 'employees', label: 'Employees', icon: Users },
  { id: 'payroll', label: 'Payroll Approvals', icon: Wallet },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  { id: 'audit', label: 'Audit Logs', icon: FileSearch },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export default function CompanyAdminDashboard() {
  const [tab, setTab] = useState('overview');

  const setupQuery = useQuery({
    queryKey: ['setup-progress'],
    queryFn: () =>
      apiRequest<{
        progressPct: number;
        steps: Array<{ key: string; label: string; completed: boolean }>;
      }>('/org/setup-progress'),
  });

  const empQuery = useQuery({
    queryKey: ['employees-count'],
    queryFn: () => apiRequest<{ pagination: { total: number } }>('/employees?pageSize=1'),
  });

  const deptQuery = useQuery({
    queryKey: ['org-departments'],
    queryFn: () => apiRequest<{ departments: Array<{ id: string }> }>('/org/departments'),
  });

  const invQuery = useQuery({
    queryKey: ['invitations'],
    queryFn: () => apiRequest<{ invitations: Array<{ status: string }> }>('/invitations'),
  });

  const pendingInvites = (invQuery.data?.invitations ?? []).filter((i) =>
    ['PENDING_DELIVERY', 'SENT'].includes(i.status)
  ).length;

  return (
    <DashboardShell
      allowedRoles={['COMPANY_ADMIN']}
      title="Company Administrator"
      navItems={NAV}
      activeTab={tab}
      onSelectTab={setTab}
    >
      {tab === 'overview' && (
        <div className="space-y-6">
          <PageHeader
            title="Organization Overview"
            subtitle="Configure departments, designations, shifts, leave policies, staff invitations, and payroll approvals."
          />

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard label="Total Employees" value={empQuery.data?.pagination.total ?? 0} icon={Users} tone="blue" loading={empQuery.isLoading} />
            <StatCard label="Departments" value={(deptQuery.data?.departments ?? []).length} icon={Building2} tone="indigo" loading={deptQuery.isLoading} />
            <StatCard label="Pending Invitations" value={pendingInvites} icon={Mail} tone="amber" loading={invQuery.isLoading} />
            <StatCard label="Setup Completion" value={`${setupQuery.data?.progressPct ?? 0}%`} icon={CheckCircle2} tone="emerald" loading={setupQuery.isLoading} />
          </div>

          <div className="rounded-2xl border bg-[var(--bg-surface)] p-6">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="font-semibold">Company Setup Checklist</h3>
                <p className="text-xs text-[var(--text-secondary)]">
                  Calculated from live PostgreSQL organization configuration records.
                </p>
              </div>
              <span className="text-lg font-bold text-blue-600">
                {setupQuery.data?.progressPct ?? 0}%
              </span>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {(setupQuery.data?.steps ?? []).map((s) => (
                <button
                  key={s.key}
                  type="button"
                  onClick={() => {
                    if (s.key === 'departments') setTab('organization');
                    else if (['shifts', 'holidays', 'leave_policies'].includes(s.key)) setTab('shifts');
                    else if (s.key === 'staff') setTab('invitations');
                    else if (s.key === 'organization') setTab('settings');
                  }}
                  className="flex items-center gap-2.5 rounded-xl border p-3 text-left text-sm hover:bg-[var(--bg-elevated)] transition-colors"
                >
                  <CheckCircle2
                    className={`h-4 w-4 shrink-0 ${
                      s.completed ? 'text-emerald-600' : 'text-[var(--text-secondary)] opacity-40'
                    }`}
                  />
                  <span>{s.label}</span>
                </button>
              ))}
            </div>
          </div>
          <AnalyticsPanel />
        </div>
      )}

      {tab === 'organization' && <OrgManagementPanel />}
      {tab === 'shifts' && <ShiftsHolidaysPanel />}
      {tab === 'invitations' && <InvitationsPanel allowStaffRoles />}
      {tab === 'employees' && <DirectoryPanel />}
      {tab === 'payroll' && <PayrollPanel canApprove />}
      {tab === 'analytics' && <AnalyticsPanel />}
      {tab === 'audit' && <OrgAuditLogsPanel />}
      {tab === 'settings' && <OrgSettingsPanel />}
    </DashboardShell>
  );
}
