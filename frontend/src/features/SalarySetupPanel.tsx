'use client';

import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, Edit2, Eye, Layers, Plus, Trash2, UserCheck, X } from 'lucide-react';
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

interface SalaryComponentItem {
  id: string;
  name: string;
  code: string;
  componentType: 'EARNING' | 'DEDUCTION';
  calcMode: 'FIXED' | 'PERCENT_OF_BASIC' | 'PERCENT_OF_GROSS' | 'PAYROLL_RULE';
  calcBase?: string | null;
  defaultValue: number;
  description?: string | null;
  frequency: string;
  isProratable: boolean;
  effectiveFrom?: string | null;
  isActive: boolean;
  _count?: { structureItems: number };
}

interface SalaryStructureItem {
  id: string;
  name: string;
  code?: string | null;
  description?: string | null;
  currency: string;
  payFrequency: string;
  version: number;
  effectiveFrom: string;
  prorationMethod: string;
  isActive: boolean;
  items: Array<{
    id: string;
    salaryComponentId: string;
    amountOrPercent: number;
    salaryComponent: SalaryComponentItem;
  }>;
  _count?: { employeeSalaries: number };
}

interface AssignmentItem {
  id: string;
  employeeId: string;
  salaryStructureId: string;
  monthlyCtc: number;
  effectiveFrom: string;
  effectiveTo?: string | null;
  revisionReason?: string | null;
  isActive: boolean;
  employee: {
    id: string;
    fullName: string;
    employeeCode: string;
    department?: { name: string } | null;
    designation?: { title: string } | null;
  };
  salaryStructure: SalaryStructureItem;
}

export function SalarySetupPanel({ initialTab = 'components' }: { initialTab?: 'components' | 'structures' | 'assignments' }) {
  const qc = useQueryClient();
  const [tab, setTab] = useState<'components' | 'structures' | 'assignments'>(initialTab);

  // Component state
  const [compForm, setCompForm] = useState({
    name: '',
    code: '',
    componentType: 'EARNING' as 'EARNING' | 'DEDUCTION',
    calcMode: 'FIXED' as 'FIXED' | 'PERCENT_OF_BASIC' | 'PERCENT_OF_GROSS' | 'PAYROLL_RULE',
    calcBase: 'BASIC',
    defaultValue: 0,
    description: '',
    frequency: 'RECURRING',
    isProratable: true,
    effectiveFrom: new Date().toISOString().slice(0, 10),
  });
  const [editingComp, setEditingComp] = useState<SalaryComponentItem | null>(null);
  const [deletingComp, setDeletingComp] = useState<SalaryComponentItem | null>(null);

  // Structure state
  const [structForm, setStructForm] = useState({
    name: '',
    code: '',
    description: '',
    currency: 'INR',
    payFrequency: 'MONTHLY',
    effectiveFrom: new Date().toISOString().slice(0, 10),
    prorationMethod: 'CALENDAR_DAYS',
    overtimeRule: 'Approved hours × hourly rate',
  });
  const [structRows, setStructRows] = useState<Array<{ salaryComponentId: string; amountOrPercent: number }>>([]);
  const [viewingStruct, setViewingStruct] = useState<SalaryStructureItem | null>(null);
  const [deletingStruct, setDeletingStruct] = useState<SalaryStructureItem | null>(null);

  // Assignment state
  const [assignForm, setAssignForm] = useState({
    employeeId: '',
    salaryStructureId: '',
    effectiveFrom: new Date().toISOString().slice(0, 10),
    revisionReason: '',
  });
  const [assignOverrides, setAssignOverrides] = useState<Record<string, number>>({});
  const [viewingAssign, setViewingAssign] = useState<AssignmentItem | null>(null);
  const [deletingAssign, setDeletingAssign] = useState<AssignmentItem | null>(null);

  const compsQuery = useQuery({
    queryKey: ['salary-components'],
    queryFn: () => apiRequest<{ components: SalaryComponentItem[] }>('/payroll/components'),
  });
  const structsQuery = useQuery({
    queryKey: ['salary-structures'],
    queryFn: () => apiRequest<{ structures: SalaryStructureItem[] }>('/payroll/structures'),
  });
  const assignQuery = useQuery({
    queryKey: ['salary-assignments'],
    queryFn: () => apiRequest<{ assignments: AssignmentItem[] }>('/payroll/assignments'),
  });
  const empsQuery = useQuery({
    queryKey: ['employees-select'],
    queryFn: () =>
      apiRequest<{
        employees: Array<{
          id: string;
          fullName: string;
          employeeCode: string;
          department?: { name: string } | null;
          designation?: { title: string } | null;
        }>;
      }>('/employees?pageSize=100'),
  });

  const components = compsQuery.data?.components ?? [];
  const structures = structsQuery.data?.structures ?? [];
  const assignments = assignQuery.data?.assignments ?? [];
  const employees = empsQuery.data?.employees ?? [];

  const liveSummary = useMemo(() => {
    const map = new Map(components.map((c) => [c.id, c]));
    let basic = 0;
    for (const r of structRows) {
      const c = map.get(r.salaryComponentId);
      if (c?.code === 'BASIC') basic = Number(r.amountOrPercent || 0);
    }
    let gross = 0;
    let deductions = 0;
    const rows = structRows.map((r) => {
      const c = map.get(r.salaryComponentId);
      let monthly = Number(r.amountOrPercent || 0);
      if (c?.calcMode === 'PERCENT_OF_BASIC') monthly = (basic * monthly) / 100;
      if (c?.componentType === 'EARNING') gross += monthly;
      if (c?.componentType === 'DEDUCTION') deductions += monthly;
      return { ...r, comp: c, monthly };
    });
    return { rows, gross, deductions, net: Math.max(0, gross - deductions) };
  }, [structRows, components]);

  const selectedEmployee = useMemo(
    () => employees.find((e) => e.id === (assignForm.employeeId || employees[0]?.id)),
    [employees, assignForm.employeeId]
  );

  const selectedStructure = useMemo(
    () => structures.find((s) => s.id === (assignForm.salaryStructureId || structures[0]?.id)),
    [structures, assignForm.salaryStructureId]
  );

  const selectedStructurePreview = useMemo(() => {
    if (!selectedStructure) return { gross: 0, deductions: 0, net: 0 };
    const basicItem = selectedStructure.items.find((i) => i.salaryComponent.code === 'BASIC');
    const basic = basicItem ? Number(basicItem.amountOrPercent) : 0;
    let gross = 0;
    let deductions = 0;
    for (const i of selectedStructure.items) {
      let amt = Number(i.amountOrPercent);
      if (i.salaryComponent.calcMode === 'PERCENT_OF_BASIC') amt = (basic * amt) / 100;
      if (i.salaryComponent.componentType === 'EARNING') gross += amt;
      else deductions += amt;
    }
    return { gross, deductions, net: Math.max(0, gross - deductions) };
  }, [selectedStructure]);

  const createComp = useMutation({
    mutationFn: () =>
      apiRequest('/payroll/components', {
        method: 'POST',
        body: JSON.stringify({
          ...compForm,
          calcBase: compForm.calcMode.startsWith('PERCENT') ? compForm.calcBase : null,
        }),
      }),
    onSuccess: () => {
      notifySuccess('Salary component created');
      setCompForm((f) => ({ ...f, name: '', code: '', description: '', defaultValue: 0 }));
      void qc.invalidateQueries({ queryKey: ['salary-components'] });
    },
    onError: (err) => notifyError(err instanceof ApiError ? err.message : 'Unable to create component'),
  });

  const updateComp = useMutation({
    mutationFn: () =>
      apiRequest(`/payroll/components/${editingComp!.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: editingComp!.name,
          code: editingComp!.code,
          componentType: editingComp!.componentType,
          calcMode: editingComp!.calcMode,
          defaultValue: Number(editingComp!.defaultValue),
          description: editingComp!.description,
          isProratable: editingComp!.isProratable,
        }),
      }),
    onSuccess: () => {
      notifySuccess('Salary component updated');
      setEditingComp(null);
      void qc.invalidateQueries({ queryKey: ['salary-components'] });
    },
    onError: (err) => notifyError(err instanceof ApiError ? err.message : 'Unable to update component'),
  });

  const deleteComp = useMutation({
    mutationFn: (id: string) => apiRequest(`/payroll/components/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      notifySuccess('Salary component deleted');
      setDeletingComp(null);
      void qc.invalidateQueries({ queryKey: ['salary-components'] });
    },
    onError: (err) => notifyError(err instanceof ApiError ? err.message : 'Cannot delete component'),
  });

  const createStruct = useMutation({
    mutationFn: () =>
      apiRequest('/payroll/structures', {
        method: 'POST',
        body: JSON.stringify({
          ...structForm,
          items: structRows.map((r) => ({
            salaryComponentId: r.salaryComponentId,
            amountOrPercent: Number(r.amountOrPercent),
          })),
        }),
      }),
    onSuccess: () => {
      notifySuccess('Salary structure created');
      setStructForm((f) => ({ ...f, name: '', code: '', description: '' }));
      setStructRows([]);
      void qc.invalidateQueries({ queryKey: ['salary-structures'] });
    },
    onError: (err) => notifyError(err instanceof ApiError ? err.message : 'Unable to create structure'),
  });

  const deleteStruct = useMutation({
    mutationFn: (id: string) => apiRequest(`/payroll/structures/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      notifySuccess('Salary structure deleted');
      setDeletingStruct(null);
      void qc.invalidateQueries({ queryKey: ['salary-structures'] });
    },
    onError: (err) => notifyError(err instanceof ApiError ? err.message : 'Cannot delete structure'),
  });

  const assignSalary = useMutation({
    mutationFn: () => {
      const cleanOverrides = Object.fromEntries(
        Object.entries(assignOverrides).filter(([, v]) => Number.isFinite(v) && v >= 0)
      );
      return apiRequest('/payroll/structures/assign', {
        method: 'POST',
        body: JSON.stringify({
          employeeId: assignForm.employeeId || employees[0]?.id,
          salaryStructureId: assignForm.salaryStructureId || structures[0]?.id,
          effectiveFrom: assignForm.effectiveFrom,
          revisionReason: assignForm.revisionReason || undefined,
          overridesJson: Object.keys(cleanOverrides).length > 0 ? cleanOverrides : undefined,
        }),
      });
    },
    onSuccess: () => {
      notifySuccess('Salary structure assigned to employee');
      setAssignForm((f) => ({ ...f, revisionReason: '' }));
      setAssignOverrides({});
      void qc.invalidateQueries({ queryKey: ['salary-assignments'] });
      void qc.invalidateQueries({ queryKey: ['salary-structures'] });
      void qc.invalidateQueries({ queryKey: ['payroll-overview'] });
    },
    onError: (err) => notifyError(err instanceof ApiError ? err.message : 'Unable to assign salary structure'),
  });

  const deleteAssign = useMutation({
    mutationFn: (id: string) => apiRequest(`/payroll/assignments/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      notifySuccess('Salary assignment removed');
      setDeletingAssign(null);
      void qc.invalidateQueries({ queryKey: ['salary-assignments'] });
      void qc.invalidateQueries({ queryKey: ['salary-structures'] });
    },
    onError: (err) => notifyError(err instanceof ApiError ? err.message : 'Unable to remove assignment'),
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Compensation & Salary Configuration"
        subtitle="Define salary components, compose multi-component salary structures, and assign packages to employees."
      />

      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => setTab('components')} className={`rounded-xl px-4 py-2 text-xs font-semibold ${tab === 'components' ? 'btn-primary' : 'border bg-[var(--bg-surface)]'}`}>
          1. Salary Components
        </button>
        <button type="button" onClick={() => setTab('structures')} className={`rounded-xl px-4 py-2 text-xs font-semibold ${tab === 'structures' ? 'btn-primary' : 'border bg-[var(--bg-surface)]'}`}>
          2. Salary Structures
        </button>
        <button type="button" onClick={() => setTab('assignments')} className={`rounded-xl px-4 py-2 text-xs font-semibold ${tab === 'assignments' ? 'btn-primary' : 'border bg-[var(--bg-surface)]'}`}>
          3. Employee Salary Assignments
        </button>
      </div>

      {tab === 'components' && (
        <div className="space-y-6">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              createComp.mutate();
            }}
            className="rounded-2xl border bg-[var(--bg-surface)] p-6 space-y-4"
          >
            <h3 className="font-semibold flex items-center gap-2"><Layers className="h-4 w-4 text-blue-600" /> Create Salary Component</h3>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Component Name *</label>
                <input required placeholder="e.g. Basic Salary" value={compForm.name} onChange={(e) => setCompForm((f) => ({ ...f, name: e.target.value }))} className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Component Code *</label>
                <input required placeholder="e.g. BASIC" value={compForm.code} onChange={(e) => setCompForm((f) => ({ ...f, code: e.target.value.toUpperCase() }))} className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Component Type *</label>
                <select value={compForm.componentType} onChange={(e) => setCompForm((f) => ({ ...f, componentType: e.target.value as 'EARNING' | 'DEDUCTION' }))} className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm">
                  <option value="EARNING">Earning</option>
                  <option value="DEDUCTION">Deduction</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Calculation Method *</label>
                <select value={compForm.calcMode} onChange={(e) => setCompForm((f) => ({ ...f, calcMode: e.target.value as typeof compForm.calcMode }))} className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm">
                  <option value="FIXED">Fixed Monthly Amount (INR)</option>
                  <option value="PERCENT_OF_BASIC">Percentage of Basic</option>
                  <option value="PERCENT_OF_GROSS">Percentage of Gross</option>
                  <option value="PAYROLL_RULE">Payroll Rule (OT / LWP)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  {compForm.calcMode.startsWith('PERCENT') ? 'Percentage Rate (%) *' : 'Default Monthly Amount (INR) *'}
                </label>
                <input type="number" min={0} step="0.01" required value={compForm.defaultValue} onChange={(e) => setCompForm((f) => ({ ...f, defaultValue: Number(e.target.value) }))} className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Frequency</label>
                <select value={compForm.frequency} onChange={(e) => setCompForm((f) => ({ ...f, frequency: e.target.value }))} className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm">
                  <option value="RECURRING">Recurring</option>
                  <option value="ONE_TIME">One-Time</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Effective From</label>
                <input type="date" value={compForm.effectiveFrom} onChange={(e) => setCompForm((f) => ({ ...f, effectiveFrom: e.target.value }))} className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Description</label>
                <input placeholder="Synthetic demo component rule" value={compForm.description} onChange={(e) => setCompForm((f) => ({ ...f, description: e.target.value }))} className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm" />
              </div>
            </div>
            <label className="inline-flex items-center gap-2 text-xs">
              <input type="checkbox" checked={compForm.isProratable} onChange={(e) => setCompForm((f) => ({ ...f, isProratable: e.target.checked }))} />
              Proratable based on payable days
            </label>
            <div>
              <button type="submit" disabled={createComp.isPending} className="inline-flex items-center gap-2 rounded-xl btn-primary px-5 py-2 text-sm font-semibold disabled:opacity-60">
                <Plus className="h-4 w-4" />
                {createComp.isPending ? 'Creating...' : 'Add Component'}
              </button>
            </div>
          </form>

          {compsQuery.isLoading ? (
            <TableSkeleton rows={4} cols={6} />
          ) : components.length === 0 ? (
            <EmptyState title="No salary components" description="Create earnings and deductions above to build salary structures." />
          ) : (
            <div className="rounded-2xl border bg-[var(--bg-surface)] overflow-hidden">
              <table className="w-full text-sm">
                <thead className="bg-[var(--bg-elevated)] text-left text-xs uppercase text-[var(--text-secondary)]">
                  <tr>
                    <th className="px-4 py-3">Component</th>
                    <th className="px-4 py-3">Code</th>
                    <th className="px-4 py-3">Type</th>
                    <th className="px-4 py-3">Method</th>
                    <th className="px-4 py-3">Default Value</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {components.map((c) => (
                    <tr key={c.id}>
                      <td className="px-4 py-3 font-medium">{c.name}</td>
                      <td className="px-4 py-3 font-mono text-xs">{c.code}</td>
                      <td className="px-4 py-3"><StatusBadge status={c.componentType} /></td>
                      <td className="px-4 py-3 text-xs">{c.calcMode.replace(/_/g, ' ')}</td>
                      <td className="px-4 py-3 font-mono text-xs">
                        {c.calcMode.startsWith('PERCENT')
                          ? `${Number(c.defaultValue)}%`
                          : c.calcMode === 'PAYROLL_RULE'
                          ? 'Rule'
                          : `₹${Number(c.defaultValue).toLocaleString('en-IN')}`}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex justify-end gap-1.5">
                          <button type="button" onClick={() => setEditingComp(c)} className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs">
                            <Edit2 className="h-3 w-3" /> Edit
                          </button>
                          <button type="button" onClick={() => setDeletingComp(c)} className="inline-flex items-center gap-1 rounded-lg border border-rose-300 px-2.5 py-1 text-xs text-rose-600">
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

      {tab === 'structures' && (
        <div className="space-y-6">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (structRows.length === 0) {
                notifyError('Add at least one salary component row.');
                return;
              }
              createStruct.mutate();
            }}
            className="rounded-2xl border bg-[var(--bg-surface)] p-6 space-y-5"
          >
            <h3 className="font-semibold">Create Salary Structure</h3>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Structure Name *</label>
                <input required placeholder="e.g. Software Developer Standard" value={structForm.name} onChange={(e) => setStructForm((f) => ({ ...f, name: e.target.value }))} className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Structure Code *</label>
                <input required placeholder="e.g. SDE-STD" value={structForm.code} onChange={(e) => setStructForm((f) => ({ ...f, code: e.target.value.toUpperCase() }))} className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Effective From *</label>
                <input type="date" required value={structForm.effectiveFrom} onChange={(e) => setStructForm((f) => ({ ...f, effectiveFrom: e.target.value }))} className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Proration Method</label>
                <select value={structForm.prorationMethod} onChange={(e) => setStructForm((f) => ({ ...f, prorationMethod: e.target.value }))} className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm">
                  <option value="CALENDAR_DAYS">Calendar Days</option>
                  <option value="WORKING_DAYS">Scheduled Working Days</option>
                  <option value="FIXED_30">Fixed 30-Day Denominator</option>
                </select>
              </div>
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-semibold">Structure Components</h4>
                <button
                  type="button"
                  disabled={components.length === 0}
                  onClick={() => {
                    const first = components.find((c) => !structRows.some((r) => r.salaryComponentId === c.id)) || components[0];
                    if (first) {
                      setStructRows((rows) => [...rows, { salaryComponentId: first.id, amountOrPercent: Number(first.defaultValue) }]);
                    }
                  }}
                  className="inline-flex items-center gap-1 rounded-xl border px-3 py-1.5 text-xs font-semibold hover:bg-[var(--bg-muted)]"
                >
                  <Plus className="h-3.5 w-3.5" /> Add Component
                </button>
              </div>

              {structRows.map((row, idx) => {
                const comp = components.find((c) => c.id === row.salaryComponentId);
                return (
                  <div key={idx} className="grid gap-3 sm:grid-cols-5 items-end rounded-xl border p-3 bg-[var(--bg-canvas)]">
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] text-[var(--text-secondary)] mb-1">Component</label>
                      <select
                        value={row.salaryComponentId}
                        onChange={(e) => {
                          const c = components.find((x) => x.id === e.target.value);
                          const next = [...structRows];
                          next[idx] = { salaryComponentId: e.target.value, amountOrPercent: Number(c?.defaultValue ?? 0) };
                          setStructRows(next);
                        }}
                        className="w-full rounded-lg border bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs"
                      >
                        {components.map((c) => (
                          <option key={c.id} value={c.id}>{c.name} ({c.code} • {c.componentType})</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] text-[var(--text-secondary)] mb-1">
                        {comp?.calcMode.startsWith('PERCENT') ? 'Rate (%)' : 'Amount (INR)'}
                      </label>
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        value={row.amountOrPercent}
                        onChange={(e) => {
                          const next = [...structRows];
                          next[idx] = { ...next[idx], amountOrPercent: Number(e.target.value) };
                          setStructRows(next);
                        }}
                        className="w-full rounded-lg border bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs"
                      />
                    </div>
                    <div className="text-xs">
                      <span className="text-[var(--text-secondary)] block">Monthly</span>
                      <strong>₹{liveSummary.rows[idx]?.monthly.toLocaleString('en-IN')}</strong>
                    </div>
                    <div className="flex justify-end">
                      <button type="button" onClick={() => setStructRows((r) => r.filter((_, i) => i !== idx))} className="text-xs text-rose-600 hover:underline">
                        Remove
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="grid gap-3 sm:grid-cols-3 rounded-xl bg-[var(--bg-elevated)] p-4 text-sm">
              <div><span className="text-xs text-[var(--text-secondary)] block">Monthly Gross Earnings</span><strong>₹{liveSummary.gross.toLocaleString('en-IN')}</strong></div>
              <div><span className="text-xs text-[var(--text-secondary)] block">Monthly Deductions</span><strong className="text-rose-600">₹{liveSummary.deductions.toLocaleString('en-IN')}</strong></div>
              <div><span className="text-xs text-[var(--text-secondary)] block">Estimated Monthly Net</span><strong className="text-emerald-600">₹{liveSummary.net.toLocaleString('en-IN')}</strong></div>
            </div>

            <button type="submit" disabled={createStruct.isPending} className="rounded-xl btn-primary px-5 py-2 text-sm font-semibold">
              {createStruct.isPending ? 'Saving Structure...' : 'Save Salary Structure'}
            </button>
          </form>

          {structures.length > 0 && (
            <div className="rounded-2xl border bg-[var(--bg-surface)] overflow-hidden">
              <table className="w-full text-sm">
                <thead className="bg-[var(--bg-elevated)] text-left text-xs uppercase text-[var(--text-secondary)]">
                  <tr>
                    <th className="px-4 py-3">Structure</th>
                    <th className="px-4 py-3">Code</th>
                    <th className="px-4 py-3">Components</th>
                    <th className="px-4 py-3">Assigned</th>
                    <th className="px-4 py-3">Effective</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {structures.map((s) => (
                    <tr key={s.id}>
                      <td className="px-4 py-3 font-medium">{s.name} (v{s.version})</td>
                      <td className="px-4 py-3 font-mono text-xs">{s.code || '—'}</td>
                      <td className="px-4 py-3 text-xs">{s.items.length} components</td>
                      <td className="px-4 py-3 text-xs">{s._count?.employeeSalaries ?? 0} employee(s)</td>
                      <td className="px-4 py-3 text-xs">{s.effectiveFrom.slice(0, 10)}</td>
                      <td className="px-4 py-3">
                        <div className="flex justify-end gap-1.5">
                          <button type="button" onClick={() => setViewingStruct(s)} className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs">
                            <Eye className="h-3 w-3" /> View
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setStructForm((f) => ({
                                ...f,
                                name: `${s.name} Copy`,
                                code: `${s.code || 'STR'}-V${s.version + 1}`,
                              }));
                              setStructRows(
                                s.items.map((i) => ({
                                  salaryComponentId: i.salaryComponentId,
                                  amountOrPercent: Number(i.amountOrPercent),
                                }))
                              );
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs"
                          >
                            <Copy className="h-3 w-3" /> Duplicate
                          </button>
                          <button type="button" onClick={() => setDeletingStruct(s)} className="inline-flex items-center gap-1 rounded-lg border border-rose-300 px-2.5 py-1 text-xs text-rose-600">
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

      {tab === 'assignments' && (
        <div className="space-y-6">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              assignSalary.mutate();
            }}
            className="rounded-2xl border bg-[var(--bg-surface)] p-6 space-y-4"
          >
            <h3 className="font-semibold flex items-center gap-2"><UserCheck className="h-4 w-4 text-emerald-600" /> Assign Salary Structure to Employee</h3>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Employee *</label>
                <select value={assignForm.employeeId || employees[0]?.id || ''} onChange={(e) => setAssignForm((f) => ({ ...f, employeeId: e.target.value }))} className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm">
                  {employees.map((e) => (
                    <option key={e.id} value={e.id}>{e.fullName} ({e.employeeCode})</option>
                  ))}
                </select>
                {selectedEmployee && (
                  <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
                    {selectedEmployee.department?.name || 'No Dept'} • {selectedEmployee.designation?.title || 'No Designation'}
                  </p>
                )}
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Salary Structure *</label>
                <select value={assignForm.salaryStructureId || structures[0]?.id || ''} onChange={(e) => setAssignForm((f) => ({ ...f, salaryStructureId: e.target.value }))} className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm">
                  {structures.map((s) => (
                    <option key={s.id} value={s.id}>{s.name} (v{s.version})</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Effective From *</label>
                <input type="date" required value={assignForm.effectiveFrom} onChange={(e) => setAssignForm((f) => ({ ...f, effectiveFrom: e.target.value }))} className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm" />
              </div>
            </div>

            {selectedStructure && (
              <div className="space-y-3">
                <div className="grid gap-3 sm:grid-cols-3 rounded-xl bg-[var(--bg-elevated)] p-4 text-sm">
                  <div><span className="text-xs text-[var(--text-secondary)] block">Monthly Gross</span><strong>₹{selectedStructurePreview.gross.toLocaleString('en-IN')}</strong></div>
                  <div><span className="text-xs text-[var(--text-secondary)] block">Deductions</span><strong className="text-rose-600">₹{selectedStructurePreview.deductions.toLocaleString('en-IN')}</strong></div>
                  <div><span className="text-xs text-[var(--text-secondary)] block">Estimated Net</span><strong className="text-emerald-600">₹{selectedStructurePreview.net.toLocaleString('en-IN')}</strong></div>
                </div>
                <div className="grid gap-2 sm:grid-cols-3">
                  {selectedStructure.items.map((item) => (
                    <div key={item.id} className="rounded-xl border p-2.5 bg-[var(--bg-canvas)]">
                      <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
                        {item.salaryComponent.code} Override (Default: {item.salaryComponent.calcMode.startsWith('PERCENT') ? `${item.amountOrPercent}%` : `₹${item.amountOrPercent}`})
                      </label>
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        placeholder={String(item.amountOrPercent)}
                        value={assignOverrides[item.salaryComponent.code] ?? ''}
                        onChange={(e) => {
                          const val = e.target.value;
                          setAssignOverrides((prev) => {
                            const next = { ...prev };
                            if (val === '') delete next[item.salaryComponent.code];
                            else next[item.salaryComponent.code] = Number(val);
                            return next;
                          });
                        }}
                        className="w-full rounded-lg border bg-[var(--bg-surface)] px-2 py-1 text-xs"
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}

            <button type="submit" disabled={assignSalary.isPending || structures.length === 0} className="rounded-xl btn-primary px-5 py-2 text-sm font-semibold disabled:opacity-60">
              {assignSalary.isPending ? 'Assigning...' : 'Assign Salary Structure'}
            </button>
          </form>

          {assignQuery.isLoading ? (
            <TableSkeleton rows={4} cols={5} />
          ) : assignments.length === 0 ? (
            <EmptyState title="No salary assignments" description="Assign a salary structure to an employee above." />
          ) : (
            <div className="rounded-2xl border bg-[var(--bg-surface)] overflow-hidden">
              <table className="w-full text-sm">
                <thead className="bg-[var(--bg-elevated)] text-left text-xs uppercase text-[var(--text-secondary)]">
                  <tr>
                    <th className="px-4 py-3">Employee</th>
                    <th className="px-4 py-3">Structure</th>
                    <th className="px-4 py-3">Monthly Gross</th>
                    <th className="px-4 py-3">Effective From</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {assignments.map((a) => (
                    <tr key={a.id}>
                      <td className="px-4 py-3">
                        <p className="font-medium">{a.employee.fullName}</p>
                        <p className="text-xs font-mono text-[var(--text-secondary)]">{a.employee.employeeCode}</p>
                      </td>
                      <td className="px-4 py-3">{a.salaryStructure.name}</td>
                      <td className="px-4 py-3 font-mono">₹{Number(a.monthlyCtc).toLocaleString('en-IN')}</td>
                      <td className="px-4 py-3 text-xs">{a.effectiveFrom.slice(0, 10)}</td>
                      <td className="px-4 py-3"><StatusBadge status={a.isActive && !a.effectiveTo ? 'ACTIVE' : 'HISTORICAL'} /></td>
                      <td className="px-4 py-3">
                        <div className="flex justify-end gap-1.5">
                          <button type="button" onClick={() => setViewingAssign(a)} className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs">
                            <Eye className="h-3 w-3" /> View
                          </button>
                          <button type="button" onClick={() => setDeletingAssign(a)} className="inline-flex items-center gap-1 rounded-lg border border-rose-300 px-2.5 py-1 text-xs text-rose-600">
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

      {editingComp && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form onSubmit={(e) => { e.preventDefault(); updateComp.mutate(); }} className="max-w-md w-full rounded-2xl border bg-[var(--bg-surface)] p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="font-bold">Edit Component — {editingComp.code}</h3>
              <button type="button" onClick={() => setEditingComp(null)}><X className="h-5 w-5" /></button>
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Name *</label>
              <input required value={editingComp.name} onChange={(e) => setEditingComp((c) => c ? { ...c, name: e.target.value } : null)} className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Default Value *</label>
              <input type="number" min={0} step="0.01" required value={editingComp.defaultValue} onChange={(e) => setEditingComp((c) => c ? { ...c, defaultValue: Number(e.target.value) } : null)} className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm" />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setEditingComp(null)} className="rounded-xl border px-4 py-2 text-sm">Cancel</button>
              <button type="submit" className="rounded-xl btn-primary px-4 py-2 text-sm font-semibold">Save</button>
            </div>
          </form>
        </div>
      )}

      {viewingStruct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="max-w-lg w-full rounded-2xl border bg-[var(--bg-surface)] p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="font-bold">{viewingStruct.name} (v{viewingStruct.version})</h3>
              <button type="button" onClick={() => setViewingStruct(null)}><X className="h-5 w-5" /></button>
            </div>
            <div className="divide-y text-sm">
              {viewingStruct.items.map((i) => (
                <div key={i.id} className="py-2 flex justify-between">
                  <span>{i.salaryComponent.name} ({i.salaryComponent.code})</span>
                  <span className="font-mono">
                    {i.salaryComponent.calcMode.startsWith('PERCENT') ? `${i.amountOrPercent}%` : `₹${Number(i.amountOrPercent).toLocaleString('en-IN')}`}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {viewingAssign && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="max-w-lg w-full rounded-2xl border bg-[var(--bg-surface)] p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="font-bold">Salary Breakdown — {viewingAssign.employee.fullName}</h3>
              <button type="button" onClick={() => setViewingAssign(null)}><X className="h-5 w-5" /></button>
            </div>
            <p className="text-xs text-[var(--text-secondary)]">
              Structure: {viewingAssign.salaryStructure.name} • Effective: {viewingAssign.effectiveFrom.slice(0, 10)} • Monthly Gross: ₹{Number(viewingAssign.monthlyCtc).toLocaleString('en-IN')}
            </p>
            <div className="divide-y text-sm">
              {viewingAssign.salaryStructure.items.map((i) => (
                <div key={i.id} className="py-2 flex justify-between">
                  <span>{i.salaryComponent.name} ({i.salaryComponent.componentType})</span>
                  <span className="font-mono">
                    {i.salaryComponent.calcMode.startsWith('PERCENT') ? `${i.amountOrPercent}%` : `₹${Number(i.amountOrPercent).toLocaleString('en-IN')}`}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {deletingComp && <ConfirmModal open={Boolean(deletingComp)} title={`Delete ${deletingComp.name}?`} description="Unused salary components can be safely deleted." confirmLabel="Delete" destructive onConfirm={() => deleteComp.mutate(deletingComp.id)} onCancel={() => setDeletingComp(null)} />}
      {deletingStruct && <ConfirmModal open={Boolean(deletingStruct)} title={`Delete ${deletingStruct.name}?`} description="Unassigned salary structures can be safely deleted." confirmLabel="Delete" destructive onConfirm={() => deleteStruct.mutate(deletingStruct.id)} onCancel={() => setDeletingStruct(null)} />}
      {deletingAssign && <ConfirmModal open={Boolean(deletingAssign)} title="Remove Salary Assignment?" description={`Remove salary structure assignment for ${deletingAssign.employee.fullName}?`} confirmLabel="Remove" destructive onConfirm={() => deleteAssign.mutate(deletingAssign.id)} onCancel={() => setDeletingAssign(null)} />}
    </div>
  );
}
