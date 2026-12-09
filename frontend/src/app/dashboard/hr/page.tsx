'use client';

import React, { useState } from 'react';
import {
  Award,
  BarChart3,
  CalendarCheck,
  ClipboardList,
  Clock,
  FileText,
  LayoutDashboard,
  Mail,
  User,
  UserMinus,
  Users,
} from 'lucide-react';
import { DashboardShell, NavItem } from '@/components/DashboardShell';
import { DirectoryPanel } from '@/features/DirectoryPanel';
import { InvitationsPanel } from '@/features/InvitationsPanel';
import { AttendancePanel } from '@/features/AttendancePanel';
import { LeavePanel } from '@/features/LeavePanel';
import { DocumentsPanel } from '@/features/DocumentsPanel';
import { AnalyticsPanel } from '@/features/AnalyticsPanel';
import { PerformancePanel } from '@/features/PerformancePanel';
import { OffboardingPanel, OnboardingPanel } from '@/features/OnboardingOffboardingPanel';
import { MyWorkspacePanel } from '@/features/MyWorkspacePanel';

const NAV: NavItem[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'employees', label: 'Employees', icon: Users },
  { id: 'invitations', label: 'Invite Employees', icon: Mail },
  { id: 'onboarding', label: 'Onboarding', icon: ClipboardList },
  { id: 'attendance', label: 'Attendance', icon: Clock },
  { id: 'leave', label: 'Leave Administration', icon: CalendarCheck },
  { id: 'performance', label: 'Performance', icon: Award },
  { id: 'documents', label: 'Documents', icon: FileText },
  { id: 'offboarding', label: 'Offboarding', icon: UserMinus },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  { id: 'my-workspace', label: 'My Workspace', icon: User },
];

export default function HRDashboard() {
  const [tab, setTab] = useState('overview');

  return (
    <DashboardShell
      allowedRoles={['HR_OFFICER']}
      title="HR Operations"
      navItems={NAV}
      activeTab={tab}
      onSelectTab={setTab}
    >
      {tab === 'overview' && <AnalyticsPanel />}
      {tab === 'employees' && <DirectoryPanel />}
      {tab === 'invitations' && <InvitationsPanel allowStaffRoles={false} />}
      {tab === 'onboarding' && <OnboardingPanel isHr />}
      {tab === 'attendance' && <AttendancePanel showAll canApproveCorrections />}
      {tab === 'leave' && <LeavePanel canApprove heading="Employee Leave Requests" />}
      {tab === 'performance' && <PerformancePanel mode="HR" />}
      {tab === 'documents' && <DocumentsPanel />}
      {tab === 'offboarding' && <OffboardingPanel isHr />}
      {tab === 'analytics' && <AnalyticsPanel />}
      {tab === 'my-workspace' && <MyWorkspacePanel />}
    </DashboardShell>
  );
}
