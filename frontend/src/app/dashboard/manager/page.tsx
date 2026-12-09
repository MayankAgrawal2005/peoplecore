'use client';

import React, { useState } from 'react';
import { Award, Calendar, CalendarCheck, Clock, LayoutDashboard, User, Users } from 'lucide-react';
import { DashboardShell, NavItem } from '@/components/DashboardShell';
import { DirectoryPanel } from '@/features/DirectoryPanel';
import { AttendancePanel } from '@/features/AttendancePanel';
import { LeavePanel } from '@/features/LeavePanel';
import { PerformancePanel } from '@/features/PerformancePanel';
import { MyWorkspacePanel } from '@/features/MyWorkspacePanel';
import { apiRequest } from '@/lib/api';
import { useQuery } from '@tanstack/react-query';
import { PageHeader, StatusBadge, TableSkeleton } from '@/components/ui/DesignSystem';

const NAV: NavItem[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'team', label: 'My Team', icon: Users },
  { id: 'team-attendance', label: 'Team Attendance & Corrections', icon: Clock },
  { id: 'leave-approvals', label: 'Leave Approvals', icon: CalendarCheck },
  { id: 'calendar', label: 'Team Calendar', icon: Calendar },
  { id: 'performance', label: 'Goals & Reviews', icon: Award },
  { id: 'my-workspace', label: 'My Workspace', icon: User },
];

export default function ManagerDashboard() {
  const [tab, setTab] = useState('overview');
  const calQuery = useQuery({
    queryKey: ['calendar-events'],
    enabled: tab === 'calendar',
    queryFn: () => apiRequest<{ events: Array<{ id: string; title: string; type: string; startDate: string; endDate: string }> }>('/calendar/events'),
  });

  return (
    <DashboardShell
      allowedRoles={['MANAGER']}
      title="Manager Workspace"
      navItems={NAV}
      activeTab={tab}
      onSelectTab={setTab}
    >
      {tab === 'overview' && <LeavePanel canApprove />}
      {tab === 'team' && <DirectoryPanel readOnly />}
      {tab === 'team-attendance' && <AttendancePanel showAll canApproveCorrections />}
      {tab === 'leave-approvals' && <LeavePanel canApprove />}
      {tab === 'performance' && <PerformancePanel mode="MANAGER" />}
      {tab === 'calendar' && (
        <div className="space-y-4">
          <PageHeader
            title="Team Calendar"
            subtitle="Approved team leaves and company holidays."
            action={
              <a href="/api/v1/calendar/ics" className="rounded-xl border bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-semibold hover:bg-[var(--bg-muted)]">
                Download ICS Feed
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
      {tab === 'my-workspace' && <MyWorkspacePanel />}
    </DashboardShell>
  );
}
