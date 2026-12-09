'use client';

import React, { useState } from 'react';
import { Calculator, FileText, LayoutDashboard, Wallet } from 'lucide-react';
import { DashboardShell, NavItem } from '@/components/DashboardShell';
import { PayrollPanel } from '@/features/PayrollPanel';
import { PayslipsPanel } from '@/features/PayslipsPanel';
import { AttendancePanel } from '@/features/AttendancePanel';

const NAV: NavItem[] = [
  { id: 'overview', label: 'Payroll Runs', icon: LayoutDashboard },
  { id: 'runs', label: 'Calculate & Export', icon: Calculator },
  { id: 'payslips', label: 'Payslips', icon: FileText },
  { id: 'my-workspace', label: 'My Attendance', icon: Wallet },
];

export default function PayrollDashboard() {
  const [tab, setTab] = useState('overview');

  return (
    <DashboardShell
      allowedRoles={['PAYROLL_SPECIALIST']}
      title="Payroll Specialist"
      navItems={NAV}
      activeTab={tab}
      onSelectTab={setTab}
    >
      {(tab === 'overview' || tab === 'runs') && <PayrollPanel canApprove={false} />}
      {tab === 'payslips' && <PayslipsPanel />}
      {tab === 'my-workspace' && <AttendancePanel showAll={false} />}
    </DashboardShell>
  );
}
