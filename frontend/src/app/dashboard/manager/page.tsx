'use client';

import React, { useState } from 'react';
import { CalendarCheck, Clock, LayoutDashboard, Users } from 'lucide-react';
import { DashboardShell, NavItem } from '@/components/DashboardShell';
import { DirectoryPanel } from '@/features/DirectoryPanel';
import { AttendancePanel } from '@/features/AttendancePanel';
import { LeavePanel } from '@/features/LeavePanel';

const NAV: NavItem[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'team', label: 'My Team', icon: Users },
  { id: 'team-attendance', label: 'Team Attendance', icon: Clock },
  { id: 'leave-approvals', label: 'Leave Approvals', icon: CalendarCheck },
  { id: 'my-workspace', label: 'My Attendance', icon: Clock },
];

export default function ManagerDashboard() {
  const [tab, setTab] = useState('overview');

  return (
    <DashboardShell
      allowedRoles={['MANAGER']}
      title="Manager Workspace"
      navItems={NAV}
      activeTab={tab}
      onSelectTab={setTab}
    >
      {tab === 'overview' && <LeavePanel canApprove />}
      {tab === 'team' && <DirectoryPanel />}
      {tab === 'team-attendance' && <AttendancePanel showAll />}
      {tab === 'leave-approvals' && <LeavePanel canApprove />}
      {tab === 'my-workspace' && <AttendancePanel showAll={false} />}
    </DashboardShell>
  );
}
