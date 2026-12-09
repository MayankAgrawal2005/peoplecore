'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Layers, Plus, UserCheck } from 'lucide-react';
import { apiRequest, ApiError } from '@/lib/api';
import { notifyError, notifySuccess } from '@/lib/notify';
import { EmptyState, PageHeader, StatusBadge, TableSkeleton } from '@/components/ui/DesignSystem';

interface SalaryComponent {
  id: string;
  name: string;
  code: string;
  componentType: string;
  calcMode: string;
  defaultValue: string;
}

interface SalaryStructure {
  id: string;
  name: string;
  version: number;
  effectiveFrom: string;
  items: Array<{ id: string; amountOrPercent: string; salaryComponent: SalaryComponent }>;
}

export function SalarySetupPanel() {
  const qc = useQueryClient();
  const [compForm, setCompForm] = useState({
    name: '',
    code: '',
    componentType: 'EARNING',
    calcMode: 'PERCENT_OF_BASIC',
    defaultValue: 10,
  });
  const [assignForm, setAssignForm] = useState({
    employeeId: '',
    salaryStructureId: '',
    monthlyCtc: 75000,
    effectiveFrom: new Date().toISOString().slice(0, 10),
  });

  const compsQuery = useQuery({
    queryKey: ['salary-components'],
    queryFn: () => apiRequest<{ components: SalaryComponent[] }>('/payroll/components'),
  });
  const structsQuery = useQuery({
    queryKey: ['salary-structures'],
    queryFn: () => apiRequest<{ structures: SalaryStructure[] }>('/payroll/structures'),
  });
  const empQuery = useQuery({
    queryKey: ['employees-select'],
    queryFn: () => apiRequest<{ employees: Array<{ id: string; fullName: string; employeeCode: string }> }>('/employees?pageSize=50'),
  });

  const createComp = useMutation({
    mutationFn: () => apiRequest('/payroll/components', { method: 'POST', body: JSON.stringify(compForm) }),
    onSuccess: () => {
      notifySuccess('Salary component created');
      setCompForm((f) => ({ ...f, name: '', code: '' }));
      void qc.invalidateQueries({ queryKey: ['salary-components'] });
    },
    onError: (err) => notifyError(err instanceof ApiError ? err.message : 'Unable to create component'),
  });

  const assignSalary = useMutation({
    mutationFn: () =>
      apiRequest('/payroll/structures/assign', {
        method: 'POST',
        body: JSON.stringify({
          employeeId: assignForm.employeeId || empQuery.data?.employees[0]?.id,
          salaryStructureId: assignForm.salaryStructureId || structsQuery.data?.structures[0]?.id,
          monthlyCtc: assignForm.monthlyCtc,
          effectiveFrom: assignForm.effectiveFrom,
        }),
      }),
    onSuccess: () => {
      notifySuccess('Salary structure assigned to employee');
    },
    onError: (err) => notifyError(err instanceof ApiError ? err.message : 'Unable to assign salary structure'),
  });

  const components = compsQuery.data?.components ?? [];
  const structures = structsQuery.data?.structures ?? [];
  const employees = empQuery.data?.employees ?? [];

  return (
    <div className="space-y-8">
      <PageHeader
        title="Salary Components & Structures"
        subtitle="Configure earnings, demo deductions, and effective-dated employee compensation assignments."
      />

      <div className="grid gap-6 lg:grid-cols-2">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createComp.mutate();
          }}
          className="rounded-2xl border bg-[var(--bg-surface)] p-5 space-y-3"
        >
          <div className="flex items-center gap-2 font-semibold">
            <Layers className="h-4 w-4 text-blue-600" />
            <h3>Create Salary Component</h3>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Component Name *</label>
              <input
                required
                placeholder="e.g. Travel Allowance"
                value={compForm.name}
                onChange={(e) => setCompForm((f) => ({ ...f, name: e.target.value }))}
                className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Component Code *</label>
              <input
                required
                placeholder="e.g. TA"
                value={compForm.code}
                onChange={(e) => setCompForm((f) => ({ ...f, code: e.target.value.toUpperCase() }))}
                className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Type *</label>
              <select
                value={compForm.componentType}
                onChange={(e) => setCompForm((f) => ({ ...f, componentType: e.target.value }))}
                className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
              >
                <option value="EARNING">Earning</option>
                <option value="DEDUCTION">Deduction</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Calculation Mode *</label>
              <select
                value={compForm.calcMode}
                onChange={(e) => setCompForm((f) => ({ ...f, calcMode: e.target.value }))}
                className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
              >
                <option value="FIXED">Fixed Amount</option>
                <option value="PERCENT_OF_BASIC">% of Basic</option>
                <option value="PERCENT_OF_GROSS">% of Gross</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Default Value *</label>
              <input
                type="number"
                min={0}
                required
                value={compForm.defaultValue}
                onChange={(e) => setCompForm((f) => ({ ...f, defaultValue: Number(e.target.value) }))}
                className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
              />
            </div>
          </div>
          <button type="submit" disabled={createComp.isPending} className="rounded-xl btn-primary px-4 py-2 text-sm font-semibold">
            <Plus className="inline h-4 w-4 mr-1" />
            Add Component
          </button>
        </form>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            assignSalary.mutate();
          }}
          className="rounded-2xl border bg-[var(--bg-surface)] p-5 space-y-3"
        >
          <div className="flex items-center gap-2 font-semibold">
            <UserCheck className="h-4 w-4 text-emerald-600" />
            <h3>Assign Salary Structure to Employee</h3>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Employee *</label>
              <select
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
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Salary Structure *</label>
              <select
                value={assignForm.salaryStructureId || structures[0]?.id || ''}
                onChange={(e) => setAssignForm((f) => ({ ...f, salaryStructureId: e.target.value }))}
                className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
              >
                {structures.map((s) => (
                  <option key={s.id} value={s.id}>{s.name} (v{s.version})</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Monthly CTC (INR) *</label>
              <input
                type="number"
                min={1000}
                required
                value={assignForm.monthlyCtc}
                onChange={(e) => setAssignForm((f) => ({ ...f, monthlyCtc: Number(e.target.value) }))}
                placeholder="e.g. 50000"
                className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Effective From *</label>
              <input
                type="date"
                required
                value={assignForm.effectiveFrom}
                onChange={(e) => setAssignForm((f) => ({ ...f, effectiveFrom: e.target.value }))}
                className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
              />
            </div>
          </div>
          <button type="submit" disabled={assignSalary.isPending} className="rounded-xl btn-primary px-4 py-2 text-sm font-semibold">
            Assign Structure
          </button>
        </form>
      </div>

      {compsQuery.isLoading ? (
        <TableSkeleton rows={4} cols={4} />
      ) : components.length === 0 ? (
        <EmptyState title="No salary components" description="Add earnings and deductions to build salary structures." />
      ) : (
        <div className="rounded-2xl border bg-[var(--bg-surface)] overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-[var(--bg-elevated)] text-left text-xs uppercase text-[var(--text-secondary)]">
              <tr>
                <th className="px-4 py-3">Component</th>
                <th className="px-4 py-3">Code</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Calculation Mode</th>
                <th className="px-4 py-3">Default Value</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {components.map((c) => (
                <tr key={c.id}>
                  <td className="px-4 py-3 font-medium">{c.name}</td>
                  <td className="px-4 py-3 font-mono text-xs">{c.code}</td>
                  <td className="px-4 py-3"><StatusBadge status={c.componentType} /></td>
                  <td className="px-4 py-3">{c.calcMode.replace(/_/g, ' ')}</td>
                  <td className="px-4 py-3">{c.defaultValue}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
