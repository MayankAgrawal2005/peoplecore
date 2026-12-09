'use client';

import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { apiRequest } from '@/lib/api';

interface WorkforceAnalytics {
  summary: {
    totalHeadcount: number;
    activeEmployees: number;
    inactiveEmployees: number;
    attritionRatePct: number;
    attendanceRatePct: number;
    totalOvertimeHours: number;
    totalApprovedLeaveDays: number;
  };
  departmentDistribution: Array<{ department: string; count: number }>;
  leaveUtilization: Array<{ leaveType: string; days: number }>;
}

export function AnalyticsPanel() {
  const { data, isLoading } = useQuery({
    queryKey: ['workforce-analytics'],
    queryFn: () => apiRequest<WorkforceAnalytics>('/analytics/workforce'),
  });

  if (isLoading) {
    return <div className="text-sm text-[var(--text-secondary)]">Computing workforce analytics...</div>;
  }

  if (!data) {
    return <div className="text-sm text-[var(--text-secondary)]">Analytics unavailable.</div>;
  }

  const s = data.summary;

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border bg-[var(--bg-surface)] p-5">
          <p className="text-xs text-[var(--text-secondary)]">Total Headcount</p>
          <p className="mt-1 text-2xl font-bold">{s.totalHeadcount}</p>
          <p className="text-xs text-emerald-600">{s.activeEmployees} active</p>
        </div>
        <div className="rounded-2xl border bg-[var(--bg-surface)] p-5">
          <p className="text-xs text-[var(--text-secondary)]">Attendance Rate</p>
          <p className="mt-1 text-2xl font-bold">{s.attendanceRatePct}%</p>
        </div>
        <div className="rounded-2xl border bg-[var(--bg-surface)] p-5">
          <p className="text-xs text-[var(--text-secondary)]">Attrition Rate</p>
          <p className="mt-1 text-2xl font-bold">{s.attritionRatePct}%</p>
        </div>
        <div className="rounded-2xl border bg-[var(--bg-surface)] p-5">
          <p className="text-xs text-[var(--text-secondary)]">Approved Leave Days</p>
          <p className="mt-1 text-2xl font-bold">{s.totalApprovedLeaveDays}</p>
        </div>
      </div>

      <div className="rounded-2xl border bg-[var(--bg-surface)] p-6">
        <h3 className="font-semibold mb-4">Department Distribution</h3>
        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data.departmentDistribution}>
              <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
              <XAxis dataKey="department" fontSize={12} />
              <YAxis allowDecimals={false} fontSize={12} />
              <Tooltip />
              <Bar dataKey="count" fill="#0f766e" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}
