'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Award, Edit2, Play, Plus, Target, Trash2, X } from 'lucide-react';
import { apiRequest, ApiError } from '@/lib/api';
import { notifyError, notifySuccess } from '@/lib/notify';
import {
  ConfirmModal,
  EmptyState,
  ErrorBanner,
  PageHeader,
  StatusBadge,
  TableSkeleton,
} from '@/components/ui/DesignSystem';

interface CycleItem {
  id: string;
  name: string;
  description?: string | null;
  startDate: string;
  endDate: string;
  goalDeadline?: string | null;
  selfAssessmentDeadline?: string | null;
  managerReviewDeadline?: string | null;
  hrReviewRequired: boolean;
  ratingScaleMax: number;
  status: string;
  _count?: { goals: number; reviews: number };
}

interface GoalItem {
  id: string;
  cycleId: string;
  employeeId: string;
  title: string;
  description: string;
  measurementType: string;
  targetValue: number;
  currentProgress: number;
  unit?: string | null;
  targetDate: string;
  priority: string;
  weightagePct: number;
  progressPct: number;
  status: string;
  cycle: { id: string; name: string };
  employee: { id: string; fullName: string; employeeCode: string };
}

interface ReviewItem {
  id: string;
  cycleId: string;
  employeeId: string;
  status: string;
  reviewPeriod?: string | null;
  selfAssessment?: string | null;
  goalCompletionSummary?: string | null;
  challenges?: string | null;
  selfRating?: number | null;
  managerFeedback?: string | null;
  strengths?: string | null;
  areasForImprovement?: string | null;
  developmentPlan?: string | null;
  managerRating?: number | null;
  hrNotes?: string | null;
  finalRating?: number | null;
  cycle: { id: string; name: string };
  employee: { id: string; fullName: string; employeeCode: string };
}

export function PerformancePanel({ mode }: { mode: 'HR' | 'MANAGER' | 'EMPLOYEE' }) {
  const qc = useQueryClient();
  const [cycleForm, setCycleForm] = useState({
    name: '',
    description: '',
    startDate: '',
    endDate: '',
    goalDeadline: '',
    selfAssessmentDeadline: '',
    managerReviewDeadline: '',
    hrReviewRequired: true,
    ratingScaleMax: 5,
    status: 'ACTIVE',
  });
  const [editingCycle, setEditingCycle] = useState<CycleItem | null>(null);
  const [deletingCycle, setDeletingCycle] = useState<CycleItem | null>(null);

  const [goalForm, setGoalForm] = useState({
    cycleId: '',
    employeeId: '',
    title: '',
    description: '',
    measurementType: 'COUNT',
    targetValue: 5,
    unit: 'items',
    targetDate: '',
    priority: 'MEDIUM',
    weightagePct: 25,
  });
  const [deletingGoal, setDeletingGoal] = useState<GoalItem | null>(null);

  const [activeReview, setActiveReview] = useState<ReviewItem | null>(null);
  const [reviewForm, setReviewForm] = useState({
    selfAssessment: '',
    goalCompletionSummary: '',
    challenges: '',
    selfRating: 4,
    managerFeedback: '',
    strengths: '',
    areasForImprovement: '',
    developmentPlan: '',
    managerRating: 4,
    hrNotes: '',
    finalRating: 4,
  });

  const cyclesQuery = useQuery({
    queryKey: ['perf-cycles'],
    queryFn: () => apiRequest<{ cycles: CycleItem[] }>('/performance/cycles'),
  });
  const goalsQuery = useQuery({
    queryKey: ['perf-goals'],
    queryFn: () => apiRequest<{ goals: GoalItem[] }>('/performance/goals'),
  });
  const reviewsQuery = useQuery({
    queryKey: ['perf-reviews'],
    queryFn: () => apiRequest<{ reviews: ReviewItem[] }>('/performance/reviews'),
  });
  const empsQuery = useQuery({
    queryKey: ['employees-select'],
    enabled: mode !== 'EMPLOYEE',
    queryFn: () => apiRequest<{ employees: Array<{ id: string; fullName: string; employeeCode: string }> }>('/employees?pageSize=100'),
  });

  const cycles = cyclesQuery.data?.cycles ?? [];
  const goals = goalsQuery.data?.goals ?? [];
  const reviews = reviewsQuery.data?.reviews ?? [];
  const employees = empsQuery.data?.employees ?? [];

  const createCycle = useMutation({
    mutationFn: () =>
      apiRequest('/performance/cycles', {
        method: 'POST',
        body: JSON.stringify({
          ...cycleForm,
          goalDeadline: cycleForm.goalDeadline || null,
          selfAssessmentDeadline: cycleForm.selfAssessmentDeadline || null,
          managerReviewDeadline: cycleForm.managerReviewDeadline || null,
        }),
      }),
    onSuccess: () => {
      notifySuccess('Performance cycle created');
      setCycleForm({
        name: '',
        description: '',
        startDate: '',
        endDate: '',
        goalDeadline: '',
        selfAssessmentDeadline: '',
        managerReviewDeadline: '',
        hrReviewRequired: true,
        ratingScaleMax: 5,
        status: 'ACTIVE',
      });
      void qc.invalidateQueries({ queryKey: ['perf-cycles'] });
    },
    onError: (err) => notifyError(err instanceof ApiError ? err.message : 'Unable to create cycle'),
  });

  const updateCycle = useMutation({
    mutationFn: () =>
      apiRequest(`/performance/cycles/${editingCycle!.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: editingCycle!.name,
          description: editingCycle!.description,
          startDate: editingCycle!.startDate.slice(0, 10),
          endDate: editingCycle!.endDate.slice(0, 10),
          status: editingCycle!.status,
          hrReviewRequired: editingCycle!.hrReviewRequired,
          ratingScaleMax: editingCycle!.ratingScaleMax,
        }),
      }),
    onSuccess: () => {
      notifySuccess('Performance cycle updated');
      setEditingCycle(null);
      void qc.invalidateQueries({ queryKey: ['perf-cycles'] });
    },
    onError: (err) => notifyError(err instanceof ApiError ? err.message : 'Unable to update cycle'),
  });

  const deleteCycle = useMutation({
    mutationFn: (id: string) => apiRequest(`/performance/cycles/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      notifySuccess('Performance cycle deleted');
      setDeletingCycle(null);
      void qc.invalidateQueries({ queryKey: ['perf-cycles'] });
    },
    onError: (err) => notifyError(err instanceof ApiError ? err.message : 'Unable to delete cycle'),
  });

  const initiateReviews = useMutation({
    mutationFn: (cycleId: string) =>
      apiRequest<{ initiatedCount: number; existingCount?: number }>(`/performance/cycles/${cycleId}/initiate-reviews`, {
        method: 'POST',
        body: JSON.stringify({}),
      }),
    onSuccess: (res) => {
      notifySuccess(
        res.initiatedCount > 0
          ? `Initiated ${res.initiatedCount} new review(s)`
          : 'All eligible active employees already have reviews initiated.'
      );
      void qc.invalidateQueries({ queryKey: ['perf-cycles'] });
      void qc.invalidateQueries({ queryKey: ['perf-reviews'] });
    },
    onError: (err) => notifyError(err instanceof ApiError ? err.message : 'Unable to initiate reviews'),
  });

  const createGoal = useMutation({
    mutationFn: () =>
      apiRequest('/performance/goals', {
        method: 'POST',
        body: JSON.stringify({
          ...goalForm,
          cycleId: goalForm.cycleId || cycles[0]?.id,
          employeeId: goalForm.employeeId || employees[0]?.id,
        }),
      }),
    onSuccess: () => {
      notifySuccess('Performance goal assigned');
      setGoalForm((f) => ({ ...f, title: '', description: '' }));
      void qc.invalidateQueries({ queryKey: ['perf-goals'] });
    },
    onError: (err) => notifyError(err instanceof ApiError ? err.message : 'Unable to create goal'),
  });

  const deleteGoal = useMutation({
    mutationFn: (id: string) => apiRequest(`/performance/goals/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      notifySuccess('Performance goal deleted');
      setDeletingGoal(null);
      void qc.invalidateQueries({ queryKey: ['perf-goals'] });
    },
    onError: (err) => notifyError(err instanceof ApiError ? err.message : 'Unable to delete goal'),
  });

  const [goalDrafts, setGoalDrafts] = useState<Record<string, number>>({});

  const updateProgress = useMutation({
    mutationFn: ({ id, progressPct, currentProgress }: { id: string; progressPct?: number; currentProgress?: number }) =>
      apiRequest<{ goal: GoalItem }>(`/performance/goals/${id}/progress`, {
        method: 'PATCH',
        body: JSON.stringify({ progressPct, currentProgress }),
      }),
    onSuccess: (res) => {
      qc.setQueryData<{ goals: GoalItem[] }>(['perf-goals'], (old) => {
        if (!old) return old;
        return {
          goals: old.goals.map((g) => (g.id === res.goal.id ? { ...g, ...res.goal } : g)),
        };
      });
      notifySuccess('Goal progress updated');
      void qc.invalidateQueries({ queryKey: ['perf-goals'] });
    },
    onError: (err) => notifyError(err instanceof ApiError ? err.message : 'Unable to update goal progress'),
  });

  const submitReviewAction = useMutation({
    mutationFn: ({ id, action }: { id: string; action: string }) =>
      apiRequest(`/performance/reviews/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ action, ...reviewForm }),
      }),
    onSuccess: () => {
      notifySuccess('Performance review updated');
      setActiveReview(null);
      void qc.invalidateQueries({ queryKey: ['perf-reviews'] });
    },
    onError: (err) => notifyError(err instanceof ApiError ? err.message : 'Unable to update review'),
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Performance Management"
        subtitle={
          mode === 'HR'
            ? 'Configure performance cycles, initiate evaluations, and finalize HR reviews.'
            : mode === 'MANAGER'
            ? 'Set measurable team goals and submit structured manager evaluations.'
            : 'Track your assigned goals, submit self-assessments, and acknowledge published reviews.'
        }
      />

      {mode === 'HR' && (
        <div className="space-y-6">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              createCycle.mutate();
            }}
            className="rounded-2xl border bg-[var(--bg-surface)] p-6 space-y-4"
          >
            <h3 className="font-semibold flex items-center gap-2"><Award className="h-4 w-4 text-blue-600" /> Create Performance Cycle</h3>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Cycle Name *</label>
                <input required placeholder="e.g. Annual Review 2026" value={cycleForm.name} onChange={(e) => setCycleForm((f) => ({ ...f, name: e.target.value }))} className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Start Date *</label>
                <input type="date" required value={cycleForm.startDate} onChange={(e) => setCycleForm((f) => ({ ...f, startDate: e.target.value }))} className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">End Date *</label>
                <input type="date" required value={cycleForm.endDate} onChange={(e) => setCycleForm((f) => ({ ...f, endDate: e.target.value }))} className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Rating Scale (Max)</label>
                <input type="number" min={3} max={10} value={cycleForm.ratingScaleMax} onChange={(e) => setCycleForm((f) => ({ ...f, ratingScaleMax: Number(e.target.value) }))} className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Goal Submission Deadline</label>
                <input type="date" value={cycleForm.goalDeadline} onChange={(e) => setCycleForm((f) => ({ ...f, goalDeadline: e.target.value }))} className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Self-Assessment Deadline</label>
                <input type="date" value={cycleForm.selfAssessmentDeadline} onChange={(e) => setCycleForm((f) => ({ ...f, selfAssessmentDeadline: e.target.value }))} className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Manager Review Deadline</label>
                <input type="date" value={cycleForm.managerReviewDeadline} onChange={(e) => setCycleForm((f) => ({ ...f, managerReviewDeadline: e.target.value }))} className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Description</label>
                <input placeholder="Cycle scope & instructions" value={cycleForm.description} onChange={(e) => setCycleForm((f) => ({ ...f, description: e.target.value }))} className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm" />
              </div>
            </div>
            <label className="inline-flex items-center gap-2 text-xs">
              <input type="checkbox" checked={cycleForm.hrReviewRequired} onChange={(e) => setCycleForm((f) => ({ ...f, hrReviewRequired: e.target.checked }))} />
              HR Final Review Required
            </label>
            <div>
              <button type="submit" disabled={createCycle.isPending} className="rounded-xl btn-primary px-5 py-2 text-sm font-semibold">
                {createCycle.isPending ? 'Creating...' : 'Create Cycle'}
              </button>
            </div>
          </form>

          {cycles.length > 0 && (
            <div className="rounded-2xl border bg-[var(--bg-surface)] overflow-hidden">
              <table className="w-full text-sm">
                <thead className="bg-[var(--bg-elevated)] text-left text-xs uppercase text-[var(--text-secondary)]">
                  <tr>
                    <th className="px-4 py-3">Cycle</th>
                    <th className="px-4 py-3">Dates</th>
                    <th className="px-4 py-3">Goals / Reviews</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {cycles.map((c) => (
                    <tr key={c.id}>
                      <td className="px-4 py-3 font-medium">{c.name}</td>
                      <td className="px-4 py-3 text-xs">{c.startDate.slice(0, 10)} → {c.endDate.slice(0, 10)}</td>
                      <td className="px-4 py-3 text-xs">{c._count?.goals ?? 0} goals • {c._count?.reviews ?? 0} reviews</td>
                      <td className="px-4 py-3"><StatusBadge status={c.status} /></td>
                      <td className="px-4 py-3">
                        <div className="flex justify-end gap-1.5">
                          <button type="button" onClick={() => initiateReviews.mutate(c.id)} className="inline-flex items-center gap-1 rounded-lg btn-primary px-2.5 py-1 text-xs">
                            <Play className="h-3 w-3" /> Initiate Reviews
                          </button>
                          <button type="button" onClick={() => setEditingCycle(c)} className="inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-xs">
                            <Edit2 className="h-3 w-3" /> Edit
                          </button>
                          <button type="button" onClick={() => setDeletingCycle(c)} className="inline-flex items-center gap-1 rounded-lg border border-rose-300 px-2 py-1 text-xs text-rose-600">
                            <Trash2 className="h-3 w-3" /> Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {mode === 'MANAGER' && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createGoal.mutate();
          }}
          className="rounded-2xl border bg-[var(--bg-surface)] p-6 space-y-4"
        >
          <h3 className="font-semibold flex items-center gap-2"><Target className="h-4 w-4 text-blue-600" /> Assign Team Performance Goal</h3>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Performance Cycle *</label>
              <select value={goalForm.cycleId || cycles[0]?.id || ''} onChange={(e) => setGoalForm((f) => ({ ...f, cycleId: e.target.value }))} className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm">
                {cycles.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Team Employee *</label>
              <select value={goalForm.employeeId || employees[0]?.id || ''} onChange={(e) => setGoalForm((f) => ({ ...f, employeeId: e.target.value }))} className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm">
                {employees.map((e) => <option key={e.id} value={e.id}>{e.fullName} ({e.employeeCode})</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Goal Title *</label>
              <input required placeholder="e.g. Complete software features" value={goalForm.title} onChange={(e) => setGoalForm((f) => ({ ...f, title: e.target.value }))} className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Due Date *</label>
              <input type="date" required value={goalForm.targetDate} onChange={(e) => setGoalForm((f) => ({ ...f, targetDate: e.target.value }))} className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Measurement Type *</label>
              <select value={goalForm.measurementType} onChange={(e) => setGoalForm((f) => ({ ...f, measurementType: e.target.value }))} className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm">
                <option value="COUNT">Count</option>
                <option value="PERCENTAGE">Percentage</option>
                <option value="MILESTONE">Milestone</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Target Value *</label>
              <input type="number" min={1} required value={goalForm.targetValue} onChange={(e) => setGoalForm((f) => ({ ...f, targetValue: Number(e.target.value) }))} className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Weightage (%) *</label>
              <input type="number" min={0} max={100} required value={goalForm.weightagePct} onChange={(e) => setGoalForm((f) => ({ ...f, weightagePct: Number(e.target.value) }))} className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Description *</label>
              <input required placeholder="Success criteria..." value={goalForm.description} onChange={(e) => setGoalForm((f) => ({ ...f, description: e.target.value }))} className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm" />
            </div>
          </div>
          <button type="submit" disabled={createGoal.isPending} className="inline-flex items-center gap-2 rounded-xl btn-primary px-5 py-2 text-sm font-semibold">
            <Plus className="h-4 w-4" /> Assign Goal
          </button>
        </form>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border bg-[var(--bg-surface)] p-5 space-y-3">
          <h3 className="font-semibold">Assigned Goals</h3>
          {goalsQuery.isLoading ? (
            <TableSkeleton rows={3} cols={2} />
          ) : goalsQuery.isError ? (
            <ErrorBanner message="Failed to load goals." onRetry={() => void goalsQuery.refetch()} />
          ) : goals.length === 0 ? (
            <EmptyState title="No goals assigned" description="Goals assigned in active cycles will appear here." />
          ) : (
            <div className="space-y-3">
              {goals.map((g) => {
                const isCount = g.measurementType === 'COUNT';
                const draftVal = goalDrafts[g.id] ?? (isCount ? Number(g.currentProgress || 0) : g.progressPct);
                const previewPct = isCount
                  ? Math.min(100, Math.round((draftVal / Math.max(1, Number(g.targetValue))) * 100))
                  : draftVal;
                return (
                  <div key={g.id} className="rounded-xl border p-4 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-semibold text-sm">{g.title}</p>
                        <p className="text-xs text-[var(--text-secondary)]">
                          {g.employee.fullName} • {g.cycle.name} • Target: {g.targetValue} ({g.weightagePct}% weight)
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <StatusBadge status={g.status} />
                        {mode === 'MANAGER' && g.status !== 'COMPLETED' && (
                          <button type="button" onClick={() => setDeletingGoal(g)} className="text-rose-600 hover:underline text-xs">Delete</button>
                        )}
                      </div>
                    </div>
                    <p className="text-xs text-[var(--text-secondary)]">{g.description}</p>
                    <div className="flex flex-wrap items-center gap-3">
                      {isCount ? (
                        <div className="flex items-center gap-2 text-xs">
                          <label className="text-[var(--text-secondary)]">Completed:</label>
                          <input
                            type="number"
                            min={0}
                            max={Number(g.targetValue)}
                            value={draftVal}
                            onChange={(e) => setGoalDrafts((d) => ({ ...d, [g.id]: Number(e.target.value) }))}
                            className="w-20 rounded-lg border bg-[var(--bg-canvas)] px-2 py-1 text-xs"
                          />
                          <span className="text-[var(--text-secondary)]">/ {g.targetValue} ({previewPct}%)</span>
                          <button
                            type="button"
                            disabled={updateProgress.isPending}
                            onClick={() => updateProgress.mutate({ id: g.id, currentProgress: draftVal })}
                            className="rounded-lg btn-primary px-2.5 py-1 text-xs font-semibold"
                          >
                            Update
                          </button>
                        </div>
                      ) : (
                        <>
                          <input
                            type="range"
                            min={0}
                            max={100}
                            value={draftVal}
                            onChange={(e) => setGoalDrafts((d) => ({ ...d, [g.id]: Number(e.target.value) }))}
                            className="flex-1"
                          />
                          <span className="text-xs font-semibold w-10 text-right">{previewPct}%</span>
                          <button
                            type="button"
                            disabled={updateProgress.isPending}
                            onClick={() => updateProgress.mutate({ id: g.id, progressPct: draftVal })}
                            className="rounded-lg btn-primary px-2.5 py-1 text-xs font-semibold"
                          >
                            Update
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="rounded-2xl border bg-[var(--bg-surface)] p-5 space-y-3">
          <h3 className="font-semibold">Performance Reviews</h3>
          {reviewsQuery.isLoading ? (
            <TableSkeleton rows={3} cols={2} />
          ) : reviews.length === 0 ? (
            <EmptyState title="No reviews initiated" description="HR initiates reviews for an active performance cycle." />
          ) : (
            <div className="space-y-3">
              {reviews.map((r) => (
                <div key={r.id} className="rounded-xl border p-4 flex items-center justify-between gap-3">
                  <div>
                    <p className="font-semibold text-sm">{r.employee.fullName} ({r.employee.employeeCode})</p>
                    <p className="text-xs text-[var(--text-secondary)]">{r.cycle.name} • Final Rating: {r.finalRating ?? 'Pending'}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge status={r.status} />
                    <button
                      type="button"
                      onClick={() => {
                        setActiveReview(r);
                        setReviewForm({
                          selfAssessment: r.selfAssessment || '',
                          goalCompletionSummary: r.goalCompletionSummary || '',
                          challenges: r.challenges || '',
                          selfRating: r.selfRating || 4,
                          managerFeedback: r.managerFeedback || '',
                          strengths: r.strengths || '',
                          areasForImprovement: r.areasForImprovement || '',
                          developmentPlan: r.developmentPlan || '',
                          managerRating: r.managerRating || 4,
                          hrNotes: r.hrNotes || '',
                          finalRating: r.finalRating || r.managerRating || 4,
                        });
                      }}
                      className="rounded-lg border px-2.5 py-1 text-xs font-semibold hover:bg-[var(--bg-muted)]"
                    >
                      Open
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {activeReview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="max-w-2xl w-full max-h-[90vh] overflow-y-auto rounded-2xl border bg-[var(--bg-surface)] p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="font-bold">Performance Review — {activeReview.employee.fullName} ({activeReview.cycle.name})</h3>
              <button type="button" onClick={() => setActiveReview(null)}><X className="h-5 w-5" /></button>
            </div>
            <div className="space-y-3 text-sm">
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Self-Assessment & Achievements</label>
                <textarea rows={3} disabled={mode !== 'EMPLOYEE'} value={reviewForm.selfAssessment} onChange={(e) => setReviewForm((f) => ({ ...f, selfAssessment: e.target.value }))} className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm" />
              </div>
              {mode === 'EMPLOYEE' && (
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Self Rating (1-5)</label>
                  <input type="number" min={1} max={5} value={reviewForm.selfRating} onChange={(e) => setReviewForm((f) => ({ ...f, selfRating: Number(e.target.value) }))} className="w-24 rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm" />
                </div>
              )}
              {mode !== 'EMPLOYEE' && (
                <>
                  <div>
                    <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Manager Feedback</label>
                    <textarea rows={2} disabled={mode !== 'MANAGER'} value={reviewForm.managerFeedback} onChange={(e) => setReviewForm((f) => ({ ...f, managerFeedback: e.target.value }))} className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm" />
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Strengths</label>
                      <input disabled={mode !== 'MANAGER'} value={reviewForm.strengths} onChange={(e) => setReviewForm((f) => ({ ...f, strengths: e.target.value }))} className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm" />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Development Plan</label>
                      <input disabled={mode !== 'MANAGER'} value={reviewForm.developmentPlan} onChange={(e) => setReviewForm((f) => ({ ...f, developmentPlan: e.target.value }))} className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm" />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Manager Rating</label>
                    <input type="number" min={1} max={5} disabled={mode !== 'MANAGER'} value={reviewForm.managerRating} onChange={(e) => setReviewForm((f) => ({ ...f, managerRating: Number(e.target.value) }))} className="w-24 rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm" />
                  </div>
                </>
              )}
              {mode === 'HR' && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">HR Notes</label>
                    <input value={reviewForm.hrNotes} onChange={(e) => setReviewForm((f) => ({ ...f, hrNotes: e.target.value }))} className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm" />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Final Rating</label>
                    <input type="number" min={1} max={5} value={reviewForm.finalRating} onChange={(e) => setReviewForm((f) => ({ ...f, finalRating: Number(e.target.value) }))} className="w-24 rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm" />
                  </div>
                </div>
              )}
            </div>
            <div className="flex justify-end gap-2">
              {mode === 'EMPLOYEE' && activeReview.status === 'SELF_ASSESSMENT' && (
                <>
                  <button type="button" onClick={() => submitReviewAction.mutate({ id: activeReview.id, action: 'SAVE_DRAFT' })} className="rounded-xl border px-4 py-2 text-sm">Save Draft</button>
                  <button type="button" onClick={() => submitReviewAction.mutate({ id: activeReview.id, action: 'SUBMIT_SELF' })} className="rounded-xl btn-primary px-4 py-2 text-sm font-semibold">Submit Self-Assessment</button>
                </>
              )}
              {mode === 'EMPLOYEE' && activeReview.status === 'PUBLISHED' && (
                <button type="button" onClick={() => submitReviewAction.mutate({ id: activeReview.id, action: 'ACKNOWLEDGE' })} className="rounded-xl btn-primary px-4 py-2 text-sm font-semibold">Acknowledge Review</button>
              )}
              {mode === 'MANAGER' && activeReview.status === 'MANAGER_REVIEW' && (
                <button type="button" onClick={() => submitReviewAction.mutate({ id: activeReview.id, action: 'SUBMIT_MANAGER' })} className="rounded-xl btn-primary px-4 py-2 text-sm font-semibold">Submit Manager Review</button>
              )}
              {mode === 'HR' && activeReview.status === 'HR_REVIEW' && (
                <button type="button" onClick={() => submitReviewAction.mutate({ id: activeReview.id, action: 'PUBLISH' })} className="rounded-xl btn-primary px-4 py-2 text-sm font-semibold">Finalize & Publish</button>
              )}
            </div>
          </div>
        </div>
      )}

      {editingCycle && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form onSubmit={(e) => { e.preventDefault(); updateCycle.mutate(); }} className="max-w-md w-full rounded-2xl border bg-[var(--bg-surface)] p-6 space-y-4 shadow-2xl">
            <h3 className="font-bold">Edit Performance Cycle</h3>
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Cycle Name *</label>
              <input required value={editingCycle.name} onChange={(e) => setEditingCycle((c) => c ? { ...c, name: e.target.value } : null)} className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Status</label>
              <select value={editingCycle.status} onChange={(e) => setEditingCycle((c) => c ? { ...c, status: e.target.value } : null)} className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm">
                <option value="DRAFT">Draft</option>
                <option value="ACTIVE">Active</option>
                <option value="IN_REVIEW">In Review</option>
                <option value="COMPLETED">Completed</option>
              </select>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setEditingCycle(null)} className="rounded-xl border px-4 py-2 text-sm">Cancel</button>
              <button type="submit" className="rounded-xl btn-primary px-4 py-2 text-sm font-semibold">Save</button>
            </div>
          </form>
        </div>
      )}

      {deletingCycle && (
        <ConfirmModal open={Boolean(deletingCycle)} title={`Delete "${deletingCycle.name}"?`} description="Unused performance cycles can be deleted." confirmLabel="Delete Cycle" destructive onConfirm={() => deleteCycle.mutate(deletingCycle.id)} onCancel={() => setDeletingCycle(null)} />
      )}
      {deletingGoal && (
        <ConfirmModal open={Boolean(deletingGoal)} title={`Delete "${deletingGoal.title}"?`} description="Draft or uncompleted goals can be deleted." confirmLabel="Delete Goal" destructive onConfirm={() => deleteGoal.mutate(deletingGoal.id)} onCancel={() => setDeletingGoal(null)} />
      )}
    </div>
  );
}
