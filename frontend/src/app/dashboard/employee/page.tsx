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
import { CalendarShiftsPanel } from '@/features/CalendarShiftsPanel';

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
      {tab === 'profile' && <MyWorkspacePanel defaultSection="profile" hideTabs />}
      {tab === 'attendance' && <AttendancePanel showAll={false} />}
      {tab === 'leaves' && <LeavePanel canApprove={false} />}
      {tab === 'calendar' && <CalendarShiftsPanel />}
      {tab === 'onboarding' && <OnboardingPanel isHr={false} />}
      {tab === 'payslips' && <PayslipsPanel scope="self" />}
      {tab === 'documents' && <DocumentsPanel scope="self" />}
      {tab === 'performance' && <PerformancePanel mode="EMPLOYEE" />}
      {tab === 'offboarding' && <OffboardingPanel isHr={false} />}
      {tab === 'ai' && <AIAssistantPanel />}
      {tab === 'security' && <MyWorkspacePanel defaultSection="security" hideTabs />}
    </DashboardShell>
  );
}
