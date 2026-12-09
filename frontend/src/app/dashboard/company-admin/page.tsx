'use client';

import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  BarChart3,
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  FileSearch,
  LayoutDashboard,
  Mail,
  Settings,
  Shield,
  Users,
  Wallet,
} from 'lucide-react';
import { DashboardShell, NavItem } from '@/components/DashboardShell';
import { apiRequest } from '@/lib/api';
import { DirectoryPanel } from '@/features/DirectoryPanel';
import { InvitationsPanel } from '@/features/InvitationsPanel';
import { PayrollPanel } from '@/features/PayrollPanel';
import { AnalyticsPanel } from '@/features/AnalyticsPanel';

const NAV: NavItem[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'employees', label: 'Employees', icon: Users },
  { id: 'invitations', label: 'Invitations', icon: Mail },
  { id: 'payroll', label: 'Payroll Approvals', icon: Wallet },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  { id: 'organization', label: 'Departments & Roles', icon: Building2 },
  { id: 'shifts', label: 'Shifts & Holidays', icon: Clock },
  { id: 'audit', label: 'Audit Logs', icon: FileSearch },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export default function CompanyAdminDashboard() {
  const [tab, setTab] = useState('overview');

  const { data: setup } = useQuery({
    queryKey: ['setup-progress'],
    queryFn: () =>
      apiRequest<{
        progressPct: number;
        steps: Array<{ key: string; label: string; completed: boolean }>;
      }>('/org/setup-progress'),
  });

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
          <div className="rounded-2xl border bg-[var(--bg-surface)] p-6">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="font-semibold">Company Setup Progress</h2>
                <p className="text-xs text-[var(--text-secondary)]">
                  Calculated from live PostgreSQL organization configuration records.
                </p>
              </div>
              <span className="text-lg font-bold text-teal-700 dark:text-teal-400">
                {setup?.progressPct ?? 0}%
              </span>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {(setup?.steps ?? []).map((s) => (
                <div key={s.key} className="flex items-center gap-2.5 rounded-xl border p-3 text-sm">
                  <CheckCircle2
                    className={`h-4 w-4 shrink-0 ${
                      s.completed ? 'text-emerald-600' : 'text-[var(--text-secondary)] opacity-40'
                    }`}
                  />
                  <span>{s.label}</span>
                </div>
              ))}
            </div>
          </div>
          <AnalyticsPanel />
        </div>
      )}

      {tab === 'employees' && <DirectoryPanel />}
      {tab === 'invitations' && <InvitationsPanel allowStaffRoles />}
      {tab === 'payroll' && <PayrollPanel canApprove />}
      {tab === 'analytics' && <AnalyticsPanel />}
      {!['overview', 'employees', 'invitations', 'payroll', 'analytics'].includes(tab) && (
        <div className="rounded-2xl border bg-[var(--bg-surface)] p-6 text-sm text-[var(--text-secondary)]">
          Manage {tab} via `/api/v1/org/*` and `/api/v1/attendance/shifts`.
        </div>
      )}
    </DashboardShell>
  );
}
