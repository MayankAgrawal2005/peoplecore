'use client';

import React, { useState } from 'react';
import {
  Award,
  BarChart3,
  CalendarCheck,
  Clock,
  FileText,
  LayoutDashboard,
  Mail,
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

const NAV: NavItem[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'employees', label: 'Employees', icon: Users },
  { id: 'invitations', label: 'Invitations', icon: Mail },
  { id: 'attendance', label: 'Attendance', icon: Clock },
  { id: 'leave', label: 'Leave Administration', icon: CalendarCheck },
  { id: 'documents', label: 'Documents', icon: FileText },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  { id: 'performance', label: 'Performance', icon: Award },
  { id: 'offboarding', label: 'Offboarding', icon: UserMinus },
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
      {tab === 'attendance' && <AttendancePanel showAll />}
      {tab === 'leave' && <LeavePanel canApprove />}
      {tab === 'documents' && <DocumentsPanel />}
      {tab === 'analytics' && <AnalyticsPanel />}
      {!['overview', 'employees', 'invitations', 'attendance', 'leave', 'documents', 'analytics'].includes(tab) && (
        <div className="rounded-2xl border bg-[var(--bg-surface)] p-6 text-sm text-[var(--text-secondary)]">
          HR {tab} module connected to `/api/v1/{tab}`.
        </div>
      )}
    </DashboardShell>
  );
}
