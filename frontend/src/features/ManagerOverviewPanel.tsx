'use client';

import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Award, CalendarCheck, Clock, Target, Users } from 'lucide-react';
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/providers/AppProviders';
import { PageHeader, StatCard, StatusBadge, TableSkeleton } from '@/components/ui/DesignSystem';

export function ManagerOverviewPanel({ onNavigate }: { onNavigate: (tab: string) => void }) {
  const { user } = useAuth();

  const teamQuery = useQuery({
    queryKey: ['employees', user?.id, 'manager-overview'],
    queryFn: () =>
      apiRequest<{
        employees: Array<{ id: string; fullName: string; employeeCode: string; status: string }>;
      }>('/employees?pageSize=100'),
  });

  const attQuery = useQuery({
    queryKey: ['attendance-records', user?.id, 'org'],
    queryFn: () =>
      apiRequest<{ records: Array<{ id: string; shiftDate: string; status: string }> }>('/attendance/records'),
  });

  const corrQuery = useQuery({
    queryKey: ['attendance-corrections', user?.id, 'org'],
    queryFn: () => apiRequest<{ corrections: Array<{ id: string; status: string }> }>('/attendance/corrections'),
  });

  const leaveQuery = useQuery({
    queryKey: ['leave-requests', user?.id, 'org'],
    queryFn: () =>
      apiRequest<{
        requests: Array<{
          id: string;
          status: string;
          startDate: string;
          endDate: string;
          employee?: { fullName: string };
          leaveType?: { name: string };
        }>;
      }>('/leave/requests'),
  });

  const goalsQuery = useQuery({
    queryKey: ['perf-goals', user?.id],
    queryFn: () => apiRequest<{ goals: Array<{ id: string; status: string; progressPct: number }> }>('/performance/goals'),
  });

  const reviewsQuery = useQuery({
    queryKey: ['perf-reviews', user?.id],
    queryFn: () => apiRequest<{ reviews: Array<{ id: string; status: string }> }>('/performance/reviews'),
  });

  const team = teamQuery.data?.employees ?? [];
  const todayStr = new Date().toISOString().slice(0, 10);
  const presentToday = (attQuery.data?.records ?? []).filter(
    (r) => r.shiftDate.slice(0, 10) === todayStr && (r.status === 'PRESENT' || r.status === 'LATE')
  ).length;
  const pendingLeaves = (leaveQuery.data?.requests ?? []).filter((r) => r.status === 'PENDING');
  const pendingCorrs = (corrQuery.data?.corrections ?? []).filter((c) => c.status === 'PENDING');
  const activeGoals = (goalsQuery.data?.goals ?? []).filter((g) => g.status !== 'COMPLETED');
  const pendingReviews = (reviewsQuery.data?.reviews ?? []).filter((r) => r.status === 'MANAGER_REVIEW');

  return (
    <div className="space-y-6">
      <PageHeader
        title="Manager Overview"
        subtitle="Real-time summary of your reporting team's attendance, pending approvals, and performance goals."
      />

      {teamQuery.isLoading ? (
        <TableSkeleton rows={2} cols={4} />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard
            label="Reporting Team"
            value={team.length}
            subtext={`${team.filter((e) => e.status === 'ACTIVE').length} active`}
            icon={Users}
          />
          <StatCard label="Present Today" value={presentToday} icon={Clock} tone="emerald" />
          <StatCard
            label="Pending Leave Approvals"
            value={pendingLeaves.length}
            subtext={`${pendingCorrs.length} attendance correction(s)`}
            icon={CalendarCheck}
            tone={pendingLeaves.length > 0 ? 'amber' : 'blue'}
          />
          <StatCard
            label="Active Team Goals"
            value={activeGoals.length}
            subtext={`${pendingReviews.length} review(s) awaiting you`}
            icon={Target}
            tone="indigo"
          />
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border bg-[var(--bg-surface)] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-sm">Reporting Team Members</h3>
            <button type="button" onClick={() => onNavigate('team')} className="text-xs font-semibold text-blue-600 hover:underline">
              View All
            </button>
          </div>
          {team.length === 0 ? (
            <p className="text-xs text-[var(--text-secondary)]">No direct reports assigned yet.</p>
          ) : (
            <div className="divide-y">
              {team.map((emp) => (
                <div key={emp.id} className="py-2.5 flex items-center justify-between text-sm">
                  <div>
                    <p className="font-medium">{emp.fullName}</p>
                    <p className="text-xs font-mono text-[var(--text-secondary)]">{emp.employeeCode}</p>
                  </div>
                  <StatusBadge status={emp.status} />
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl border bg-[var(--bg-surface)] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-sm">Quick Actions & Approvals</h3>
          </div>
          <div className="grid gap-2 sm:grid-cols-2 text-xs">
            <button type="button" onClick={() => onNavigate('leave-approvals')} className="rounded-xl border p-3 text-left hover:bg-[var(--bg-elevated)]">
              <CalendarCheck className="h-4 w-4 text-blue-600 mb-1" />
              <p className="font-semibold">Leave Approvals ({pendingLeaves.length})</p>
            </button>
            <button type="button" onClick={() => onNavigate('team-attendance')} className="rounded-xl border p-3 text-left hover:bg-[var(--bg-elevated)]">
              <Clock className="h-4 w-4 text-amber-600 mb-1" />
              <p className="font-semibold">Attendance Corrections ({pendingCorrs.length})</p>
            </button>
            <button type="button" onClick={() => onNavigate('performance')} className="rounded-xl border p-3 text-left hover:bg-[var(--bg-elevated)]">
              <Award className="h-4 w-4 text-indigo-600 mb-1" />
              <p className="font-semibold">Goals & Reviews ({pendingReviews.length})</p>
            </button>
            <button type="button" onClick={() => onNavigate('calendar')} className="rounded-xl border p-3 text-left hover:bg-[var(--bg-elevated)]">
              <Users className="h-4 w-4 text-emerald-600 mb-1" />
              <p className="font-semibold">Team Calendar</p>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
