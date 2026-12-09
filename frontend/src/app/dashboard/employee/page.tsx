'use client';

import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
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
import { MyWorkspacePanel } from '@/features/MyWorkspacePanel';
import { apiRequest } from '@/lib/api';
import { PageHeader, StatusBadge, TableSkeleton } from '@/components/ui/DesignSystem';

const NAV: NavItem[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'profile', label: 'My Profile', icon: User },
  { id: 'onboarding', label: 'Onboarding', icon: ClipboardList },
  { id: 'attendance', label: 'Attendance', icon: Clock },
  { id: 'leaves', label: 'Leave Requests', icon: CalendarCheck },
  { id: 'calendar', label: 'Calendar & Shifts', icon: Calendar },
  { id: 'documents', label: 'My Documents', icon: FileText },
  { id: 'payslips', label: 'Payslips', icon: Receipt },
  { id: 'performance', label: 'Performance', icon: Award },
  { id: 'offboarding', label: 'Resignation', icon: UserMinus },
  { id: 'ai', label: 'AI HR Assistant', icon: Bot },
  { id: 'security', label: 'Account Settings', icon: KeyRound },
];

export default function EmployeeDashboard() {
  const [tab, setTab] = useState('overview');

  const calQuery = useQuery({
    queryKey: ['calendar-events'],
    enabled: tab === 'calendar',
    queryFn: () => apiRequest<{ events: Array<{ id: string; title: string; type: string; startDate: string; endDate: string }> }>('/calendar/events'),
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
      {tab === 'profile' && <MyWorkspacePanel defaultSection="profile" />}
      {tab === 'attendance' && <AttendancePanel showAll={false} />}
      {tab === 'leaves' && <LeavePanel canApprove={false} />}
      {tab === 'calendar' && (
        <div className="space-y-4">
          <PageHeader
            title="Calendar & Shifts"
            subtitle="Company holidays, assigned shift schedule, and approved leave dates."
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
      {tab === 'security' && <MyWorkspacePanel defaultSection="security" />}
    </DashboardShell>
  );
}
