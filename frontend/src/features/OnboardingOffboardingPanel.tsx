'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckSquare, ClipboardList, UserMinus } from 'lucide-react';
import { apiRequest, ApiError } from '@/lib/api';
import { notifyError, notifySuccess } from '@/lib/notify';
import { EmptyState, PageHeader, StatusBadge, TableSkeleton } from '@/components/ui/DesignSystem';

interface OnboardingTask {
  id: string;
  title: string;
  status: string;
  isMandatory: boolean;
  employee?: { id: string; fullName: string; employeeCode: string };
}

interface OffboardingReq {
  id: string;
  lastWorkingDate: string;
  reason: string;
  status: string;
  employee: { id: string; fullName: string; employeeCode: string };
  tasks: Array<{ id: string; departmentName: string; title: string; isCompleted: boolean }>;
}

export function OnboardingPanel({ isHr = false }: { isHr?: boolean }) {
  const qc = useQueryClient();
  const [newTask, setNewTask] = useState({ employeeId: '', title: '' });

  const tasksQuery = useQuery({
    queryKey: ['onboarding-tasks'],
    queryFn: () => apiRequest<{ tasks: OnboardingTask[] }>('/onboarding/tasks'),
  });
  const empQuery = useQuery({
    queryKey: ['employees-select'],
    enabled: isHr,
    queryFn: () => apiRequest<{ employees: Array<{ id: string; fullName: string; employeeCode: string }> }>('/employees?pageSize=50'),
  });

  const assignTask = useMutation({
    mutationFn: () =>
      apiRequest('/onboarding/assign', {
        method: 'POST',
        body: JSON.stringify({
          employeeId: newTask.employeeId || empQuery.data?.employees[0]?.id,
          tasks: [{ title: newTask.title, isMandatory: true }],
        }),
      }),
    onSuccess: () => {
      notifySuccess('Onboarding task assigned');
      setNewTask((t) => ({ ...t, title: '' }));
      void qc.invalidateQueries({ queryKey: ['onboarding-tasks'] });
    },
    onError: (err) => notifyError(err instanceof ApiError ? err.message : 'Unable to assign task'),
  });

  const updateTask = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      apiRequest(`/onboarding/tasks/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) }),
    onSuccess: () => {
      notifySuccess('Onboarding task updated');
      void qc.invalidateQueries({ queryKey: ['onboarding-tasks'] });
    },
    onError: (err) => notifyError(err instanceof ApiError ? err.message : 'Unable to update task'),
  });

  const tasks = tasksQuery.data?.tasks ?? [];
  const employees = empQuery.data?.employees ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Employee Onboarding"
        subtitle="Track mandatory joining tasks, document verification, and onboarding completion."
      />

      {isHr && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            assignTask.mutate();
          }}
          className="rounded-2xl border bg-[var(--bg-surface)] p-5 grid gap-3 sm:grid-cols-3"
        >
          <select
            value={newTask.employeeId || employees[0]?.id || ''}
            onChange={(e) => setNewTask((t) => ({ ...t, employeeId: e.target.value }))}
            className="rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
          >
            {employees.map((e) => (
              <option key={e.id} value={e.id}>{e.fullName} ({e.employeeCode})</option>
            ))}
          </select>
          <input
            required
            placeholder="Task Title (e.g. Submit Tax Form)"
            value={newTask.title}
            onChange={(e) => setNewTask((t) => ({ ...t, title: e.target.value }))}
            className="rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
          />
          <button type="submit" disabled={assignTask.isPending} className="rounded-xl btn-primary px-4 py-2 text-sm font-semibold">
            Assign Onboarding Task
          </button>
        </form>
      )}

      {tasksQuery.isLoading ? (
        <TableSkeleton rows={4} cols={4} />
      ) : tasks.length === 0 ? (
        <EmptyState title="No onboarding tasks" description="Assigned onboarding checklist items will appear here." />
      ) : (
        <div className="rounded-2xl border bg-[var(--bg-surface)] divide-y">
          {tasks.map((t) => (
            <div key={t.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm">
              <div className="flex items-center gap-3">
                <ClipboardList className="h-4 w-4 text-blue-600" />
                <div>
                  <p className="font-medium">{t.title}</p>
                  {t.employee && <p className="text-xs text-[var(--text-secondary)]">{t.employee.fullName}</p>}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <StatusBadge status={t.status} />
                {!isHr && t.status === 'PENDING' && (
                  <button
                    type="button"
                    onClick={() => updateTask.mutate({ id: t.id, status: 'SUBMITTED' })}
                    className="rounded-lg btn-primary px-3 py-1 text-xs font-semibold"
                  >
                    Mark Submitted
                  </button>
                )}
                {isHr && t.status === 'SUBMITTED' && (
                  <button
                    type="button"
                    onClick={() => updateTask.mutate({ id: t.id, status: 'APPROVED' })}
                    className="rounded-lg bg-emerald-600 px-3 py-1 text-xs font-semibold text-white"
                  >
                    Verify & Approve
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function OffboardingPanel({ isHr = false }: { isHr?: boolean }) {
  const qc = useQueryClient();
  const [resignForm, setResignForm] = useState({ lastWorkingDate: '', reason: '' });

  const offQuery = useQuery({
    queryKey: ['offboarding-requests'],
    queryFn: () => apiRequest<{ requests: OffboardingReq[] }>('/offboarding'),
  });

  const submitResign = useMutation({
    mutationFn: () => apiRequest('/offboarding/resign', { method: 'POST', body: JSON.stringify(resignForm) }),
    onSuccess: () => {
      notifySuccess('Resignation submitted for HR review');
      setResignForm({ lastWorkingDate: '', reason: '' });
      void qc.invalidateQueries({ queryKey: ['offboarding-requests'] });
    },
    onError: (err) => notifyError(err instanceof ApiError ? err.message : 'Unable to submit resignation'),
  });

  const toggleTask = useMutation({
    mutationFn: ({ taskId, isCompleted }: { taskId: string; isCompleted: boolean }) =>
      apiRequest(`/offboarding/tasks/${taskId}`, { method: 'PATCH', body: JSON.stringify({ isCompleted }) }),
    onSuccess: () => {
      notifySuccess('Clearance checklist updated');
      void qc.invalidateQueries({ queryKey: ['offboarding-requests'] });
    },
  });

  const completeOff = useMutation({
    mutationFn: (id: string) => apiRequest(`/offboarding/${id}/complete`, { method: 'POST', body: JSON.stringify({}) }),
    onSuccess: () => {
      notifySuccess('Offboarding completed and access revoked');
      void qc.invalidateQueries({ queryKey: ['offboarding-requests'] });
    },
    onError: (err) => notifyError(err instanceof ApiError ? err.message : 'Complete mandatory clearances first'),
  });

  const requests = offQuery.data?.requests ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Resignation & Offboarding"
        subtitle="Manage resignation notices, department clearances, and account deactivation."
      />

      {!isHr && requests.length === 0 && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submitResign.mutate();
          }}
          className="rounded-2xl border bg-[var(--bg-surface)] p-6 space-y-4 max-w-xl"
        >
          <div className="flex items-center gap-2 font-semibold">
            <UserMinus className="h-4 w-4 text-rose-600" />
            <h3>Submit Resignation Request</h3>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Proposed Last Working Date</label>
            <input
              type="date"
              required
              value={resignForm.lastWorkingDate}
              onChange={(e) => setResignForm((f) => ({ ...f, lastWorkingDate: e.target.value }))}
              className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Reason</label>
            <textarea
              required
              minLength={5}
              rows={3}
              value={resignForm.reason}
              onChange={(e) => setResignForm((f) => ({ ...f, reason: e.target.value }))}
              className="w-full rounded-xl border bg-[var(--bg-canvas)] p-3 text-sm"
            />
          </div>
          <button type="submit" disabled={submitResign.isPending} className="rounded-xl btn-primary px-5 py-2 text-sm font-semibold">
            Submit Resignation
          </button>
        </form>
      )}

      {offQuery.isLoading ? (
        <TableSkeleton rows={3} cols={3} />
      ) : requests.length === 0 ? (
        <EmptyState title="No offboarding requests" description="Active resignation and clearance workflows appear here." />
      ) : (
        <div className="space-y-4">
          {requests.map((r) => (
            <div key={r.id} className="rounded-2xl border bg-[var(--bg-surface)] p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="font-semibold">{r.employee.fullName} ({r.employee.employeeCode})</p>
                  <p className="text-xs text-[var(--text-secondary)]">Last working day: {r.lastWorkingDate.slice(0, 10)}</p>
                </div>
                <StatusBadge status={r.status} />
              </div>
              <div className="space-y-2">
                {r.tasks.map((t) => (
                  <div key={t.id} className="flex items-center justify-between rounded-xl border p-3 text-sm">
                    <span className="flex items-center gap-2">
                      <CheckSquare className={`h-4 w-4 ${t.isCompleted ? 'text-emerald-600' : 'text-slate-400'}`} />
                      <strong>{t.departmentName}:</strong> {t.title}
                    </span>
                    {isHr && r.status !== 'COMPLETED' && (
                      <button
                        type="button"
                        onClick={() => toggleTask.mutate({ taskId: t.id, isCompleted: !t.isCompleted })}
                        className="text-xs font-semibold text-blue-600 hover:underline"
                      >
                        {t.isCompleted ? 'Reopen' : 'Mark Complete'}
                      </button>
                    )}
                  </div>
                ))}
              </div>
              {isHr && r.status !== 'COMPLETED' && (
                <button
                  type="button"
                  onClick={() => completeOff.mutate(r.id)}
                  className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700"
                >
                  Complete Offboarding & Revoke Access
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
