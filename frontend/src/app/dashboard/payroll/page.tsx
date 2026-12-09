'use client';

import React, { useState } from 'react';
import { Calculator, FileText, Layers, LayoutDashboard, UserMinus, Wallet } from 'lucide-react';
import { DashboardShell, NavItem } from '@/components/DashboardShell';
import { PayrollPanel } from '@/features/PayrollPanel';
import { PayslipsPanel } from '@/features/PayslipsPanel';
import { AttendancePanel } from '@/features/AttendancePanel';
import { SalarySetupPanel } from '@/features/SalarySetupPanel';
import { OffboardingPanel } from '@/features/OnboardingOffboardingPanel';

const NAV: NavItem[] = [
  { id: 'overview', label: 'Payroll Runs', icon: LayoutDashboard },
  { id: 'salary-setup', label: 'Salary Structures', icon: Layers },
  { id: 'runs', label: 'Calculate & Export', icon: Calculator },
  { id: 'payslips', label: 'Payslips', icon: FileText },
  { id: 'settlements', label: 'Final Settlements', icon: UserMinus },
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
      {tab === 'salary-setup' && <SalarySetupPanel />}
      {tab === 'payslips' && <PayslipsPanel />}
      {tab === 'settlements' && <OffboardingPanel isHr={false} />}
      {tab === 'my-workspace' && <AttendancePanel showAll={false} />}
    </DashboardShell>
  );
}
