'use client';

import React, { useState } from 'react';
import { Award, Calendar, CalendarCheck, Clock, LayoutDashboard, User, Users } from 'lucide-react';
import { DashboardShell, NavItem } from '@/components/DashboardShell';
import { DirectoryPanel } from '@/features/DirectoryPanel';
import { AttendancePanel } from '@/features/AttendancePanel';
import { LeavePanel } from '@/features/LeavePanel';
import { PerformancePanel } from '@/features/PerformancePanel';
import { MyWorkspacePanel } from '@/features/MyWorkspacePanel';
import { CalendarShiftsPanel } from '@/features/CalendarShiftsPanel';
import { ManagerOverviewPanel } from '@/features/ManagerOverviewPanel';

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

  return (
    <DashboardShell
      allowedRoles={['MANAGER']}
      title="Manager Workspace"
      navItems={NAV}
      activeTab={tab}
      onSelectTab={setTab}
    >
      {tab === 'overview' && <ManagerOverviewPanel onNavigate={setTab} />}
      {tab === 'team' && <DirectoryPanel readOnly />}
      {tab === 'team-attendance' && <AttendancePanel showAll canApproveCorrections />}
      {tab === 'leave-approvals' && <LeavePanel canApprove />}
      {tab === 'performance' && <PerformancePanel mode="MANAGER" />}
      {tab === 'calendar' && <CalendarShiftsPanel isManager />}
      {tab === 'my-workspace' && <MyWorkspacePanel />}
    </DashboardShell>
  );
}
