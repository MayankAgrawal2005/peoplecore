'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Briefcase, Building2, Edit2, Plus, Trash2 } from 'lucide-react';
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

interface Department {
  id: string;
  name: string;
  code: string;
  description: string | null;
  parentId: string | null;
  headEmployeeId: string | null;
  isActive: boolean;
  parent?: { id: string; name: string } | null;
  headEmployee?: { id: string; fullName: string; employeeCode: string } | null;
  _count: { employees: number };
}

interface Designation {
  id: string;
  title: string;
  code: string | null;
  description: string | null;
  departmentId: string | null;
  departmentName: string | null;
  level: number;
  isActive: boolean;
  _count: { employees: number };
}

const LEVEL_LABELS: Record<number, string> = {
  1: 'L1 — Entry Level',
  2: 'L2 — Associate',
  3: 'L3 — Senior',
  4: 'L4 — Manager',
  5: 'L5 — Department Head',
  6: 'L6 — Executive',
};

export function OrgManagementPanel() {
  const qc = useQueryClient();
  const [editingDeptId, setEditingDeptId] = useState<string | null>(null);
  const [deptForm, setDeptForm] = useState({
    name: '',
    code: '',
    description: '',
    parentId: '',
    headEmployeeId: '',
    isActive: true,
  });

  const [editingDesigId, setEditingDesigId] = useState<string | null>(null);
  const [desigForm, setDesigForm] = useState({
    title: '',
    code: '',
    description: '',
    departmentId: '',
    level: 2,
    isActive: true,
  });

  const [deleteTarget, setDeleteTarget] = useState<{ type: 'dept' | 'desig'; id: string; label: string } | null>(null);

  const deptsQuery = useQuery({
    queryKey: ['org-departments'],
    queryFn: () => apiRequest<{ departments: Department[] }>('/org/departments'),
  });
  const desigsQuery = useQuery({
    queryKey: ['org-designations'],
    queryFn: () => apiRequest<{ designations: Designation[] }>('/org/designations'),
  });
  const managersQuery = useQuery({
    queryKey: ['eligible-managers'],
    queryFn: () => apiRequest<{ managers: Array<{ id: string; fullName: string; employeeCode: string }> }>('/employees/eligible-managers'),
  });

  const saveDept = useMutation({
    mutationFn: () =>
      apiRequest(editingDeptId ? `/org/departments/${editingDeptId}` : '/org/departments', {
        method: editingDeptId ? 'PATCH' : 'POST',
        body: JSON.stringify({
          ...deptForm,
          parentId: deptForm.parentId || null,
          headEmployeeId: deptForm.headEmployeeId || null,
        }),
      }),
    onSuccess: () => {
      notifySuccess(editingDeptId ? 'Department updated successfully' : 'Department created successfully');
      setEditingDeptId(null);
      setDeptForm({ name: '', code: '', description: '', parentId: '', headEmployeeId: '', isActive: true });
      void qc.invalidateQueries({ queryKey: ['org-departments'] });
      void qc.invalidateQueries({ queryKey: ['setup-progress'] });
    },
    onError: (err) => notifyError(err instanceof ApiError ? err.message : 'Unable to save department'),
  });

  const saveDesig = useMutation({
    mutationFn: () =>
      apiRequest(editingDesigId ? `/org/designations/${editingDesigId}` : '/org/designations', {
        method: editingDesigId ? 'PATCH' : 'POST',
        body: JSON.stringify({
          ...desigForm,
          code: desigForm.code || null,
          departmentId: desigForm.departmentId || null,
        }),
      }),
    onSuccess: () => {
      notifySuccess(editingDesigId ? 'Designation updated successfully' : 'Designation created successfully');
      setEditingDesigId(null);
      setDesigForm({ title: '', code: '', description: '', departmentId: '', level: 2, isActive: true });
      void qc.invalidateQueries({ queryKey: ['org-designations'] });
      void qc.invalidateQueries({ queryKey: ['setup-progress'] });
    },
    onError: (err) => notifyError(err instanceof ApiError ? err.message : 'Unable to save designation'),
  });

  const confirmDelete = useMutation({
    mutationFn: () => {
      if (!deleteTarget) throw new Error('No target');
      return apiRequest(
        deleteTarget.type === 'dept' ? `/org/departments/${deleteTarget.id}` : `/org/designations/${deleteTarget.id}`,
        { method: 'DELETE' }
      );
    },
    onSuccess: () => {
      notifySuccess(`${deleteTarget?.type === 'dept' ? 'Department' : 'Designation'} deleted successfully`);
      setDeleteTarget(null);
      void qc.invalidateQueries({ queryKey: ['org-departments'] });
      void qc.invalidateQueries({ queryKey: ['org-designations'] });
    },
    onError: (err) => {
      setDeleteTarget(null);
      notifyError(err instanceof ApiError ? err.message : 'Cannot delete referenced record');
    },
  });

  const departments = deptsQuery.data?.departments ?? [];
  const designations = desigsQuery.data?.designations ?? [];
  const managers = managersQuery.data?.managers ?? [];

  return (
    <div className="space-y-8">
      <PageHeader
        title="Departments & Designations"
        subtitle="Create, edit, and safely manage organizational units and department-linked job designations."
      />

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Departments Form + Table */}
        <div className="space-y-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              saveDept.mutate();
            }}
            className="rounded-2xl border bg-[var(--bg-surface)] p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 font-semibold">
                <Building2 className="h-4 w-4 text-blue-600" />
                <h3>{editingDeptId ? 'Edit Department' : 'Create Department'}</h3>
              </div>
              {editingDeptId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingDeptId(null);
                    setDeptForm({ name: '', code: '', description: '', parentId: '', headEmployeeId: '', isActive: true });
                  }}
                  className="text-xs text-[var(--text-secondary)] hover:underline"
                >
                  Cancel Edit
                </button>
              )}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium mb-1">Department Name *</label>
                <input
                  required
                  placeholder="e.g. Software Engineering"
                  value={deptForm.name}
                  onChange={(e) => setDeptForm((f) => ({ ...f, name: e.target.value }))}
                  className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Department Code *</label>
                <input
                  required
                  placeholder="e.g. SE"
                  value={deptForm.code}
                  onChange={(e) => setDeptForm((f) => ({ ...f, code: e.target.value.toUpperCase() }))}
                  className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Parent Department (Optional)</label>
                <select
                  value={deptForm.parentId}
                  onChange={(e) => setDeptForm((f) => ({ ...f, parentId: e.target.value }))}
                  className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                >
                  <option value="">None (Top-Level)</option>
                  {departments
                    .filter((d) => d.id !== editingDeptId)
                    .map((d) => (
                      <option key={d.id} value={d.id}>{d.name}</option>
                    ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Department Head (Active Manager)</label>
                <select
                  value={deptForm.headEmployeeId}
                  onChange={(e) => setDeptForm((f) => ({ ...f, headEmployeeId: e.target.value }))}
                  className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                >
                  <option value="">{managers.length === 0 ? 'No active managers available' : 'Unassigned'}</option>
                  {managers.map((m) => (
                    <option key={m.id} value={m.id}>{m.fullName} ({m.employeeCode})</option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium mb-1">Description (Optional)</label>
                <input
                  placeholder="Brief scope of this department"
                  value={deptForm.description}
                  onChange={(e) => setDeptForm((f) => ({ ...f, description: e.target.value }))}
                  className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                />
              </div>
              <label className="flex items-center gap-2 text-xs font-medium">
                <input
                  type="checkbox"
                  checked={deptForm.isActive}
                  onChange={(e) => setDeptForm((f) => ({ ...f, isActive: e.target.checked }))}
                />
                Active Department
              </label>
            </div>

            <button
              type="submit"
              disabled={saveDept.isPending}
              className="inline-flex items-center gap-1.5 rounded-xl btn-primary px-4 py-2 text-sm font-semibold disabled:opacity-60"
            >
              <Plus className="h-4 w-4" />
              {saveDept.isPending ? 'Saving...' : editingDeptId ? 'Update Department' : 'Create Department'}
            </button>
          </form>

          {deptsQuery.isLoading ? (
            <TableSkeleton rows={4} cols={4} />
          ) : deptsQuery.isError ? (
            <ErrorBanner message="Failed to load departments." onRetry={() => void deptsQuery.refetch()} />
          ) : departments.length === 0 ? (
            <EmptyState title="No departments created yet" description="Create your first department above." />
          ) : (
            <div className="rounded-2xl border bg-[var(--bg-surface)] overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-[var(--bg-elevated)] text-left text-xs uppercase text-[var(--text-secondary)]">
                    <tr>
                      <th className="px-4 py-3">Department</th>
                      <th className="px-4 py-3">Head</th>
                      <th className="px-4 py-3">Staff</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {departments.map((d) => (
                      <tr key={d.id} className="hover:bg-[var(--bg-elevated)]/60">
                        <td className="px-4 py-3">
                          <p className="font-medium">{d.name} <span className="font-mono text-xs text-[var(--text-secondary)]">({d.code})</span></p>
                          {d.description && <p className="text-xs text-[var(--text-secondary)]">{d.description}</p>}
                        </td>
                        <td className="px-4 py-3 text-xs">{d.headEmployee ? d.headEmployee.fullName : '—'}</td>
                        <td className="px-4 py-3">{d._count.employees}</td>
                        <td className="px-4 py-3"><StatusBadge status={d.isActive ? 'ACTIVE' : 'INACTIVE'} /></td>
                        <td className="px-4 py-3 text-right space-x-2">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingDeptId(d.id);
                              setDeptForm({
                                name: d.name,
                                code: d.code,
                                description: d.description || '',
                                parentId: d.parentId || '',
                                headEmployeeId: d.headEmployeeId || '',
                                isActive: d.isActive,
                              });
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-xs hover:bg-[var(--bg-muted)]"
                          >
                            <Edit2 className="h-3 w-3" />
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget({ type: 'dept', id: d.id, label: d.name })}
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-300 px-2 py-1 text-xs text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                          >
                            <Trash2 className="h-3 w-3" />
                            Delete
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* Designations Form + Table */}
        <div className="space-y-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              saveDesig.mutate();
            }}
            className="rounded-2xl border bg-[var(--bg-surface)] p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 font-semibold">
                <Briefcase className="h-4 w-4 text-indigo-600" />
                <h3>{editingDesigId ? 'Edit Designation' : 'Create Designation'}</h3>
              </div>
              {editingDesigId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingDesigId(null);
                    setDesigForm({ title: '', code: '', description: '', departmentId: '', level: 2, isActive: true });
                  }}
                  className="text-xs text-[var(--text-secondary)] hover:underline"
                >
                  Cancel Edit
                </button>
              )}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium mb-1">Job Title *</label>
                <input
                  required
                  placeholder="e.g. Software Developer"
                  value={desigForm.title}
                  onChange={(e) => setDesigForm((f) => ({ ...f, title: e.target.value }))}
                  className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Designation Code *</label>
                <input
                  required
                  placeholder="e.g. SDE"
                  value={desigForm.code}
                  onChange={(e) => setDesigForm((f) => ({ ...f, code: e.target.value.toUpperCase() }))}
                  className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Department *</label>
                <select
                  required
                  value={desigForm.departmentId}
                  onChange={(e) => setDesigForm((f) => ({ ...f, departmentId: e.target.value }))}
                  className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                >
                  <option value="">Select Department</option>
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>{d.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Hierarchy Level *</label>
                <select
                  value={desigForm.level}
                  onChange={(e) => setDesigForm((f) => ({ ...f, level: Number(e.target.value) }))}
                  className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                >
                  {Object.entries(LEVEL_LABELS).map(([lvl, label]) => (
                    <option key={lvl} value={lvl}>{label}</option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium mb-1">Description (Optional)</label>
                <input
                  placeholder="Role responsibilities summary"
                  value={desigForm.description}
                  onChange={(e) => setDesigForm((f) => ({ ...f, description: e.target.value }))}
                  className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={saveDesig.isPending}
              className="inline-flex items-center gap-1.5 rounded-xl btn-primary px-4 py-2 text-sm font-semibold disabled:opacity-60"
            >
              <Plus className="h-4 w-4" />
              {saveDesig.isPending ? 'Saving...' : editingDesigId ? 'Update Designation' : 'Create Designation'}
            </button>
          </form>

          {desigsQuery.isLoading ? (
            <TableSkeleton rows={4} cols={4} />
          ) : desigsQuery.isError ? (
            <ErrorBanner message="Failed to load designations." onRetry={() => void desigsQuery.refetch()} />
          ) : designations.length === 0 ? (
            <EmptyState title="No designations created yet" description="Create job designations linked to departments." />
          ) : (
            <div className="rounded-2xl border bg-[var(--bg-surface)] overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-[var(--bg-elevated)] text-left text-xs uppercase text-[var(--text-secondary)]">
                    <tr>
                      <th className="px-4 py-3">Title & Code</th>
                      <th className="px-4 py-3">Department</th>
                      <th className="px-4 py-3">Level</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {designations.map((dg) => (
                      <tr key={dg.id} className="hover:bg-[var(--bg-elevated)]/60">
                        <td className="px-4 py-3">
                          <p className="font-medium">
                            {dg.title}{' '}
                            {dg.code && <span className="font-mono text-xs text-[var(--text-secondary)]">({dg.code})</span>}
                          </p>
                        </td>
                        <td className="px-4 py-3 text-xs">
                          {dg.departmentName || <span className="text-amber-600">Department not assigned</span>}
                        </td>
                        <td className="px-4 py-3 text-xs">{LEVEL_LABELS[dg.level] || `L${dg.level}`}</td>
                        <td className="px-4 py-3 text-right space-x-2">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingDesigId(dg.id);
                              setDesigForm({
                                title: dg.title,
                                code: dg.code || '',
                                description: dg.description || '',
                                departmentId: dg.departmentId || '',
                                level: dg.level,
                                isActive: dg.isActive,
                              });
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-xs hover:bg-[var(--bg-muted)]"
                          >
                            <Edit2 className="h-3 w-3" />
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget({ type: 'desig', id: dg.id, label: dg.title })}
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-300 px-2 py-1 text-xs text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                          >
                            <Trash2 className="h-3 w-3" />
                            Delete
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title={`Delete ${deleteTarget?.label}?`}
        description="This permanently removes the record if no employees or child records reference it."
        confirmLabel="Delete"
        destructive
        loading={confirmDelete.isPending}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => confirmDelete.mutate()}
      />
    </div>
  );
}
