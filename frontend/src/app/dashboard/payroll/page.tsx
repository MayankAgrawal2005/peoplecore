'use client';

import React, { useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Calculator,
  CalendarRange,
  FileSpreadsheet,
  FileText,
  Layers,
  LayoutDashboard,
  Sliders,
  User,
  UserCheck,
  UserMinus,
} from 'lucide-react';
import { DashboardShell, NavItem } from '@/components/DashboardShell';
import { PayrollPanel } from '@/features/PayrollPanel';
import { PayslipsPanel } from '@/features/PayslipsPanel';
import { SalarySetupPanel } from '@/features/SalarySetupPanel';
import { OffboardingPanel } from '@/features/OnboardingOffboardingPanel';
import { AnalyticsPanel } from '@/features/AnalyticsPanel';
import { MyWorkspacePanel } from '@/features/MyWorkspacePanel';

const NAV: NavItem[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'components', label: 'Salary Components', icon: Sliders },
  { id: 'structures', label: 'Salary Structures', icon: Layers },
  { id: 'assignments', label: 'Employee Salary Assignments', icon: UserCheck },
  { id: 'periods', label: 'Payroll Periods', icon: CalendarRange },
  { id: 'runs', label: 'Payroll Runs', icon: Calculator },
  { id: 'exceptions', label: 'Payroll Exceptions', icon: AlertTriangle },
  { id: 'payslips', label: 'Payslips', icon: FileText },
  { id: 'exports', label: 'Simulated Bank Exports', icon: FileSpreadsheet },
  { id: 'settlements', label: 'Final Settlements', icon: UserMinus },
  { id: 'reports', label: 'Payroll Reports', icon: BarChart3 },
  { id: 'my-workspace', label: 'My Workspace', icon: User },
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
      {(tab === 'overview' || tab === 'periods' || tab === 'runs' || tab === 'exceptions' || tab === 'exports') && (
        <PayrollPanel canApprove={false} />
      )}
      {tab === 'components' && <SalarySetupPanel key="comp" initialTab="components" />}
      {tab === 'structures' && <SalarySetupPanel key="struct" initialTab="structures" />}
      {tab === 'assignments' && <SalarySetupPanel key="assign" initialTab="assignments" />}
      {tab === 'payslips' && <PayslipsPanel />}
      {tab === 'settlements' && <OffboardingPanel isHr={false} />}
      {tab === 'reports' && <AnalyticsPanel />}
      {tab === 'my-workspace' && <MyWorkspacePanel />}
    </DashboardShell>
  );
}
