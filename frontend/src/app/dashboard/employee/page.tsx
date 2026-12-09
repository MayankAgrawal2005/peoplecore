'use client';

import React, { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  Award,
  Bot,
  Calendar,
  CalendarCheck,
  ClipboardList,
  Clock,
  FileText,
  KeyRound,
  LayoutDashboard,
  Receipt,
  User,
  UserMinus,
} from 'lucide-react';
import { DashboardShell, NavItem } from '@/components/DashboardShell';
import { AttendancePanel } from '@/features/AttendancePanel';
import { LeavePanel } from '@/features/LeavePanel';
import { PayslipsPanel } from '@/features/PayslipsPanel';
import { DocumentsPanel } from '@/features/DocumentsPanel';
import { AIAssistantPanel } from '@/features/AIAssistantPanel';
import { PerformancePanel } from '@/features/PerformancePanel';
import { OffboardingPanel, OnboardingPanel } from '@/features/OnboardingOffboardingPanel';
import { useAuth } from '@/providers/AppProviders';
import { apiRequest, ApiError } from '@/lib/api';
import { notifyError, notifySuccess } from '@/lib/notify';
import { PageHeader, StatusBadge, TableSkeleton } from '@/components/ui/DesignSystem';

const NAV: NavItem[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'attendance', label: 'Attendance', icon: Clock },
  { id: 'leaves', label: 'My Leaves', icon: CalendarCheck },
  { id: 'calendar', label: 'Calendar', icon: Calendar },
  { id: 'onboarding', label: 'Onboarding', icon: ClipboardList },
  { id: 'payslips', label: 'Payslips', icon: Receipt },
  { id: 'documents', label: 'My Documents', icon: FileText },
  { id: 'performance', label: 'Performance', icon: Award },
  { id: 'offboarding', label: 'Resignation', icon: UserMinus },
  { id: 'ai', label: 'AI Assistant', icon: Bot },
  { id: 'profile', label: 'Profile & Security', icon: User },
];

export default function EmployeeDashboard() {
  const [tab, setTab] = useState('overview');
  const { user, organization } = useAuth();
  const [pwForm, setPwForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });

  const calQuery = useQuery({
    queryKey: ['calendar-events'],
    enabled: tab === 'calendar',
    queryFn: () => apiRequest<{ events: Array<{ id: string; title: string; type: string; startDate: string; endDate: string }> }>('/calendar/events'),
  });

  const changePw = useMutation({
    mutationFn: () => apiRequest('/auth/change-password', { method: 'POST', body: JSON.stringify(pwForm) }),
    onSuccess: () => {
      notifySuccess('Password updated successfully');
      setPwForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
    },
    onError: (err) => notifyError(err instanceof ApiError ? err.message : 'Unable to update password'),
  });

  return (
    <DashboardShell
      allowedRoles={['EMPLOYEE']}
      title="Employee Self-Service"
      navItems={NAV}
      activeTab={tab}
      onSelectTab={setTab}
    >
      {tab === 'overview' && (
        <div className="space-y-6">
          <AttendancePanel showAll={false} />
          <LeavePanel canApprove={false} />
        </div>
      )}
      {tab === 'attendance' && <AttendancePanel showAll={false} />}
      {tab === 'leaves' && <LeavePanel canApprove={false} />}
      {tab === 'calendar' && (
        <div className="space-y-4">
          <PageHeader
            title="My Calendar"
            subtitle="Company holidays and approved leave schedule."
            action={
              <a href="/api/v1/calendar/ics" className="rounded-xl border bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-semibold hover:bg-[var(--bg-muted)]">
                Download ICS
              </a>
            }
          />
          {calQuery.isLoading ? (
            <TableSkeleton rows={4} cols={3} />
          ) : (
            <div className="rounded-2xl border bg-[var(--bg-surface)] divide-y">
              {(calQuery.data?.events ?? []).map((ev) => (
                <div key={ev.id} className="p-4 flex items-center justify-between text-sm">
                  <div>
                    <p className="font-medium">{ev.title}</p>
                    <p className="text-xs text-[var(--text-secondary)]">{ev.startDate} → {ev.endDate}</p>
                  </div>
                  <StatusBadge status={ev.type} />
                </div>
              ))}
            </div>
          )}
        </div>
      )}
      {tab === 'onboarding' && <OnboardingPanel isHr={false} />}
      {tab === 'payslips' && <PayslipsPanel />}
      {tab === 'documents' && <DocumentsPanel />}
      {tab === 'performance' && <PerformancePanel mode="EMPLOYEE" />}
      {tab === 'offboarding' && <OffboardingPanel isHr={false} />}
      {tab === 'ai' && <AIAssistantPanel />}
      {tab === 'profile' && (
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="rounded-2xl border bg-[var(--bg-surface)] p-6 space-y-2.5 text-sm">
            <h3 className="font-semibold text-base">My Profile</h3>
            <p><strong>Name:</strong> {user?.fullName}</p>
            <p><strong>Email:</strong> {user?.email}</p>
            <p><strong>Organization:</strong> {organization?.name}</p>
            <p><strong>Timezone:</strong> {organization?.timezone}</p>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              changePw.mutate();
            }}
            className="rounded-2xl border bg-[var(--bg-surface)] p-6 space-y-3"
          >
            <div className="flex items-center gap-2 font-semibold">
              <KeyRound className="h-4 w-4 text-blue-600" />
              <h3>Change Password</h3>
            </div>
            <input
              type="password"
              required
              placeholder="Current Password"
              value={pwForm.currentPassword}
              onChange={(e) => setPwForm((f) => ({ ...f, currentPassword: e.target.value }))}
              className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
            />
            <input
              type="password"
              required
              minLength={8}
              placeholder="New Password"
              value={pwForm.newPassword}
              onChange={(e) => setPwForm((f) => ({ ...f, newPassword: e.target.value }))}
              className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
            />
            <input
              type="password"
              required
              minLength={8}
              placeholder="Confirm New Password"
              value={pwForm.confirmPassword}
              onChange={(e) => setPwForm((f) => ({ ...f, confirmPassword: e.target.value }))}
              className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
            />
            <button type="submit" disabled={changePw.isPending} className="rounded-xl btn-primary px-4 py-2 text-sm font-semibold">
              {changePw.isPending ? 'Updating...' : 'Update Password'}
            </button>
          </form>
        </div>
      )}
    </DashboardShell>
  );
}
