'use client';

import React, { useState } from 'react';
import { Bot, CalendarCheck, Clock, FileText, LayoutDashboard, Receipt, User } from 'lucide-react';
import { DashboardShell, NavItem } from '@/components/DashboardShell';
import { AttendancePanel } from '@/features/AttendancePanel';
import { LeavePanel } from '@/features/LeavePanel';
import { PayslipsPanel } from '@/features/PayslipsPanel';
import { DocumentsPanel } from '@/features/DocumentsPanel';
import { AIAssistantPanel } from '@/features/AIAssistantPanel';
import { useAuth } from '@/providers/AppProviders';

const NAV: NavItem[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'attendance', label: 'Attendance', icon: Clock },
  { id: 'leaves', label: 'My Leaves', icon: CalendarCheck },
  { id: 'payslips', label: 'Payslips', icon: Receipt },
  { id: 'documents', label: 'My Documents', icon: FileText },
  { id: 'ai', label: 'AI Assistant', icon: Bot },
  { id: 'profile', label: 'My Profile', icon: User },
];

export default function EmployeeDashboard() {
  const [tab, setTab] = useState('overview');
  const { user, organization } = useAuth();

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
      {tab === 'payslips' && <PayslipsPanel />}
      {tab === 'documents' && <DocumentsPanel />}
      {tab === 'ai' && <AIAssistantPanel />}
      {tab === 'profile' && (
        <div className="rounded-2xl border bg-[var(--bg-surface)] p-6 space-y-2 text-sm">
          <h3 className="font-semibold text-base">My Profile</h3>
          <p>Name: {user?.fullName}</p>
          <p>Email: {user?.email}</p>
          <p>Organization: {organization?.name}</p>
          <p>Timezone: {organization?.timezone}</p>
        </div>
      )}
    </DashboardShell>
  );
}
