'use client';

import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Edit2, Layers, Plus, Trash2, UserPlus, X, XCircle } from 'lucide-react';
import { apiRequest, ApiError } from '@/lib/api';
import { notifyError, notifySuccess } from '@/lib/notify';
import {
  ConfirmModal,
  EmptyState,
  ErrorBanner,
  PageHeader,
  StatCard,
  StatusBadge,
  TableSkeleton,
} from '@/components/ui/DesignSystem';

interface OnboardingTaskItem {
  id: string;
  employeeId: string;
  title: string;
  description?: string | null;
  responsibility: string;
  isMandatory: boolean;
  requiresDoc: boolean;
  requiresVerification: boolean;
  status: string;
  dueDate?: string | null;
  rejectionReason?: string | null;
  createdAt: string;
  employee?: { id: string; fullName: string; employeeCode: string; status: string };
}

interface OnboardingTemplateItem {
  id: string;
  name: string;
  description?: string | null;
  isActive: boolean;
  tasksJson: Array<{
    title: string;
    description?: string;
    responsibility?: 'EMPLOYEE' | 'HR';
    dueOffsetDays?: number;
    isMandatory?: boolean;
    requiresDoc?: boolean;
    requiresVerification?: boolean;
  }>;
}

export function OnboardingPanel({ isHr = false }: { isHr?: boolean }) {
  const qc = useQueryClient();
  const [subTab, setSubTab] = useState<'tasks' | 'assign' | 'templates'>('tasks');
  const [editingTask, setEditingTask] = useState<OnboardingTaskItem | null>(null);
  const [deletingTask, setDeletingTask] = useState<OnboardingTaskItem | null>(null);
  const [rejectingTask, setRejectingTask] = useState<OnboardingTaskItem | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  const [assignForm, setAssignForm] = useState({
    employeeId: '',
    title: '',
    description: '',
    responsibility: 'EMPLOYEE' as 'EMPLOYEE' | 'HR',
    dueDate: '',
    isMandatory: true,
    requiresDoc: false,
    requiresVerification: true,
  });

  const [tplForm, setTplForm] = useState({
    name: '',
    description: '',
    tasks: [
      {
        title: 'Complete Personal Profile',
        description: 'Verify emergency contacts and personal details.',
        responsibility: 'EMPLOYEE' as 'EMPLOYEE' | 'HR',
        dueOffsetDays: 3,
        isMandatory: true,
        requiresDoc: false,
        requiresVerification: true,
      },
    ],
  });
  const [assignTplId, setAssignTplId] = useState('');
  const [assignTplEmpId, setAssignTplEmpId] = useState('');

  const tasksQuery = useQuery({
    queryKey: ['onboarding-tasks'],
    queryFn: () => apiRequest<{ tasks: OnboardingTaskItem[] }>('/onboarding/tasks'),
  });

  const empsQuery = useQuery({
    queryKey: ['employees-select'],
    enabled: isHr,
    queryFn: () => apiRequest<{ employees: Array<{ id: string; fullName: string; employeeCode: string }> }>('/employees?pageSize=100'),
  });

  const tplQuery = useQuery({
    queryKey: ['onboarding-templates'],
    enabled: isHr,
    queryFn: () => apiRequest<{ templates: OnboardingTemplateItem[] }>('/onboarding/templates'),
  });

  const tasks = tasksQuery.data?.tasks ?? [];
  const employees = empsQuery.data?.employees ?? [];
  const templates = tplQuery.data?.templates ?? [];

  const stats = useMemo(() => {
    const completed = tasks.filter((t) => t.status === 'COMPLETED' || t.status === 'APPROVED').length;
    const pending = tasks.filter((t) => t.status === 'PENDING' || t.status === 'IN_PROGRESS').length;
    const submitted = tasks.filter((t) => t.status === 'SUBMITTED').length;
    const overdue = tasks.filter(
      (t) => t.dueDate && new Date(t.dueDate) < new Date() && !['COMPLETED', 'APPROVED'].includes(t.status)
    ).length;
    const pct = tasks.length > 0 ? Math.round((completed / tasks.length) * 100) : 0;
    return { completed, pending, submitted, overdue, pct };
  }, [tasks]);

  const assignMutation = useMutation({
    mutationFn: () =>
      apiRequest('/onboarding/assign', {
        method: 'POST',
        body: JSON.stringify({
          employeeId: assignForm.employeeId || employees[0]?.id,
          dueDate: assignForm.dueDate || undefined,
          tasks: [
            {
              title: assignForm.title.trim(),
              description: assignForm.description.trim() || undefined,
              responsibility: assignForm.responsibility,
              isMandatory: assignForm.isMandatory,
              requiresDoc: assignForm.requiresDoc,
              requiresVerification: assignForm.requiresVerification,
            },
          ],
        }),
      }),
    onSuccess: () => {
      notifySuccess('Onboarding task assigned');
      setAssignForm((f) => ({ ...f, title: '', description: '' }));
      setSubTab('tasks');
      void qc.invalidateQueries({ queryKey: ['onboarding-tasks'] });
    },
    onError: (err) => notifyError(err instanceof ApiError ? err.message : 'Unable to assign task'),
  });

  const editTaskMutation = useMutation({
    mutationFn: () =>
      apiRequest(`/onboarding/tasks/${editingTask!.id}/edit`, {
        method: 'PATCH',
        body: JSON.stringify({
          employeeId: editingTask!.employeeId,
          title: editingTask!.title,
          description: editingTask!.description || null,
          responsibility: editingTask!.responsibility,
          dueDate: editingTask!.dueDate ? editingTask!.dueDate.slice(0, 10) : null,
          isMandatory: editingTask!.isMandatory,
          requiresDoc: editingTask!.requiresDoc,
          requiresVerification: editingTask!.requiresVerification,
        }),
      }),
    onSuccess: () => {
      notifySuccess('Onboarding task updated');
      setEditingTask(null);
      void qc.invalidateQueries({ queryKey: ['onboarding-tasks'] });
    },
    onError: (err) => notifyError(err instanceof ApiError ? err.message : 'Unable to update task'),
  });

  const deleteTaskMutation = useMutation({
    mutationFn: (id: string) => apiRequest(`/onboarding/tasks/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      notifySuccess('Onboarding task deleted');
      setDeletingTask(null);
      void qc.invalidateQueries({ queryKey: ['onboarding-tasks'] });
    },
    onError: (err) => notifyError(err instanceof ApiError ? err.message : 'Unable to delete task'),
  });

  const updateStatusMutation = useMutation({
    mutationFn: ({ id, status, rejectionReason }: { id: string; status: string; rejectionReason?: string }) =>
      apiRequest(`/onboarding/tasks/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status, rejectionReason }),
      }),
    onSuccess: () => {
      notifySuccess('Task status updated');
      setRejectingTask(null);
      setRejectReason('');
      void qc.invalidateQueries({ queryKey: ['onboarding-tasks'] });
      void qc.invalidateQueries({ queryKey: ['employees'] });
    },
    onError: (err) => notifyError(err instanceof ApiError ? err.message : 'Unable to update status'),
  });

  const createTplMutation = useMutation({
    mutationFn: () => apiRequest('/onboarding/templates', { method: 'POST', body: JSON.stringify(tplForm) }),
    onSuccess: () => {
      notifySuccess('Onboarding template created');
      setTplForm({
        name: '',
        description: '',
        tasks: [
          {
            title: 'Complete Personal Profile',
            description: '',
            responsibility: 'EMPLOYEE',
            dueOffsetDays: 3,
            isMandatory: true,
            requiresDoc: false,
            requiresVerification: true,
          },
        ],
      });
      void qc.invalidateQueries({ queryKey: ['onboarding-templates'] });
    },
    onError: (err) => notifyError(err instanceof ApiError ? err.message : 'Unable to create template'),
  });

  const assignTplMutation = useMutation({
    mutationFn: () =>
      apiRequest<{ assignedCount: number; skippedDuplicates: number }>('/onboarding/assign', {
        method: 'POST',
        body: JSON.stringify({
          templateId: assignTplId || templates[0]?.id,
          employeeId: assignTplEmpId || employees[0]?.id,
        }),
      }),
    onSuccess: (res) => {
      notifySuccess(`Assigned ${res.assignedCount} task(s)${res.skippedDuplicates ? ` (${res.skippedDuplicates} duplicates skipped)` : ''}`);
      void qc.invalidateQueries({ queryKey: ['onboarding-tasks'] });
    },
    onError: (err) => notifyError(err instanceof ApiError ? err.message : 'Unable to assign template'),
  });

  const reconcileMutation = useMutation({
    mutationFn: () =>
      apiRequest<{ reconciledCount: number; activatedEmployees: Array<{ fullName: string }> }>('/onboarding/reconcile', {
        method: 'POST',
      }),
    onSuccess: (res) => {
      notifySuccess(
        res.reconciledCount > 0
          ? `Activated ${res.reconciledCount} employee(s) with completed onboarding.`
          : 'All onboarding statuses are already up to date.'
      );
      void qc.invalidateQueries({ queryKey: ['onboarding-tasks'] });
      void qc.invalidateQueries({ queryKey: ['employees'] });
    },
    onError: (err) => notifyError(err instanceof ApiError ? err.message : 'Unable to reconcile onboarding'),
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title={isHr ? 'Onboarding Management' : 'My Onboarding Checklist'}
        subtitle={
          isHr
            ? 'Manage onboarding templates, assign checklist tasks, and verify employee submissions.'
            : 'Complete your assigned onboarding tasks and track verification progress.'
        }
        action={
          isHr && (
            <button
              type="button"
              disabled={reconcileMutation.isPending}
              onClick={() => reconcileMutation.mutate()}
              className="inline-flex items-center gap-2 rounded-xl border bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-semibold hover:bg-[var(--bg-muted)] disabled:opacity-60"
            >
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
              {reconcileMutation.isPending ? 'Reconciling...' : 'Reconcile Completed Onboarding'}
            </button>
          )
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Total Tasks" value={tasks.length} icon={Layers} />
        <StatCard label="Pending / In Progress" value={stats.pending} icon={UserPlus} tone="amber" />
        <StatCard label="Awaiting HR Review" value={stats.submitted} icon={CheckCircle2} tone="indigo" />
        <StatCard label="Completion Rate" value={`${stats.pct}%`} subtext={`${stats.overdue} overdue`} icon={CheckCircle2} tone="emerald" />
      </div>

      {isHr && (
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setSubTab('tasks')} className={`rounded-xl px-4 py-2 text-xs font-semibold ${subTab === 'tasks' ? 'btn-primary' : 'border bg-[var(--bg-surface)]'}`}>
            Assigned Tasks
          </button>
          <button type="button" onClick={() => setSubTab('assign')} className={`rounded-xl px-4 py-2 text-xs font-semibold ${subTab === 'assign' ? 'btn-primary' : 'border bg-[var(--bg-surface)]'}`}>
            Assign Individual Task
          </button>
          <button type="button" onClick={() => setSubTab('templates')} className={`rounded-xl px-4 py-2 text-xs font-semibold ${subTab === 'templates' ? 'btn-primary' : 'border bg-[var(--bg-surface)]'}`}>
            Onboarding Templates
          </button>
        </div>
      )}

      {isHr && subTab === 'assign' && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            assignMutation.mutate();
          }}
          className="rounded-2xl border bg-[var(--bg-surface)] p-6 space-y-4"
        >
          <h3 className="font-semibold flex items-center gap-2"><UserPlus className="h-4 w-4 text-blue-600" /> Assign Individual Onboarding Task</h3>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Employee *</label>
              <select
                required
                value={assignForm.employeeId || employees[0]?.id || ''}
                onChange={(e) => setAssignForm((f) => ({ ...f, employeeId: e.target.value }))}
                className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
              >
                {employees.map((e) => (
                  <option key={e.id} value={e.id}>{e.fullName} ({e.employeeCode})</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Task Title *</label>
              <input
                required
                placeholder="e.g. Complete Personal Profile"
                value={assignForm.title}
                onChange={(e) => setAssignForm((f) => ({ ...f, title: e.target.value }))}
                className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Responsibility *</label>
              <select
                value={assignForm.responsibility}
                onChange={(e) => setAssignForm((f) => ({ ...f, responsibility: e.target.value as 'EMPLOYEE' | 'HR' }))}
                className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
              >
                <option value="EMPLOYEE">Employee</option>
                <option value="HR">HR</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Due Date</label>
              <input
                type="date"
                value={assignForm.dueDate}
                onChange={(e) => setAssignForm((f) => ({ ...f, dueDate: e.target.value }))}
                className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Description</label>
              <input
                placeholder="Task instructions..."
                value={assignForm.description}
                onChange={(e) => setAssignForm((f) => ({ ...f, description: e.target.value }))}
                className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div className="flex flex-wrap gap-6 text-xs">
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" checked={assignForm.isMandatory} onChange={(e) => setAssignForm((f) => ({ ...f, isMandatory: e.target.checked }))} />
              Mandatory Task
            </label>
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" checked={assignForm.requiresDoc} onChange={(e) => setAssignForm((f) => ({ ...f, requiresDoc: e.target.checked }))} />
              Supporting Document Required
            </label>
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" checked={assignForm.requiresVerification} onChange={(e) => setAssignForm((f) => ({ ...f, requiresVerification: e.target.checked }))} />
              HR Verification Required
            </label>
          </div>
          <button type="submit" disabled={assignMutation.isPending} className="rounded-xl btn-primary px-5 py-2 text-sm font-semibold disabled:opacity-60">
            {assignMutation.isPending ? 'Assigning...' : 'Assign Task'}
          </button>
        </form>
      )}

      {isHr && subTab === 'templates' && (
        <div className="grid gap-6 lg:grid-cols-2">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              createTplMutation.mutate();
            }}
            className="rounded-2xl border bg-[var(--bg-surface)] p-6 space-y-4"
          >
            <h3 className="font-semibold flex items-center gap-2"><Layers className="h-4 w-4 text-blue-600" /> Create Onboarding Template</h3>
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Template Name *</label>
              <input required value={tplForm.name} onChange={(e) => setTplForm((f) => ({ ...f, name: e.target.value }))} placeholder="e.g. Engineering Onboarding" className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Description</label>
              <input value={tplForm.description} onChange={(e) => setTplForm((f) => ({ ...f, description: e.target.value }))} placeholder="Checklist description" className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm" />
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold">Template Tasks</span>
                <button
                  type="button"
                  onClick={() =>
                    setTplForm((f) => ({
                      ...f,
                      tasks: [
                        ...f.tasks,
                        { title: '', description: '', responsibility: 'EMPLOYEE', dueOffsetDays: 7, isMandatory: true, requiresDoc: false, requiresVerification: true },
                      ],
                    }))
                  }
                  className="inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-xs"
                >
                  <Plus className="h-3 w-3" /> Add Task
                </button>
              </div>
              {tplForm.tasks.map((t, idx) => (
                <div key={idx} className="grid gap-2 sm:grid-cols-3 rounded-xl border p-3 bg-[var(--bg-canvas)]">
                  <input
                    required
                    placeholder="Task Title"
                    value={t.title}
                    onChange={(e) => {
                      const next = [...tplForm.tasks];
                      next[idx] = { ...next[idx], title: e.target.value };
                      setTplForm((f) => ({ ...f, tasks: next }));
                    }}
                    className="sm:col-span-2 rounded-lg border bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs"
                  />
                  <select
                    value={t.responsibility}
                    onChange={(e) => {
                      const next = [...tplForm.tasks];
                      next[idx] = { ...next[idx], responsibility: e.target.value as 'EMPLOYEE' | 'HR' };
                      setTplForm((f) => ({ ...f, tasks: next }));
                    }}
                    className="rounded-lg border bg-[var(--bg-surface)] px-2 py-1.5 text-xs"
                  >
                    <option value="EMPLOYEE">Employee</option>
                    <option value="HR">HR</option>
                  </select>
                </div>
              ))}
            </div>
            <button type="submit" disabled={createTplMutation.isPending} className="rounded-xl btn-primary px-4 py-2 text-sm font-semibold">
              {createTplMutation.isPending ? 'Saving...' : 'Save Template'}
            </button>
          </form>

          <div className="rounded-2xl border bg-[var(--bg-surface)] p-6 space-y-4">
            <h3 className="font-semibold">Assign Template to Employee</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Template</label>
                <select value={assignTplId || templates[0]?.id || ''} onChange={(e) => setAssignTplId(e.target.value)} className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm">
                  {templates.map((t) => (
                    <option key={t.id} value={t.id}>{t.name} ({t.tasksJson.length} tasks)</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Employee</label>
                <select value={assignTplEmpId || employees[0]?.id || ''} onChange={(e) => setAssignTplEmpId(e.target.value)} className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm">
                  {employees.map((e) => (
                    <option key={e.id} value={e.id}>{e.fullName} ({e.employeeCode})</option>
                  ))}
                </select>
              </div>
            </div>
            <button
              type="button"
              disabled={assignTplMutation.isPending || templates.length === 0}
              onClick={() => assignTplMutation.mutate()}
              className="rounded-xl btn-primary px-4 py-2 text-sm font-semibold disabled:opacity-60"
            >
              Assign Template
            </button>
          </div>
        </div>
      )}

      {(!isHr || subTab === 'tasks') && (
        tasksQuery.isLoading ? (
          <TableSkeleton rows={5} cols={6} />
        ) : tasksQuery.isError ? (
          <ErrorBanner message="Failed to load onboarding tasks." onRetry={() => void tasksQuery.refetch()} />
        ) : tasks.length === 0 ? (
          <EmptyState title="No onboarding tasks" description="Assign onboarding tasks or templates to get started." />
        ) : (
          <div className="rounded-2xl border bg-[var(--bg-surface)] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-[var(--bg-elevated)] text-left text-xs uppercase text-[var(--text-secondary)]">
                  <tr>
                    {isHr && <th className="px-4 py-3">Employee</th>}
                    <th className="px-4 py-3">Task</th>
                    <th className="px-4 py-3">Owner</th>
                    <th className="px-4 py-3">Due Date</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {tasks.map((t) => (
                    <tr key={t.id} className="hover:bg-[var(--bg-elevated)]/60">
                      {isHr && (
                        <td className="px-4 py-3">
                          <p className="font-medium">{t.employee?.fullName || '—'}</p>
                          <p className="text-xs font-mono text-[var(--text-secondary)]">{t.employee?.employeeCode}</p>
                        </td>
                      )}
                      <td className="px-4 py-3">
                        <p className="font-medium">{t.title}</p>
                        {t.description && <p className="text-xs text-[var(--text-secondary)]">{t.description}</p>}
                        {t.rejectionReason && (
                          <p className="text-xs text-rose-600 mt-1">Rejected: {t.rejectionReason}</p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs">{t.responsibility || 'EMPLOYEE'}</td>
                      <td className="px-4 py-3 text-xs">{t.dueDate ? new Date(t.dueDate).toLocaleDateString() : '—'}</td>
                      <td className="px-4 py-3"><StatusBadge status={t.status} /></td>
                      <td className="px-4 py-3">
                        <div className="flex justify-end gap-1.5">
                          {isHr ? (
                            <>
                              {(t.status === 'PENDING' || t.status === 'REJECTED') && (
                                <>
                                  <button type="button" onClick={() => setEditingTask(t)} className="inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-xs hover:bg-[var(--bg-muted)]">
                                    <Edit2 className="h-3 w-3" /> Edit
                                  </button>
                                  <button type="button" onClick={() => setDeletingTask(t)} className="inline-flex items-center gap-1 rounded-lg border border-rose-300 px-2 py-1 text-xs text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40">
                                    <Trash2 className="h-3 w-3" /> Delete
                                  </button>
                                </>
                              )}
                              {t.status === 'SUBMITTED' && (
                                <>
                                  <button type="button" onClick={() => updateStatusMutation.mutate({ id: t.id, status: 'APPROVED' })} className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white">
                                    <CheckCircle2 className="h-3 w-3" /> Approve
                                  </button>
                                  <button type="button" onClick={() => setRejectingTask(t)} className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-2.5 py-1 text-xs font-semibold text-white">
                                    <XCircle className="h-3 w-3" /> Reject
                                  </button>
                                </>
                              )}
                              {t.responsibility === 'HR' && t.status === 'PENDING' && (
                                <button type="button" onClick={() => updateStatusMutation.mutate({ id: t.id, status: 'COMPLETED' })} className="inline-flex items-center gap-1 rounded-lg btn-primary px-2.5 py-1 text-xs">
                                  Mark Complete
                                </button>
                              )}
                            </>
                          ) : (
                            t.responsibility !== 'HR' && !['APPROVED', 'COMPLETED', 'SUBMITTED'].includes(t.status) && (
                              <button
                                type="button"
                                onClick={() => updateStatusMutation.mutate({ id: t.id, status: 'SUBMITTED' })}
                                className="inline-flex items-center gap-1 rounded-lg btn-primary px-3 py-1 text-xs font-semibold"
                              >
                                Submit Completion
                              </button>
                            )
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )
      )}

      {editingTask && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              editTaskMutation.mutate();
            }}
            className="max-w-lg w-full rounded-2xl border bg-[var(--bg-surface)] p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-bold">Edit Pending Onboarding Task</h3>
              <button type="button" onClick={() => setEditingTask(null)}><X className="h-5 w-5" /></button>
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Task Title *</label>
              <input required value={editingTask.title} onChange={(e) => setEditingTask((t) => t ? { ...t, title: e.target.value } : null)} className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Due Date</label>
              <input type="date" value={editingTask.dueDate ? editingTask.dueDate.slice(0, 10) : ''} onChange={(e) => setEditingTask((t) => t ? { ...t, dueDate: e.target.value } : null)} className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm" />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setEditingTask(null)} className="rounded-xl border px-4 py-2 text-sm">Cancel</button>
              <button type="submit" disabled={editTaskMutation.isPending} className="rounded-xl btn-primary px-4 py-2 text-sm font-semibold">Save</button>
            </div>
          </form>
        </div>
      )}

      {rejectingTask && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              updateStatusMutation.mutate({ id: rejectingTask.id, status: 'REJECTED', rejectionReason: rejectReason });
            }}
            className="max-w-md w-full rounded-2xl border bg-[var(--bg-surface)] p-6 space-y-4 shadow-2xl"
          >
            <h3 className="font-bold">Reject Onboarding Submission</h3>
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Rejection Reason *</label>
              <textarea required value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} rows={3} placeholder="Explain what needs to be corrected..." className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm" />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setRejectingTask(null)} className="rounded-xl border px-4 py-2 text-sm">Cancel</button>
              <button type="submit" className="rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white">Confirm Reject</button>
            </div>
          </form>
        </div>
      )}

      {deletingTask && (
        <ConfirmModal
          open={Boolean(deletingTask)}
          title={`Delete "${deletingTask.title}"?`}
          description={`This will permanently remove this pending onboarding task for ${deletingTask.employee?.fullName || 'the employee'}.`}
          confirmLabel="Delete Task"
          destructive
          loading={deleteTaskMutation.isPending}
          onConfirm={() => deleteTaskMutation.mutate(deletingTask.id)}
          onCancel={() => setDeletingTask(null)}
        />
      )}
    </div>
  );
}

export function OffboardingPanel({ isHr = false }: { isHr?: boolean }) {
  const qc = useQueryClient();
  const [resignForm, setResignForm] = useState({ lastWorkingDate: '', reason: '' });
  const [confirmResign, setConfirmResign] = useState(false);
  const [initForm, setInitForm] = useState({ employeeId: '', lastWorkingDate: '', noticePeriodDays: 30, reason: '', hrRemarks: '' });

  const offQuery = useQuery({
    queryKey: ['offboarding-requests'],
    queryFn: () =>
      apiRequest<{
        requests: Array<{
          id: string;
          status: string;
          lastWorkingDate: string;
          reason: string;
          noticePeriodDays?: number;
          employee: { id: string; fullName: string; employeeCode: string };
          tasks: Array<{ id: string; title: string; departmentName: string; isCompleted: boolean; isMandatory: boolean }>;
        }>;
      }>('/offboarding'),
  });

  const empsQuery = useQuery({
    queryKey: ['employees-select'],
    enabled: isHr,
    queryFn: () => apiRequest<{ employees: Array<{ id: string; fullName: string; employeeCode: string; status: string }> }>('/employees?pageSize=100'),
  });

  const submitResign = useMutation({
    mutationFn: () => apiRequest('/offboarding/resign', { method: 'POST', body: JSON.stringify(resignForm) }),
    onSuccess: () => {
      notifySuccess('Resignation submitted');
      setConfirmResign(false);
      setResignForm({ lastWorkingDate: '', reason: '' });
      void qc.invalidateQueries({ queryKey: ['offboarding-requests'] });
    },
    onError: (err) => notifyError(err instanceof ApiError ? err.message : 'Unable to submit resignation'),
  });

  const withdrawResign = useMutation({
    mutationFn: () => apiRequest('/offboarding/resign', { method: 'DELETE' }),
    onSuccess: () => {
      notifySuccess('Resignation withdrawn');
      void qc.invalidateQueries({ queryKey: ['offboarding-requests'] });
    },
    onError: (err) => notifyError(err instanceof ApiError ? err.message : 'Unable to withdraw resignation'),
  });

  const initiateMutation = useMutation({
    mutationFn: () =>
      apiRequest('/offboarding/initiate', {
        method: 'POST',
        body: JSON.stringify({
          ...initForm,
          employeeId: initForm.employeeId || empsQuery.data?.employees[0]?.id,
        }),
      }),
    onSuccess: () => {
      notifySuccess('Offboarding initiated');
      setInitForm({ employeeId: '', lastWorkingDate: '', noticePeriodDays: 30, reason: '', hrRemarks: '' });
      void qc.invalidateQueries({ queryKey: ['offboarding-requests'] });
    },
    onError: (err) => notifyError(err instanceof ApiError ? err.message : 'Unable to initiate offboarding'),
  });

  const toggleTask = useMutation({
    mutationFn: ({ taskId, isCompleted }: { taskId: string; isCompleted: boolean }) =>
      apiRequest(`/offboarding/tasks/${taskId}`, { method: 'PATCH', body: JSON.stringify({ isCompleted }) }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['offboarding-requests'] }),
  });

  const completeOffboarding = useMutation({
    mutationFn: (id: string) => apiRequest(`/offboarding/${id}/complete`, { method: 'POST', body: JSON.stringify({}) }),
    onSuccess: () => {
      notifySuccess('Offboarding completed and operational access revoked');
      void qc.invalidateQueries({ queryKey: ['offboarding-requests'] });
    },
    onError: (err) => notifyError(err instanceof ApiError ? err.message : 'Complete mandatory clearance tasks first'),
  });

  const requests = offQuery.data?.requests ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        title={isHr ? 'Resignation & Offboarding' : 'Resignation Request'}
        subtitle={
          isHr
            ? 'Manage employee resignations, clearance tasks, and final operational separation.'
            : 'Submit a resignation request and monitor your notice period and clearance tasks.'
        }
      />

      {!isHr && requests.length === 0 && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setConfirmResign(true);
          }}
          className="rounded-2xl border bg-[var(--bg-surface)] p-6 space-y-4 max-w-xl"
        >
          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Proposed Last Working Date *</label>
            <input type="date" required value={resignForm.lastWorkingDate} onChange={(e) => setResignForm((f) => ({ ...f, lastWorkingDate: e.target.value }))} className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Reason for Resignation *</label>
            <textarea required minLength={5} rows={3} value={resignForm.reason} onChange={(e) => setResignForm((f) => ({ ...f, reason: e.target.value }))} placeholder="Provide reason..." className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm" />
          </div>
          <button type="submit" className="rounded-xl bg-rose-600 px-5 py-2 text-sm font-semibold text-white">Submit Resignation</button>
        </form>
      )}

      {isHr && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            initiateMutation.mutate();
          }}
          className="rounded-2xl border bg-[var(--bg-surface)] p-6 space-y-4"
        >
          <h3 className="font-semibold">HR-Initiated Offboarding</h3>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Employee *</label>
              <select value={initForm.employeeId || empsQuery.data?.employees[0]?.id || ''} onChange={(e) => setInitForm((f) => ({ ...f, employeeId: e.target.value }))} className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm">
                {(empsQuery.data?.employees ?? []).filter((e) => e.status === 'ACTIVE').map((e) => (
                  <option key={e.id} value={e.id}>{e.fullName} ({e.employeeCode})</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Last Working Date *</label>
              <input type="date" required value={initForm.lastWorkingDate} onChange={(e) => setInitForm((f) => ({ ...f, lastWorkingDate: e.target.value }))} className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Notice Period (Days)</label>
              <input type="number" min={0} value={initForm.noticePeriodDays} onChange={(e) => setInitForm((f) => ({ ...f, noticePeriodDays: Number(e.target.value) }))} className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Reason *</label>
              <input required minLength={5} value={initForm.reason} onChange={(e) => setInitForm((f) => ({ ...f, reason: e.target.value }))} placeholder="Separation reason" className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm" />
            </div>
          </div>
          <button type="submit" disabled={initiateMutation.isPending} className="rounded-xl btn-primary px-4 py-2 text-sm font-semibold">Initiate Offboarding</button>
        </form>
      )}

      {offQuery.isLoading ? (
        <TableSkeleton rows={3} cols={4} />
      ) : requests.length === 0 ? (
        <EmptyState title="No offboarding requests" description="No active resignations or separation requests found." />
      ) : (
        <div className="space-y-4">
          {requests.map((r) => (
            <div key={r.id} className="rounded-2xl border bg-[var(--bg-surface)] p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="font-semibold">{r.employee.fullName} ({r.employee.employeeCode})</h4>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Last Working Date: {new Date(r.lastWorkingDate).toLocaleDateString()} • Reason: {r.reason}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <StatusBadge status={r.status} />
                  {!isHr && r.status === 'REQUESTED' && (
                    <button type="button" onClick={() => withdrawResign.mutate()} className="rounded-lg border px-3 py-1 text-xs hover:bg-[var(--bg-muted)]">
                      Withdraw Request
                    </button>
                  )}
                  {isHr && r.status !== 'COMPLETED' && (
                    <button type="button" onClick={() => completeOffboarding.mutate(r.id)} className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white">
                      Complete Offboarding
                    </button>
                  )}
                </div>
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                {r.tasks.map((t) => (
                  <label key={t.id} className="flex items-center gap-2 rounded-xl border p-2.5 text-xs">
                    <input
                      type="checkbox"
                      disabled={!isHr || r.status === 'COMPLETED'}
                      checked={t.isCompleted}
                      onChange={(e) => toggleTask.mutate({ taskId: t.id, isCompleted: e.target.checked })}
                    />
                    <span className={t.isCompleted ? 'line-through text-[var(--text-secondary)]' : ''}>
                      [{t.departmentName}] {t.title}
                    </span>
                  </label>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {confirmResign && (
        <ConfirmModal
          open={confirmResign}
          title="Confirm Resignation Submission?"
          description="Your resignation request will be sent to HR for clearance and notice period tracking."
          confirmLabel="Confirm Resignation"
          destructive
          loading={submitResign.isPending}
          onConfirm={() => submitResign.mutate()}
          onCancel={() => setConfirmResign(false)}
        />
      )}
    </div>
  );
}
