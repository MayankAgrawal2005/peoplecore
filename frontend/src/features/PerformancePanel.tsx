'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Award, Plus, Target } from 'lucide-react';
import { apiRequest, ApiError } from '@/lib/api';
import { notifyError, notifySuccess } from '@/lib/notify';
import { EmptyState, PageHeader, StatusBadge, TableSkeleton } from '@/components/ui/DesignSystem';

interface Cycle {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
}

interface Goal {
  id: string;
  title: string;
  description: string;
  targetDate: string;
  progressPct: number;
  employee: { fullName: string; employeeCode: string };
}

interface Review {
  id: string;
  status: string;
  selfAssessment: string | null;
  selfRating: number | null;
  managerFeedback: string | null;
  managerRating: number | null;
  finalRating: number | null;
  cycle: { name: string };
  employee: { fullName: string; employeeCode: string };
}

export function PerformancePanel({
  mode,
}: {
  mode: 'HR' | 'MANAGER' | 'EMPLOYEE';
}) {
  const qc = useQueryClient();
  const [cycleForm, setCycleForm] = useState({ name: '', startDate: '', endDate: '' });
  const [goalForm, setGoalForm] = useState({ cycleId: '', employeeId: '', title: '', description: '', targetDate: '' });
  const [selfNote, setSelfNote] = useState('');
  const [mgrNote, setMgrNote] = useState('');

  const cyclesQuery = useQuery({
    queryKey: ['perf-cycles'],
    queryFn: () => apiRequest<{ cycles: Cycle[] }>('/performance/cycles'),
  });
  const goalsQuery = useQuery({
    queryKey: ['perf-goals'],
    queryFn: () => apiRequest<{ goals: Goal[] }>('/performance/goals'),
  });
  const reviewsQuery = useQuery({
    queryKey: ['perf-reviews'],
    queryFn: () => apiRequest<{ reviews: Review[] }>('/performance/reviews'),
  });
  const empQuery = useQuery({
    queryKey: ['employees-select'],
    enabled: mode !== 'EMPLOYEE',
    queryFn: () => apiRequest<{ employees: Array<{ id: string; fullName: string; employeeCode: string }> }>('/employees?pageSize=50'),
  });

  const createCycle = useMutation({
    mutationFn: () => apiRequest('/performance/cycles', { method: 'POST', body: JSON.stringify(cycleForm) }),
    onSuccess: () => {
      notifySuccess('Performance cycle created');
      setCycleForm({ name: '', startDate: '', endDate: '' });
      void qc.invalidateQueries({ queryKey: ['perf-cycles'] });
    },
    onError: (err) => notifyError(err instanceof ApiError ? err.message : 'Unable to create cycle'),
  });

  const createGoal = useMutation({
    mutationFn: () =>
      apiRequest('/performance/goals', {
        method: 'POST',
        body: JSON.stringify({
          ...goalForm,
          cycleId: goalForm.cycleId || cyclesQuery.data?.cycles[0]?.id,
          employeeId: goalForm.employeeId || empQuery.data?.employees[0]?.id,
        }),
      }),
    onSuccess: () => {
      notifySuccess('Performance goal assigned');
      setGoalForm({ cycleId: '', employeeId: '', title: '', description: '', targetDate: '' });
      void qc.invalidateQueries({ queryKey: ['perf-goals'] });
    },
    onError: (err) => notifyError(err instanceof ApiError ? err.message : 'Unable to assign goal'),
  });

  const updateProgress = useMutation({
    mutationFn: ({ id, progressPct }: { id: string; progressPct: number }) =>
      apiRequest(`/performance/goals/${id}/progress`, { method: 'PATCH', body: JSON.stringify({ progressPct }) }),
    onSuccess: () => {
      notifySuccess('Goal progress updated');
      void qc.invalidateQueries({ queryKey: ['perf-goals'] });
    },
  });

  const reviewAction = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: Record<string, unknown> }) =>
      apiRequest(`/performance/reviews/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
    onSuccess: () => {
      notifySuccess('Review updated');
      void qc.invalidateQueries({ queryKey: ['perf-reviews'] });
    },
    onError: (err) => notifyError(err instanceof ApiError ? err.message : 'Review update failed'),
  });

  const cycles = cyclesQuery.data?.cycles ?? [];
  const goals = goalsQuery.data?.goals ?? [];
  const reviews = reviewsQuery.data?.reviews ?? [];
  const employees = empQuery.data?.employees ?? [];

  return (
    <div className="space-y-8">
      <PageHeader
        title="Performance & Goals"
        subtitle="Manage review cycles, measurable employee goals, self-assessments, and manager evaluations."
      />

      {mode === 'HR' && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createCycle.mutate();
          }}
          className="rounded-2xl border bg-[var(--bg-surface)] p-5 grid gap-3 sm:grid-cols-4"
        >
          <input
            required
            placeholder="Cycle Name (e.g. Q1 2027)"
            value={cycleForm.name}
            onChange={(e) => setCycleForm((f) => ({ ...f, name: e.target.value }))}
            className="rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
          />
          <input
            type="date"
            required
            value={cycleForm.startDate}
            onChange={(e) => setCycleForm((f) => ({ ...f, startDate: e.target.value }))}
            className="rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
          />
          <input
            type="date"
            required
            value={cycleForm.endDate}
            onChange={(e) => setCycleForm((f) => ({ ...f, endDate: e.target.value }))}
            className="rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
          />
          <button type="submit" disabled={createCycle.isPending} className="rounded-xl btn-primary px-4 py-2 text-sm font-semibold">
            <Plus className="inline h-4 w-4 mr-1" />
            New Cycle
          </button>
        </form>
      )}

      {mode === 'MANAGER' && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createGoal.mutate();
          }}
          className="rounded-2xl border bg-[var(--bg-surface)] p-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3"
        >
          <select
            value={goalForm.cycleId || cycles[0]?.id || ''}
            onChange={(e) => setGoalForm((f) => ({ ...f, cycleId: e.target.value }))}
            className="rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
          >
            {cycles.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
          <select
            value={goalForm.employeeId || employees[0]?.id || ''}
            onChange={(e) => setGoalForm((f) => ({ ...f, employeeId: e.target.value }))}
            className="rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
          >
            {employees.map((e) => (
              <option key={e.id} value={e.id}>{e.fullName} ({e.employeeCode})</option>
            ))}
          </select>
          <input
            type="date"
            required
            value={goalForm.targetDate}
            onChange={(e) => setGoalForm((f) => ({ ...f, targetDate: e.target.value }))}
            className="rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
          />
          <input
            required
            placeholder="Goal Title"
            value={goalForm.title}
            onChange={(e) => setGoalForm((f) => ({ ...f, title: e.target.value }))}
            className="rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
          />
          <input
            required
            placeholder="Goal Description"
            value={goalForm.description}
            onChange={(e) => setGoalForm((f) => ({ ...f, description: e.target.value }))}
            className="rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
          />
          <button type="submit" disabled={createGoal.isPending} className="rounded-xl btn-primary px-4 py-2 text-sm font-semibold">
            Assign Goal
          </button>
        </form>
      )}

      {/* Goals */}
      {goalsQuery.isLoading ? (
        <TableSkeleton rows={3} cols={4} />
      ) : goals.length === 0 ? (
        <EmptyState title="No performance goals yet" description="Goals assigned for active review cycles will appear here." />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {goals.map((g) => (
            <div key={g.id} className="rounded-2xl border bg-[var(--bg-surface)] p-5 space-y-3 card-interactive">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2 text-xs text-blue-600 font-semibold">
                    <Target className="h-3.5 w-3.5" />
                    <span>{g.employee.fullName}</span>
                  </div>
                  <h4 className="font-semibold mt-1">{g.title}</h4>
                  <p className="text-xs text-[var(--text-secondary)] mt-0.5">{g.description}</p>
                </div>
                <span className="text-xs font-bold text-blue-600">{g.progressPct}%</span>
              </div>
              <div className="h-2 rounded-full bg-[var(--bg-muted)] overflow-hidden">
                <div className="h-full bg-blue-600 transition-all duration-300" style={{ width: `${g.progressPct}%` }} />
              </div>
              <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
                <span>Target: {g.targetDate.slice(0, 10)}</span>
                {mode === 'EMPLOYEE' && g.progressPct < 100 && (
                  <button
                    type="button"
                    onClick={() => updateProgress.mutate({ id: g.id, progressPct: Math.min(100, g.progressPct + 25) })}
                    className="font-semibold text-blue-600 hover:underline"
                  >
                    +25% Progress
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Reviews */}
      <div className="rounded-2xl border bg-[var(--bg-surface)] overflow-hidden">
        <div className="border-b px-6 py-4 flex items-center gap-2 font-semibold">
          <Award className="h-4 w-4 text-indigo-600" />
          <h3>Performance Reviews</h3>
        </div>
        {reviews.length === 0 ? (
          <div className="p-6 text-sm text-[var(--text-secondary)]">No reviews initiated for this cycle yet.</div>
        ) : (
          <div className="divide-y">
            {reviews.map((r) => (
              <div key={r.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-sm">
                <div>
                  <p className="font-semibold">{r.employee.fullName} — {r.cycle.name}</p>
                  <div className="mt-1"><StatusBadge status={r.status} /></div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {mode === 'EMPLOYEE' && r.status === 'SELF_ASSESSMENT' && (
                    <>
                      <input
                        placeholder="Self-assessment summary..."
                        value={selfNote}
                        onChange={(e) => setSelfNote(e.target.value)}
                        className="rounded-xl border bg-[var(--bg-canvas)] px-3 py-1.5 text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => reviewAction.mutate({ id: r.id, payload: { action: 'SUBMIT_SELF', selfAssessment: selfNote, selfRating: 4 } })}
                        className="rounded-xl btn-primary px-3 py-1.5 text-xs font-semibold"
                      >
                        Submit Self-Assessment
                      </button>
                    </>
                  )}
                  {mode === 'MANAGER' && r.status === 'MANAGER_REVIEW' && (
                    <>
                      <input
                        placeholder="Manager feedback..."
                        value={mgrNote}
                        onChange={(e) => setMgrNote(e.target.value)}
                        className="rounded-xl border bg-[var(--bg-canvas)] px-3 py-1.5 text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => reviewAction.mutate({ id: r.id, payload: { action: 'SUBMIT_MANAGER', managerFeedback: mgrNote, managerRating: 4 } })}
                        className="rounded-xl btn-primary px-3 py-1.5 text-xs font-semibold"
                      >
                        Submit Review
                      </button>
                    </>
                  )}
                  {mode === 'HR' && r.status === 'HR_REVIEW' && (
                    <button
                      type="button"
                      onClick={() => reviewAction.mutate({ id: r.id, payload: { action: 'PUBLISH', finalRating: r.managerRating || 4 } })}
                      className="rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white"
                    >
                      Publish Review
                    </button>
                  )}
                  {mode === 'EMPLOYEE' && r.status === 'PUBLISHED' && (
                    <button
                      type="button"
                      onClick={() => reviewAction.mutate({ id: r.id, payload: { action: 'ACKNOWLEDGE' } })}
                      className="rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white"
                    >
                      Acknowledge
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
