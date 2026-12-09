'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Briefcase, Building2, Plus, Trash2 } from 'lucide-react';
import { apiRequest, ApiError } from '@/lib/api';
import { notifyError, notifySuccess } from '@/lib/notify';
import { EmptyState, ErrorBanner, PageHeader, TableSkeleton } from '@/components/ui/DesignSystem';

interface Department {
  id: string;
  name: string;
  code: string;
  _count: { employees: number };
}

interface Designation {
  id: string;
  title: string;
  level: number;
  _count: { employees: number };
}

export function OrgManagementPanel() {
  const qc = useQueryClient();
  const [deptForm, setDeptForm] = useState({ name: '', code: '' });
  const [desigForm, setDesigForm] = useState({ title: '', level: 2 });

  const deptsQuery = useQuery({
    queryKey: ['org-departments'],
    queryFn: () => apiRequest<{ departments: Department[] }>('/org/departments'),
  });

  const desigsQuery = useQuery({
    queryKey: ['org-designations'],
    queryFn: () => apiRequest<{ designations: Designation[] }>('/org/designations'),
  });

  const createDept = useMutation({
    mutationFn: () =>
      apiRequest('/org/departments', {
        method: 'POST',
        body: JSON.stringify(deptForm),
      }),
    onSuccess: () => {
      notifySuccess('Department created successfully');
      setDeptForm({ name: '', code: '' });
      void qc.invalidateQueries({ queryKey: ['org-departments'] });
      void qc.invalidateQueries({ queryKey: ['setup-progress'] });
    },
    onError: (err) => notifyError(err instanceof ApiError ? err.message : 'Unable to create department'),
  });

  const archiveDept = useMutation({
    mutationFn: (id: string) => apiRequest(`/org/departments/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      notifySuccess('Department archived');
      void qc.invalidateQueries({ queryKey: ['org-departments'] });
    },
    onError: (err) => notifyError(err instanceof ApiError ? err.message : 'Unable to archive department'),
  });

  const createDesig = useMutation({
    mutationFn: () =>
      apiRequest('/org/designations', {
        method: 'POST',
        body: JSON.stringify(desigForm),
      }),
    onSuccess: () => {
      notifySuccess('Designation created successfully');
      setDesigForm({ title: '', level: 2 });
      void qc.invalidateQueries({ queryKey: ['org-designations'] });
      void qc.invalidateQueries({ queryKey: ['setup-progress'] });
    },
    onError: (err) => notifyError(err instanceof ApiError ? err.message : 'Unable to create designation'),
  });

  const archiveDesig = useMutation({
    mutationFn: (id: string) => apiRequest(`/org/designations/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      notifySuccess('Designation archived');
      void qc.invalidateQueries({ queryKey: ['org-designations'] });
    },
    onError: (err) => notifyError(err instanceof ApiError ? err.message : 'Unable to archive designation'),
  });

  return (
    <div className="space-y-8">
      <PageHeader
        title="Departments & Designations"
        subtitle="Configure organizational units and job titles. System permissions are managed separately via role assignments."
      />

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Departments */}
        <div className="space-y-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              createDept.mutate();
            }}
            className="rounded-2xl border bg-[var(--bg-surface)] p-5 space-y-3"
          >
            <div className="flex items-center gap-2 font-semibold">
              <Building2 className="h-4 w-4 text-blue-600" />
              <h3>Create Department</h3>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <input
                required
                placeholder="Department Name (e.g. Engineering)"
                value={deptForm.name}
                onChange={(e) => setDeptForm((f) => ({ ...f, name: e.target.value }))}
                className="rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
              />
              <input
                required
                placeholder="Code (e.g. ENG)"
                value={deptForm.code}
                onChange={(e) => setDeptForm((f) => ({ ...f, code: e.target.value.toUpperCase() }))}
                className="rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={createDept.isPending}
              className="inline-flex items-center gap-1.5 rounded-xl btn-primary px-4 py-2 text-sm font-semibold disabled:opacity-60"
            >
              <Plus className="h-4 w-4" />
              {createDept.isPending ? 'Creating...' : 'Add Department'}
            </button>
          </form>

          {deptsQuery.isLoading ? (
            <TableSkeleton rows={4} cols={3} />
          ) : deptsQuery.isError ? (
            <ErrorBanner message="Failed to load departments." onRetry={() => void deptsQuery.refetch()} />
          ) : (deptsQuery.data?.departments ?? []).length === 0 ? (
            <EmptyState
              title="No departments created yet"
              description="Create your first department to start organizing your workforce."
            />
          ) : (
            <div className="rounded-2xl border bg-[var(--bg-surface)] overflow-hidden">
              <table className="w-full text-sm">
                <thead className="bg-[var(--bg-elevated)] text-left text-xs uppercase text-[var(--text-secondary)]">
                  <tr>
                    <th className="px-4 py-3">Department</th>
                    <th className="px-4 py-3">Code</th>
                    <th className="px-4 py-3">Employees</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {(deptsQuery.data?.departments ?? []).map((d) => (
                    <tr key={d.id} className="hover:bg-[var(--bg-elevated)]/60">
                      <td className="px-4 py-3 font-medium">{d.name}</td>
                      <td className="px-4 py-3 font-mono text-xs">{d.code}</td>
                      <td className="px-4 py-3">{d._count.employees}</td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => archiveDept.mutate(d.id)}
                          className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Archive
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Designations */}
        <div className="space-y-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              createDesig.mutate();
            }}
            className="rounded-2xl border bg-[var(--bg-surface)] p-5 space-y-3"
          >
            <div className="flex items-center gap-2 font-semibold">
              <Briefcase className="h-4 w-4 text-indigo-600" />
              <h3>Create Designation</h3>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <input
                required
                placeholder="Job Title (e.g. Software Developer)"
                value={desigForm.title}
                onChange={(e) => setDesigForm((f) => ({ ...f, title: e.target.value }))}
                className="rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
              />
              <input
                type="number"
                min={1}
                max={20}
                required
                placeholder="Level (1-20)"
                value={desigForm.level}
                onChange={(e) => setDesigForm((f) => ({ ...f, level: Number(e.target.value) }))}
                className="rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={createDesig.isPending}
              className="inline-flex items-center gap-1.5 rounded-xl btn-primary px-4 py-2 text-sm font-semibold disabled:opacity-60"
            >
              <Plus className="h-4 w-4" />
              {createDesig.isPending ? 'Creating...' : 'Add Designation'}
            </button>
          </form>

          {desigsQuery.isLoading ? (
            <TableSkeleton rows={4} cols={3} />
          ) : desigsQuery.isError ? (
            <ErrorBanner message="Failed to load designations." onRetry={() => void desigsQuery.refetch()} />
          ) : (desigsQuery.data?.designations ?? []).length === 0 ? (
            <EmptyState
              title="No designations created yet"
              description="Add job titles such as Software Developer, HR Executive, or Payroll Specialist."
            />
          ) : (
            <div className="rounded-2xl border bg-[var(--bg-surface)] overflow-hidden">
              <table className="w-full text-sm">
                <thead className="bg-[var(--bg-elevated)] text-left text-xs uppercase text-[var(--text-secondary)]">
                  <tr>
                    <th className="px-4 py-3">Title</th>
                    <th className="px-4 py-3">Level</th>
                    <th className="px-4 py-3">Employees</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {(desigsQuery.data?.designations ?? []).map((dg) => (
                    <tr key={dg.id} className="hover:bg-[var(--bg-elevated)]/60">
                      <td className="px-4 py-3 font-medium">{dg.title}</td>
                      <td className="px-4 py-3">L{dg.level}</td>
                      <td className="px-4 py-3">{dg._count.employees}</td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => archiveDesig.mutate(dg.id)}
                          className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Archive
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
