'use client';

import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Calculator,
  CalendarRange,
  CheckCircle2,
  Download,
  Eye,
  FileSpreadsheet,
  Plus,
  RefreshCw,
  Send,
  Trash2,
  Users,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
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

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

interface PayrollPeriodItem {
  id: string;
  name?: string | null;
  year: number;
  month: number;
  startDate: string;
  endDate: string;
  cutoffDate?: string | null;
  payDate?: string | null;
  prorationMethod: string;
  status: string;
  runs?: Array<{ id: string; status: string; totalGross: string; totalNet: string; exceptionCount: number }>;
}

interface PayrollRun {
  id: string;
  status: string;
  totalGross: string;
  totalDeductions: string;
  totalNet: string;
  employeeCount: number;
  exceptionCount: number;
  payrollPeriod: { id: string; name?: string | null; year: number; month: number; startDate: string; endDate: string };
  _count?: { entries: number; payslips: number; bankExports: number };
}

interface PayrollRunDetail extends PayrollRun {
  entries: Array<{
    id: string;
    eligibleDays: string;
    payableDays: string;
    unpaidLeaveDays: string;
    overtimeHours: string;
    grossEarnings: string;
    totalDeductions: string;
    netPayable: string;
    hasException: boolean;
    exceptionReason: string | null;
    employee: { id: string; employeeCode: string; fullName: string };
    components: Array<{ id: string; code: string; name: string; componentType: string; amount: string }>;
  }>;
  approvals?: Array<{
    id: string;
    decision: string;
    comment: string | null;
    decidedAt: string;
  }>;
  bankExports?: Array<{
    id: string;
    exportReference: string;
    recordCount: number;
    totalAmount: string;
    checksum: string;
    createdAt: string;
  }>;
}

interface PayrollOverviewData {
  totalEligibleEmployees: number;
  employeesWithSalary: number;
  employeesMissingSalary: number;
  estimatedMonthlyPayroll: number;
  currentPeriod: PayrollPeriodItem | null;
  latestRun: PayrollRun | null;
  pendingApprovals: number;
  unresolvedExceptions: number;
  publishedPayslips: number;
  recentRuns: PayrollRun[];
}

interface PayrollExceptionItem {
  id: string;
  employeeId: string;
  employeeName: string;
  employeeCode: string;
  type: string;
  severity: 'BLOCKING' | 'WARNING';
  description: string;
  recommendedAction: string;
  status: 'OPEN' | 'RESOLVED';
}

function getMonthRange(year: number, month: number) {
  const start = new Date(Date.UTC(year, month - 1, 1)).toISOString().slice(0, 10);
  const end = new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
  return { start, end };
}

export function PayrollPanel({
  canApprove = false,
  section = 'runs',
}: {
  canApprove?: boolean;
  section?: 'overview' | 'periods' | 'runs' | 'exceptions' | 'exports';
}) {
  const qc = useQueryClient();
  const now = new Date();
  const [year, setYear] = useState(now.getUTCFullYear());
  const [month, setMonth] = useState(now.getUTCMonth() + 1);
  const defaultRange = getMonthRange(year, month);

  const [periodForm, setPeriodForm] = useState({
    name: `${MONTHS[now.getUTCMonth()]} ${now.getUTCFullYear()}`,
    year: now.getUTCFullYear(),
    month: now.getUTCMonth() + 1,
    startDate: defaultRange.start,
    endDate: defaultRange.end,
    cutoffDate: '',
    payDate: '',
    prorationMethod: 'CALENDAR_DAYS',
    notes: '',
  });
  const [deletingPeriod, setDeletingPeriod] = useState<PayrollPeriodItem | null>(null);
  const [detailRunId, setDetailRunId] = useState<string | null>(null);
  const [selectedExportRunId, setSelectedExportRunId] = useState<string>('');
  const [rejectingRunId, setRejectingRunId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [approvingRun, setApprovingRun] = useState<PayrollRun | null>(null);
  const [publishingRun, setPublishingRun] = useState<PayrollRun | null>(null);

  const overviewQuery = useQuery({
    queryKey: ['payroll-overview'],
    enabled: section === 'overview',
    queryFn: () => apiRequest<PayrollOverviewData>('/payroll/overview'),
  });

  const periodsQuery = useQuery({
    queryKey: ['payroll-periods'],
    enabled: section === 'periods' || section === 'runs',
    queryFn: () => apiRequest<{ periods: PayrollPeriodItem[] }>('/payroll/periods'),
  });

  const runsQuery = useQuery({
    queryKey: ['payroll-runs'],
    queryFn: () => apiRequest<{ runs: PayrollRun[] }>('/payroll/runs'),
  });

  const exceptionsQuery = useQuery({
    queryKey: ['payroll-exceptions'],
    enabled: section === 'exceptions',
    queryFn: () => apiRequest<{ exceptions: PayrollExceptionItem[] }>('/payroll/exceptions'),
  });

  const runDetailQuery = useQuery({
    queryKey: ['payroll-run-detail', detailRunId],
    enabled: Boolean(detailRunId),
    queryFn: () => apiRequest<{ run: PayrollRunDetail }>(`/payroll/runs/${detailRunId}`),
  });

  const createPeriod = useMutation({
    mutationFn: () =>
      apiRequest('/payroll/periods', {
        method: 'POST',
        body: JSON.stringify({
          ...periodForm,
          cutoffDate: periodForm.cutoffDate || null,
          payDate: periodForm.payDate || null,
          notes: periodForm.notes || null,
        }),
      }),
    onSuccess: () => {
      notifySuccess('Payroll period saved');
      void qc.invalidateQueries({ queryKey: ['payroll-periods'] });
      void qc.invalidateQueries({ queryKey: ['payroll-overview'] });
    },
    onError: (err) => notifyError(err instanceof ApiError ? err.message : 'Unable to save period'),
  });

  const deletePeriod = useMutation({
    mutationFn: (id: string) => apiRequest(`/payroll/periods/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      notifySuccess('Draft payroll period deleted');
      setDeletingPeriod(null);
      void qc.invalidateQueries({ queryKey: ['payroll-periods'] });
    },
    onError: (err) => notifyError(err instanceof ApiError ? err.message : 'Cannot delete period'),
  });

  const createRun = useMutation({
    mutationFn: ({ y, m }: { y?: number; m?: number } = {}) =>
      apiRequest('/payroll/runs', {
        method: 'POST',
        body: JSON.stringify({
          year: y ?? year,
          month: m ?? month,
          idempotencyKey: `payroll-run-${y ?? year}-${m ?? month}-${Date.now()}`,
        }),
      }),
    onSuccess: () => {
      notifySuccess('Payroll run created');
      void qc.invalidateQueries({ queryKey: ['payroll-runs'] });
      void qc.invalidateQueries({ queryKey: ['payroll-periods'] });
      void qc.invalidateQueries({ queryKey: ['payroll-overview'] });
    },
    onError: (err) => notifyError(err instanceof ApiError ? err.message : 'Unable to create payroll run'),
  });

  const runAction = useMutation({
    mutationFn: ({
      id,
      action,
      reason,
    }: {
      id: string;
      action: 'calculate' | 'submit-review' | 'approve' | 'reject' | 'publish' | 'export-bank-file';
      reason?: string;
    }) => {
      if (action === 'approve') {
        return apiRequest<Record<string, unknown>>(`/payroll/runs/${id}/approve`, {
          method: 'POST',
          body: JSON.stringify({ decision: 'APPROVED' }),
        });
      }
      if (action === 'reject') {
        return apiRequest<Record<string, unknown>>(`/payroll/runs/${id}/approve`, {
          method: 'POST',
          body: JSON.stringify({ decision: 'REJECTED', comment: reason?.trim() || '' }),
        });
      }
      return apiRequest<Record<string, unknown>>(`/payroll/runs/${id}/${action}`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
    },
    onSuccess: (res, vars) => {
      if (vars.action === 'export-bank-file') {
        const exp = res.export as { csvContent?: string; exportReference?: string } | undefined;
        if (typeof exp?.csvContent === 'string') {
          const blob = new Blob([exp.csvContent], { type: 'text/csv;charset=utf-8' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `${exp.exportReference || `peoplecore-simulated-bank-export-${vars.id}`}.csv`;
          a.click();
          URL.revokeObjectURL(url);
          notifySuccess('Simulated bank export CSV downloaded');
        } else {
          notifyError('Bank export completed but no CSV content was returned');
        }
      } else if (vars.action === 'approve') {
        notifySuccess('Payroll run approved');
      } else if (vars.action === 'reject') {
        notifySuccess('Payroll run rejected and returned to DRAFT');
      } else if (vars.action === 'publish') {
        notifySuccess('Payslips published and attendance locked');
      } else if (vars.action === 'calculate') {
        notifySuccess('Payroll run calculated successfully');
      } else if (vars.action === 'submit-review') {
        notifySuccess('Payroll run submitted for approval');
      } else {
        notifySuccess('Payroll action completed');
      }
      setApprovingRun(null);
      setPublishingRun(null);
      setRejectingRunId(null);
      setRejectReason('');
      void qc.invalidateQueries({ queryKey: ['payroll-runs'] });
      void qc.invalidateQueries({ queryKey: ['payroll-run-detail'] });
      void qc.invalidateQueries({ queryKey: ['payroll-overview'] });
      void qc.invalidateQueries({ queryKey: ['payroll-exceptions'] });
      void qc.invalidateQueries({ queryKey: ['payslips'] });
    },
    onError: (err) => {
      setApprovingRun(null);
      setPublishingRun(null);
      notifyError(err instanceof ApiError ? err.message : 'Action failed');
    },
  });

  const runs = runsQuery.data?.runs ?? [];
  const periods = periodsQuery.data?.periods ?? [];
  const approvedRuns = useMemo(
    () => runs.filter((r) => r.status === 'APPROVED' || r.status === 'PUBLISHED' || r.status === 'CLOSED'),
    [runs]
  );

  // 1. OVERVIEW SECTION
  if (section === 'overview') {
    const ov = overviewQuery.data;
    const chartData = (ov?.recentRuns ?? []).map((r) => ({
      name: `${MONTHS[r.payrollPeriod.month - 1]?.slice(0, 3)} ${r.payrollPeriod.year}`,
      gross: Number(r.totalGross),
      net: Number(r.totalNet),
    }));

    return (
      <div className="space-y-6">
        <PageHeader
          title="Payroll Overview"
          subtitle="Real-time payroll readiness, monthly compensation totals, and processing status."
        />
        {overviewQuery.isLoading ? (
          <TableSkeleton rows={3} cols={4} />
        ) : overviewQuery.isError ? (
          <ErrorBanner message="Failed to load payroll overview." onRetry={() => void overviewQuery.refetch()} />
        ) : (
          <>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <StatCard label="Eligible Employees" value={ov?.totalEligibleEmployees ?? 0} subtext={`${ov?.employeesWithSalary ?? 0} assigned`} icon={Users} />
              <StatCard label="Missing Salary Config" value={ov?.employeesMissingSalary ?? 0} tone={ov?.employeesMissingSalary ? 'amber' : 'emerald'} icon={AlertTriangle} />
              <StatCard label="Estimated Monthly Gross" value={`₹${(ov?.estimatedMonthlyPayroll ?? 0).toLocaleString('en-IN')}`} tone="indigo" icon={Wallet} />
              <StatCard label="Published Payslips" value={ov?.publishedPayslips ?? 0} subtext={`${ov?.pendingApprovals ?? 0} pending approval`} tone="emerald" icon={CheckCircle2} />
            </div>

            <div className="grid gap-6 lg:grid-cols-2">
              <div className="rounded-2xl border bg-[var(--bg-surface)] p-6">
                <h3 className="font-semibold mb-4">Monthly Gross vs Net Payroll</h3>
                {chartData.length === 0 ? (
                  <EmptyState title="No calculated runs yet" description="Calculate a payroll run to view gross vs net trends." />
                ) : (
                  <div className="h-64">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={chartData}>
                        <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                        <XAxis dataKey="name" fontSize={12} />
                        <YAxis fontSize={12} />
                        <Tooltip />
                        <Bar dataKey="gross" name="Gross (INR)" fill="#2563EB" radius={[6, 6, 0, 0]} />
                        <Bar dataKey="net" name="Net (INR)" fill="#059669" radius={[6, 6, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>

              <div className="rounded-2xl border bg-[var(--bg-surface)] p-6 space-y-3">
                <h3 className="font-semibold">Recent Payroll Runs</h3>
                {(ov?.recentRuns ?? []).length === 0 ? (
                  <EmptyState title="No payroll runs" description="Create a payroll period and run to begin." />
                ) : (
                  <div className="divide-y">
                    {ov!.recentRuns.map((r) => (
                      <div key={r.id} className="py-3 flex items-center justify-between text-sm">
                        <div>
                          <p className="font-medium">{MONTHS[r.payrollPeriod.month - 1]} {r.payrollPeriod.year}</p>
                          <p className="text-xs text-[var(--text-secondary)]">{r.employeeCount} employees • Net ₹{Number(r.totalNet).toLocaleString('en-IN')}</p>
                        </div>
                        <StatusBadge status={r.status} />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </>
        )}
      </div>
    );
  }

  // 2. DEDICATED PAYROLL PERIODS SECTION
  if (section === 'periods') {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Payroll Periods"
          subtitle="Define monthly payroll calendars, attendance cutoff dates, payment dates, and proration rules."
        />
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createPeriod.mutate();
          }}
          className="rounded-2xl border bg-[var(--bg-surface)] p-6 space-y-4"
        >
          <h3 className="font-semibold flex items-center gap-2"><CalendarRange className="h-4 w-4 text-blue-600" /> Create / Update Payroll Period</h3>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Period Name *</label>
              <input required value={periodForm.name} onChange={(e) => setPeriodForm((f) => ({ ...f, name: e.target.value }))} placeholder="e.g. December 2026" className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Year *</label>
              <input
                type="number"
                required
                value={periodForm.year}
                onChange={(e) => {
                  const y = Number(e.target.value);
                  const r = getMonthRange(y, periodForm.month);
                  setPeriodForm((f) => ({ ...f, year: y, startDate: r.start, endDate: r.end, name: `${MONTHS[f.month - 1]} ${y}` }));
                }}
                className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Month *</label>
              <select
                value={periodForm.month}
                onChange={(e) => {
                  const m = Number(e.target.value);
                  const r = getMonthRange(periodForm.year, m);
                  setPeriodForm((f) => ({ ...f, month: m, startDate: r.start, endDate: r.end, name: `${MONTHS[m - 1]} ${f.year}` }));
                }}
                className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
              >
                {MONTHS.map((label, idx) => (
                  <option key={label} value={idx + 1}>{label}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Proration Method</label>
              <select value={periodForm.prorationMethod} onChange={(e) => setPeriodForm((f) => ({ ...f, prorationMethod: e.target.value }))} className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm">
                <option value="CALENDAR_DAYS">Calendar Days</option>
                <option value="WORKING_DAYS">Scheduled Working Days</option>
                <option value="FIXED_30">Fixed 30-Day Denominator</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Period Start Date *</label>
              <input type="date" required value={periodForm.startDate} onChange={(e) => setPeriodForm((f) => ({ ...f, startDate: e.target.value }))} className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Period End Date *</label>
              <input type="date" required value={periodForm.endDate} onChange={(e) => setPeriodForm((f) => ({ ...f, endDate: e.target.value }))} className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Attendance Cutoff Date</label>
              <input type="date" value={periodForm.cutoffDate} onChange={(e) => setPeriodForm((f) => ({ ...f, cutoffDate: e.target.value }))} className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Scheduled Pay Date</label>
              <input type="date" value={periodForm.payDate} onChange={(e) => setPeriodForm((f) => ({ ...f, payDate: e.target.value }))} className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm" />
            </div>
          </div>
          <button type="submit" disabled={createPeriod.isPending} className="inline-flex items-center gap-2 rounded-xl btn-primary px-5 py-2 text-sm font-semibold">
            <Plus className="h-4 w-4" /> Save Payroll Period
          </button>
        </form>

        {periodsQuery.isLoading ? (
          <TableSkeleton rows={4} cols={6} />
        ) : periods.length === 0 ? (
          <EmptyState title="No payroll periods configured" description="Create a payroll period above to schedule runs." />
        ) : (
          <div className="rounded-2xl border bg-[var(--bg-surface)] overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-[var(--bg-elevated)] text-left text-xs uppercase text-[var(--text-secondary)]">
                <tr>
                  <th className="px-4 py-3">Period Name</th>
                  <th className="px-4 py-3">Date Range</th>
                  <th className="px-4 py-3">Proration</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {periods.map((p) => (
                  <tr key={p.id}>
                    <td className="px-4 py-3 font-medium">{p.name || `${MONTHS[p.month - 1]} ${p.year}`}</td>
                    <td className="px-4 py-3 text-xs">{p.startDate.slice(0, 10)} → {p.endDate.slice(0, 10)}</td>
                    <td className="px-4 py-3 text-xs">{p.prorationMethod.replace(/_/g, ' ')}</td>
                    <td className="px-4 py-3"><StatusBadge status={p.status} /></td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setPeriodForm({
                              name: p.name || `${MONTHS[p.month - 1]} ${p.year}`,
                              year: p.year,
                              month: p.month,
                              startDate: p.startDate.slice(0, 10),
                              endDate: p.endDate.slice(0, 10),
                              cutoffDate: p.cutoffDate ? p.cutoffDate.slice(0, 10) : '',
                              payDate: p.payDate ? p.payDate.slice(0, 10) : '',
                              prorationMethod: p.prorationMethod || 'CALENDAR_DAYS',
                              notes: '',
                            });
                            notifySuccess('Loaded period into form for editing');
                          }}
                          className="rounded-lg border px-2.5 py-1 text-xs hover:bg-[var(--bg-muted)]"
                        >
                          Edit
                        </button>
                        {(!p.runs || p.runs.length === 0) ? (
                          <>
                            <button type="button" onClick={() => createRun.mutate({ y: p.year, m: p.month })} className="rounded-lg btn-primary px-2.5 py-1 text-xs">
                              Create Run
                            </button>
                            <button type="button" onClick={() => setDeletingPeriod(p)} className="inline-flex items-center gap-1 rounded-lg border border-rose-300 px-2.5 py-1 text-xs text-rose-600">
                              <Trash2 className="h-3 w-3" /> Delete
                            </button>
                          </>
                        ) : (
                          <span className="text-xs text-[var(--text-secondary)] self-center">
                            {p.runs.length} run(s)
                          </span>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {deletingPeriod && (
          <ConfirmModal
            open={Boolean(deletingPeriod)}
            title="Delete Draft Payroll Period?"
            description={`Delete ${deletingPeriod.name || `${deletingPeriod.year}-${deletingPeriod.month}`}?`}
            confirmLabel="Delete"
            destructive
            onConfirm={() => deletePeriod.mutate(deletingPeriod.id)}
            onCancel={() => setDeletingPeriod(null)}
          />
        )}
      </div>
    );
  }

  // 3. PAYROLL EXCEPTIONS SECTION
  if (section === 'exceptions') {
    const exceptions = exceptionsQuery.data?.exceptions ?? [];
    const blocking = exceptions.filter((e) => e.severity === 'BLOCKING').length;
    const warnings = exceptions.filter((e) => e.severity === 'WARNING').length;

    return (
      <div className="space-y-6">
        <PageHeader
          title="Payroll Exceptions"
          subtitle="Identify and resolve missing salary assignments, shift gaps, and pending attendance corrections."
          action={
            <button type="button" onClick={() => void exceptionsQuery.refetch()} className="inline-flex items-center gap-2 rounded-xl border bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-semibold">
              <RefreshCw className="h-3.5 w-3.5" /> Revalidate
            </button>
          }
        />

        <div className="grid gap-4 sm:grid-cols-3">
          <StatCard label="Total Exceptions" value={exceptions.length} icon={AlertTriangle} />
          <StatCard label="Blocking Exceptions" value={blocking} tone={blocking ? 'rose' : 'emerald'} icon={XCircle} />
          <StatCard label="Warnings" value={warnings} tone="amber" icon={AlertTriangle} />
        </div>

        {exceptionsQuery.isLoading ? (
          <TableSkeleton rows={4} cols={5} />
        ) : exceptions.length === 0 ? (
          <EmptyState title="No payroll exceptions detected" description="All active employees are ready for payroll processing." />
        ) : (
          <div className="rounded-2xl border bg-[var(--bg-surface)] overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-[var(--bg-elevated)] text-left text-xs uppercase text-[var(--text-secondary)]">
                <tr>
                  <th className="px-4 py-3">Employee</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Severity</th>
                  <th className="px-4 py-3">Description & Recommended Resolution</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {exceptions.map((ex) => (
                  <tr key={ex.id}>
                    <td className="px-4 py-3">
                      <p className="font-medium">{ex.employeeName}</p>
                      <p className="text-xs font-mono text-[var(--text-secondary)]">{ex.employeeCode}</p>
                    </td>
                    <td className="px-4 py-3 text-xs">{ex.type.replace(/_/g, ' ')}</td>
                    <td className="px-4 py-3"><StatusBadge status={ex.severity} /></td>
                    <td className="px-4 py-3">
                      <p className="text-xs font-medium">{ex.description}</p>
                      <p className="text-[11px] text-[var(--text-secondary)]">{ex.recommendedAction}</p>
                    </td>
                    <td className="px-4 py-3"><StatusBadge status={ex.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    );
  }

  // 4. SIMULATED BANK EXPORTS SECTION
  if (section === 'exports') {
    const activeExportRun = approvedRuns.find((r) => r.id === selectedExportRunId) || approvedRuns[0];
    return (
      <div className="space-y-6">
        <PageHeader
          title="Simulated Bank Exports"
          subtitle="Generate reconciled synthetic beneficiary CSV files for approved payroll runs. SIMULATION — NO REAL MONEY TRANSFER."
        />
        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs font-medium text-amber-800 dark:text-amber-200">
          SIMULATION — NO REAL MONEY TRANSFER. These exports contain synthetic beneficiary references for educational reconciliation only.
        </div>

        {approvedRuns.length === 0 ? (
          <EmptyState title="No approved payroll runs" description="Approve a calculated payroll run before generating a simulated bank export." />
        ) : (
          <div className="rounded-2xl border bg-[var(--bg-surface)] p-6 space-y-4">
            <div className="grid gap-4 sm:grid-cols-3 items-end">
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Approved Payroll Run</label>
                <select
                  value={activeExportRun?.id || ''}
                  onChange={(e) => setSelectedExportRunId(e.target.value)}
                  className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                >
                  {approvedRuns.map((r) => (
                    <option key={r.id} value={r.id}>
                      {MONTHS[r.payrollPeriod.month - 1]} {r.payrollPeriod.year} — ₹{Number(r.totalNet).toLocaleString('en-IN')} ({r.employeeCount} emp)
                    </option>
                  ))}
                </select>
              </div>
              <div className="text-sm">
                <span className="text-xs text-[var(--text-secondary)] block">Total Net Payable</span>
                <strong className="text-lg">₹{Number(activeExportRun?.totalNet ?? 0).toLocaleString('en-IN')}</strong>
              </div>
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={!activeExportRun || runAction.isPending}
                  onClick={() => activeExportRun && runAction.mutate({ id: activeExportRun.id, action: 'export-bank-file' })}
                  className="inline-flex items-center gap-2 rounded-xl btn-primary px-5 py-2.5 text-sm font-semibold disabled:opacity-60"
                >
                  <FileSpreadsheet className="h-4 w-4" />
                  {runAction.isPending && runAction.variables?.action === 'export-bank-file'
                    ? 'Generating CSV...'
                    : 'Generate & Download CSV'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // 5. PAYROLL RUNS (DEFAULT + COMPANY ADMIN APPROVALS)
  return (
    <div className="space-y-6">
      {!canApprove && (
        <div className="rounded-2xl border bg-[var(--bg-surface)] p-6 flex flex-wrap items-end gap-4">
          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Year *</label>
            <input
              type="number"
              value={year}
              onChange={(e) => setYear(Number(e.target.value))}
              className="w-28 rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Month *</label>
            <select
              value={month}
              onChange={(e) => setMonth(Number(e.target.value))}
              className="w-40 rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
            >
              {MONTHS.map((label, idx) => (
                <option key={label} value={idx + 1}>{label}</option>
              ))}
            </select>
          </div>
          <button
            type="button"
            disabled={createRun.isPending}
            onClick={() => createRun.mutate({})}
            className="inline-flex items-center gap-2 rounded-xl btn-primary px-4 py-2 text-sm font-semibold disabled:opacity-60"
          >
            <Plus className="h-4 w-4" />
            {createRun.isPending ? 'Creating...' : 'Create Payroll Run'}
          </button>
        </div>
      )}

      <div className="rounded-2xl border bg-[var(--bg-surface)] overflow-hidden">
        <div className="border-b px-6 py-4">
          <h3 className="font-semibold">{canApprove ? 'Payroll Approvals' : 'Payroll Runs'}</h3>
        </div>
        {runsQuery.isLoading ? (
          <TableSkeleton rows={4} cols={6} />
        ) : runs.length === 0 ? (
          <EmptyState title="No payroll runs" description="Create a payroll run above to calculate employee salaries." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-[var(--bg-elevated)] text-left text-xs uppercase text-[var(--text-secondary)]">
                <tr>
                  <th className="px-4 py-3">Period</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Employees</th>
                  <th className="px-4 py-3">Gross</th>
                  <th className="px-4 py-3">Net Payable</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {runs.map((r) => (
                  <tr key={r.id} className="hover:bg-[var(--bg-elevated)]/60">
                    <td className="px-4 py-3 font-medium">
                      {MONTHS[r.payrollPeriod.month - 1]} {r.payrollPeriod.year}
                    </td>
                    <td className="px-4 py-3"><StatusBadge status={r.status} /></td>
                    <td className="px-4 py-3">{r.employeeCount}</td>
                    <td className="px-4 py-3 font-mono">₹{Number(r.totalGross).toLocaleString('en-IN')}</td>
                    <td className="px-4 py-3 font-mono font-semibold">₹{Number(r.totalNet).toLocaleString('en-IN')}</td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => setDetailRunId(r.id)}
                          className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs hover:bg-[var(--bg-muted)]"
                        >
                          <Eye className="h-3.5 w-3.5" /> Details
                        </button>
                        {!canApprove && (r.status === 'DRAFT' || r.status === 'CALCULATED' || r.status === 'FAILED') && (
                          <button
                            type="button"
                            disabled={runAction.isPending}
                            onClick={() => runAction.mutate({ id: r.id, action: 'calculate' })}
                            className="inline-flex items-center gap-1 rounded-lg btn-primary px-2.5 py-1 text-xs font-medium disabled:opacity-60"
                          >
                            <Calculator className="h-3.5 w-3.5" />{' '}
                            {runAction.isPending && runAction.variables?.id === r.id && runAction.variables?.action === 'calculate'
                              ? 'Calculating...'
                              : r.status === 'CALCULATED'
                                ? 'Recalculate'
                                : 'Calculate'}
                          </button>
                        )}
                        {!canApprove && r.status === 'CALCULATED' && r.employeeCount > 0 && (
                          <button
                            type="button"
                            disabled={runAction.isPending}
                            onClick={() => runAction.mutate({ id: r.id, action: 'submit-review' })}
                            className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1 text-xs font-medium text-white disabled:opacity-60"
                          >
                            <Send className="h-3.5 w-3.5" />{' '}
                            {runAction.isPending && runAction.variables?.id === r.id && runAction.variables?.action === 'submit-review'
                              ? 'Submitting...'
                              : 'Submit'}
                          </button>
                        )}
                        {canApprove && r.status === 'UNDER_REVIEW' && (
                          <>
                            <button
                              type="button"
                              disabled={runAction.isPending}
                              onClick={() => setApprovingRun(r)}
                              className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-medium text-white disabled:opacity-60"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />{' '}
                              {runAction.isPending && runAction.variables?.id === r.id && runAction.variables?.action === 'approve'
                                ? 'Approving...'
                                : 'Approve'}
                            </button>
                            <button
                              type="button"
                              disabled={runAction.isPending}
                              onClick={() => setRejectingRunId(r.id)}
                              className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-2.5 py-1 text-xs font-medium text-white disabled:opacity-60"
                            >
                              <XCircle className="h-3.5 w-3.5" /> Reject
                            </button>
                          </>
                        )}
                        {!canApprove && r.status === 'APPROVED' && (
                          <button
                            type="button"
                            disabled={runAction.isPending}
                            onClick={() => setPublishingRun(r)}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-medium text-white disabled:opacity-60"
                          >
                            {runAction.isPending && runAction.variables?.id === r.id && runAction.variables?.action === 'publish'
                              ? 'Publishing...'
                              : 'Publish Payslips'}
                          </button>
                        )}
                        {!canApprove && (r.status === 'APPROVED' || r.status === 'PUBLISHED' || r.status === 'CLOSED') && (
                          <button
                            type="button"
                            disabled={runAction.isPending}
                            onClick={() => runAction.mutate({ id: r.id, action: 'export-bank-file' })}
                            className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs hover:bg-[var(--bg-muted)] disabled:opacity-60"
                          >
                            <Download className="h-3.5 w-3.5" />{' '}
                            {runAction.isPending && runAction.variables?.id === r.id && runAction.variables?.action === 'export-bank-file'
                              ? 'Exporting...'
                              : 'Simulated Bank CSV'}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Employee-wise Payroll Breakdown Modal */}
      {detailRunId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="max-w-4xl w-full max-h-[88vh] overflow-y-auto rounded-2xl border bg-[var(--bg-surface)] p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-lg">Employee-Wise Payroll Breakdown</h3>
              <button type="button" onClick={() => setDetailRunId(null)}><X className="h-5 w-5" /></button>
            </div>
            {runDetailQuery.isLoading ? (
              <TableSkeleton rows={4} cols={6} />
            ) : runDetailQuery.data?.run ? (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-[var(--bg-elevated)] text-left uppercase text-[var(--text-secondary)]">
                    <tr>
                      <th className="px-3 py-2">Employee</th>
                      <th className="px-3 py-2">Eligible / Payable</th>
                      <th className="px-3 py-2">Unpaid Leave</th>
                      <th className="px-3 py-2">Gross</th>
                      <th className="px-3 py-2">Deductions</th>
                      <th className="px-3 py-2">Net Payable</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {runDetailQuery.data.run.entries.map((e) => (
                      <tr key={e.id}>
                        <td className="px-3 py-2">
                          <p className="font-semibold">{e.employee.fullName}</p>
                          <p className="font-mono text-[var(--text-secondary)]">{e.employee.employeeCode}</p>
                          {e.hasException && (
                            <p className="mt-0.5 text-[11px] font-medium text-rose-600">
                              Exception: {e.exceptionReason || 'Review required'}
                            </p>
                          )}
                        </td>
                        <td className="px-3 py-2">{e.eligibleDays} / {e.payableDays} days</td>
                        <td className="px-3 py-2">{e.unpaidLeaveDays} days</td>
                        <td className="px-3 py-2 font-mono">₹{Number(e.grossEarnings).toLocaleString('en-IN')}</td>
                        <td className="px-3 py-2 font-mono text-rose-600">₹{Number(e.totalDeductions).toLocaleString('en-IN')}</td>
                        <td className="px-3 py-2 font-mono font-semibold text-emerald-600">₹{Number(e.netPayable).toLocaleString('en-IN')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {(runDetailQuery.data.run.approvals?.length ?? 0) > 0 && (
                  <div className="mt-4 border-t pt-3 space-y-1.5">
                    <h4 className="text-xs font-semibold uppercase text-[var(--text-secondary)]">Approval &amp; Review History</h4>
                    {runDetailQuery.data.run.approvals!.map((a) => (
                      <div key={a.id} className="flex items-center justify-between text-xs rounded-lg bg-[var(--bg-elevated)] px-3 py-2">
                        <div className="flex items-center gap-2">
                          <StatusBadge status={a.decision} />
                          {a.comment && <span className="text-[var(--text-secondary)]">{a.comment}</span>}
                        </div>
                        <span className="text-[11px] text-[var(--text-secondary)]">
                          {new Date(a.decidedAt).toLocaleString('en-IN')}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : null}
          </div>
        </div>
      )}

      {approvingRun && (
        <ConfirmModal
          open={Boolean(approvingRun)}
          title="Approve Payroll Run?"
          description={`Approve ${MONTHS[approvingRun.payrollPeriod.month - 1]} ${approvingRun.payrollPeriod.year} payroll for ${approvingRun.employeeCount} employee(s) with total net payable ₹${Number(approvingRun.totalNet).toLocaleString('en-IN')}?`}
          confirmLabel={runAction.isPending ? 'Approving...' : 'Confirm Approve'}
          loading={runAction.isPending}
          onConfirm={() => runAction.mutate({ id: approvingRun.id, action: 'approve' })}
          onCancel={() => !runAction.isPending && setApprovingRun(null)}
        />
      )}

      {publishingRun && (
        <ConfirmModal
          open={Boolean(publishingRun)}
          title="Publish Payslips?"
          description={`Publish payslips for ${MONTHS[publishingRun.payrollPeriod.month - 1]} ${publishingRun.payrollPeriod.year} (${publishingRun.employeeCount} employee(s)) and lock period attendance records?`}
          confirmLabel={runAction.isPending ? 'Publishing...' : 'Publish Payslips'}
          loading={runAction.isPending}
          onConfirm={() => runAction.mutate({ id: publishingRun.id, action: 'publish' })}
          onCancel={() => !runAction.isPending && setPublishingRun(null)}
        />
      )}

      {rejectingRunId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (rejectReason.trim().length < 5) {
                notifyError('Please provide a rejection reason of at least 5 characters.');
                return;
              }
              runAction.mutate({ id: rejectingRunId, action: 'reject', reason: rejectReason.trim() });
            }}
            className="max-w-md w-full rounded-2xl border bg-[var(--bg-surface)] p-6 space-y-4 shadow-2xl"
          >
            <h3 className="font-bold">Reject Payroll Run</h3>
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                Rejection Reason *
              </label>
              <textarea
                required
                minLength={5}
                maxLength={500}
                rows={3}
                placeholder="Explain why this payroll run is being returned to DRAFT..."
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={runAction.isPending}
                onClick={() => {
                  setRejectingRunId(null);
                  setRejectReason('');
                }}
                className="rounded-xl border px-4 py-2 text-sm disabled:opacity-60"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={runAction.isPending || rejectReason.trim().length < 5}
                className="rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
              >
                {runAction.isPending ? 'Rejecting...' : 'Confirm Reject'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
