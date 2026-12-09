'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { notifyError, notifySuccess } from '@/lib/notify';
import { Calculator, CheckCircle, FileDown, Plus, Send } from 'lucide-react';
import { apiRequest, ApiError } from '@/lib/api';

interface PayrollRun {
  id: string;
  status: string;
  totalGross: string;
  totalDeductions: string;
  totalNet: string;
  employeeCount: number;
  exceptionCount: number;
  payrollPeriod: { year: number; month: number };
}

export function PayrollPanel({ canApprove = false }: { canApprove?: boolean }) {
  const qc = useQueryClient();
  const now = new Date();
  const [year, setYear] = useState(now.getUTCFullYear());
  const [month, setMonth] = useState(now.getUTCMonth() + 1);

  const { data, isLoading } = useQuery({
    queryKey: ['payroll-runs'],
    queryFn: () => apiRequest<{ runs: PayrollRun[] }>('/payroll/runs'),
  });

  const createRun = useMutation({
    mutationFn: () =>
      apiRequest('/payroll/runs', {
        method: 'POST',
        body: JSON.stringify({ year, month }),
      }),
    onSuccess: () => {
      notifySuccess('Payroll period initialized');
      void qc.invalidateQueries({ queryKey: ['payroll-runs'] });
    },
    onError: (err) => notifyError(err instanceof ApiError ? err.message : 'Failed to create run'),
  });

  const runAction = useMutation({
    mutationFn: ({ id, action, body }: { id: string; action: string; body?: object }) =>
      apiRequest<{ export?: { csvContent: string; exportReference: string } }>(
        `/payroll/runs/${id}/${action}`,
        {
          method: 'POST',
          body: body ? JSON.stringify(body) : undefined,
        }
      ),
    onSuccess: (res, vars) => {
      if (vars.action === 'export-bank-file' && res.export) {
        const blob = new Blob([res.export.csvContent], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${res.export.exportReference}.csv`;
        a.click();
        URL.revokeObjectURL(url);
        notifySuccess('Simulated bank-file CSV exported');
      } else {
        notifySuccess('Payroll status updated');
      }
      void qc.invalidateQueries({ queryKey: ['payroll-runs'] });
    },
    onError: (err) => notifyError(err instanceof ApiError ? err.message : 'Action failed'),
  });

  const runs = data?.runs ?? [];

  return (
    <div className="space-y-6">
      {!canApprove && (
        <div className="rounded-2xl border bg-[var(--bg-surface)] p-6 flex flex-wrap items-end gap-4">
          <div>
            <label className="block text-xs font-medium mb-1">Year</label>
            <input
              type="number"
              value={year}
              onChange={(e) => setYear(Number(e.target.value))}
              className="w-28 rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Month</label>
            <input
              type="number"
              min={1}
              max={12}
              value={month}
              onChange={(e) => setMonth(Number(e.target.value))}
              className="w-24 rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
            />
          </div>
          <button
            type="button"
            disabled={createRun.isPending}
            onClick={() => createRun.mutate()}
            className="inline-flex items-center gap-2 rounded-xl bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
          >
            <Plus className="h-4 w-4" />
            Create Payroll Period
          </button>
        </div>
      )}

      <div className="rounded-2xl border bg-[var(--bg-surface)] overflow-hidden">
        <div className="border-b px-6 py-4">
          <h3 className="font-semibold">Payroll Runs (Decimal Engine)</h3>
        </div>
        {isLoading ? (
          <div className="p-6 text-sm text-[var(--text-secondary)]">Loading payroll runs...</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-[var(--bg-muted)]/60 text-left text-xs uppercase text-[var(--text-secondary)]">
                <tr>
                  <th className="px-4 py-3">Period</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Employees</th>
                  <th className="px-4 py-3">Gross</th>
                  <th className="px-4 py-3">Net Payable</th>
                  <th className="px-4 py-3">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {runs.map((r) => (
                  <tr key={r.id}>
                    <td className="px-4 py-3 font-medium">
                      {r.payrollPeriod.year}-{String(r.payrollPeriod.month).padStart(2, '0')}
                    </td>
                    <td className="px-4 py-3">
                      <span className="rounded-full bg-[var(--bg-muted)] px-2.5 py-0.5 text-xs font-semibold">
                        {r.status}
                      </span>
                    </td>
                    <td className="px-4 py-3">{r.employeeCount}</td>
                    <td className="px-4 py-3">₹{r.totalGross}</td>
                    <td className="px-4 py-3 font-semibold text-teal-700 dark:text-teal-400">₹{r.totalNet}</td>
                    <td className="px-4 py-3 flex flex-wrap gap-2">
                      {!canApprove && ['DRAFT', 'FAILED', 'CALCULATED'].includes(r.status) && (
                        <button
                          type="button"
                          onClick={() => runAction.mutate({ id: r.id, action: 'calculate' })}
                          className="inline-flex items-center gap-1 rounded-lg bg-teal-700 px-2.5 py-1 text-xs font-semibold text-white"
                        >
                          <Calculator className="h-3.5 w-3.5" />
                          Calculate
                        </button>
                      )}
                      {!canApprove && r.status === 'CALCULATED' && (
                        <button
                          type="button"
                          onClick={() => runAction.mutate({ id: r.id, action: 'submit-review' })}
                          className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold"
                        >
                          <Send className="h-3.5 w-3.5" />
                          Submit for Approval
                        </button>
                      )}
                      {canApprove && r.status === 'UNDER_REVIEW' && (
                        <button
                          type="button"
                          onClick={() =>
                            runAction.mutate({ id: r.id, action: 'approve', body: { decision: 'APPROVED' } })
                          }
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white"
                        >
                          <CheckCircle className="h-3.5 w-3.5" />
                          Approve Run
                        </button>
                      )}
                      {!canApprove && r.status === 'APPROVED' && (
                        <button
                          type="button"
                          onClick={() => runAction.mutate({ id: r.id, action: 'publish' })}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white"
                        >
                          Publish Payslips
                        </button>
                      )}
                      {!canApprove && ['APPROVED', 'PUBLISHED', 'CLOSED'].includes(r.status) && (
                        <button
                          type="button"
                          onClick={() => runAction.mutate({ id: r.id, action: 'export-bank-file' })}
                          className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold"
                        >
                          <FileDown className="h-3.5 w-3.5" />
                          Sim Bank CSV
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
                {runs.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-4 py-6 text-center text-[var(--text-secondary)]">
                      No payroll runs created yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
