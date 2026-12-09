'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Calendar, Clock, Plus, ShieldCheck, Trash2 } from 'lucide-react';
import { apiRequest, ApiError } from '@/lib/api';
import { notifyError, notifySuccess } from '@/lib/notify';
import { EmptyState, ErrorBanner, PageHeader, StatusBadge, TableSkeleton } from '@/components/ui/DesignSystem';

interface Shift {
  id: string;
  name: string;
  code: string;
  shiftType: string;
  startTimeMinutes: number;
  endTimeMinutes: number;
  graceMinutes: number;
  isOvernight: boolean;
}

interface Holiday {
  id: string;
  name: string;
  date: string;
  isOptional: boolean;
}

interface LeaveType {
  id: string;
  name: string;
  code: string;
  isPaid: boolean;
  allowHalfDay: boolean;
  policies: Array<{ annualEntitlement: string; maxCarryForward: string; requireHrApproval: boolean }>;
}

function fmtMinutes(m: number): string {
  const h = String(Math.floor(m / 60)).padStart(2, '0');
  const min = String(m % 60).padStart(2, '0');
  return `${h}:${min}`;
}

export function ShiftsHolidaysPanel() {
  const qc = useQueryClient();
  const [shiftForm, setShiftForm] = useState({
    name: '',
    code: '',
    shiftType: 'DAY',
    startHour: 9,
    startMin: 30,
    endHour: 18,
    endMin: 30,
    graceMinutes: 15,
    isOvernight: false,
  });
  const [holidayForm, setHolidayForm] = useState({ name: '', date: '', isOptional: false });
  const [policyForm, setPolicyForm] = useState({
    name: '',
    code: '',
    isPaid: true,
    allowHalfDay: true,
    annualEntitlement: 12,
    maxCarryForward: 5,
    requireHrApproval: false,
  });

  const shiftsQuery = useQuery({
    queryKey: ['org-shifts'],
    queryFn: () => apiRequest<{ shifts: Shift[] }>('/attendance/shifts'),
  });
  const holidaysQuery = useQuery({
    queryKey: ['org-holidays'],
    queryFn: () => apiRequest<{ holidays: Holiday[] }>('/org/holidays'),
  });
  const leaveQuery = useQuery({
    queryKey: ['leave-types'],
    queryFn: () => apiRequest<{ types: LeaveType[] }>('/leave/types'),
  });

  const createShift = useMutation({
    mutationFn: () =>
      apiRequest('/attendance/shifts', {
        method: 'POST',
        body: JSON.stringify({
          name: shiftForm.name,
          code: shiftForm.code,
          shiftType: shiftForm.shiftType,
          startTimeMinutes: shiftForm.startHour * 60 + shiftForm.startMin,
          endTimeMinutes: shiftForm.endHour * 60 + shiftForm.endMin,
          graceMinutes: shiftForm.graceMinutes,
          isOvernight: shiftForm.isOvernight || shiftForm.shiftType === 'OVERNIGHT',
        }),
      }),
    onSuccess: () => {
      notifySuccess('Shift created successfully');
      setShiftForm((f) => ({ ...f, name: '', code: '' }));
      void qc.invalidateQueries({ queryKey: ['org-shifts'] });
      void qc.invalidateQueries({ queryKey: ['setup-progress'] });
    },
    onError: (err) => notifyError(err instanceof ApiError ? err.message : 'Failed to create shift'),
  });

  const deleteShift = useMutation({
    mutationFn: (id: string) => apiRequest(`/attendance/shifts/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      notifySuccess('Shift deleted');
      void qc.invalidateQueries({ queryKey: ['org-shifts'] });
    },
    onError: (err) => notifyError(err instanceof ApiError ? err.message : 'Unable to delete shift'),
  });

  const createHoliday = useMutation({
    mutationFn: () =>
      apiRequest('/org/holidays', { method: 'POST', body: JSON.stringify(holidayForm) }),
    onSuccess: () => {
      notifySuccess('Holiday added successfully');
      setHolidayForm({ name: '', date: '', isOptional: false });
      void qc.invalidateQueries({ queryKey: ['org-holidays'] });
      void qc.invalidateQueries({ queryKey: ['setup-progress'] });
    },
    onError: (err) => notifyError(err instanceof ApiError ? err.message : 'Failed to add holiday'),
  });

  const deleteHoliday = useMutation({
    mutationFn: (id: string) => apiRequest(`/org/holidays/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      notifySuccess('Holiday removed');
      void qc.invalidateQueries({ queryKey: ['org-holidays'] });
    },
    onError: (err) => notifyError(err instanceof ApiError ? err.message : 'Unable to remove holiday'),
  });

  const savePolicy = useMutation({
    mutationFn: () =>
      apiRequest('/leave/policies', { method: 'POST', body: JSON.stringify(policyForm) }),
    onSuccess: () => {
      notifySuccess('Leave policy saved successfully');
      setPolicyForm((f) => ({ ...f, name: '', code: '' }));
      void qc.invalidateQueries({ queryKey: ['leave-types'] });
      void qc.invalidateQueries({ queryKey: ['setup-progress'] });
    },
    onError: (err) => notifyError(err instanceof ApiError ? err.message : 'Failed to save leave policy'),
  });

  return (
    <div className="space-y-8">
      <PageHeader
        title="Shifts, Holidays & Leave Policies"
        subtitle="Configure working schedules, organization holiday calendar, and annual leave entitlements."
      />

      {/* Shifts */}
      <div className="grid gap-6 lg:grid-cols-2">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createShift.mutate();
          }}
          className="rounded-2xl border bg-[var(--bg-surface)] p-5 space-y-3"
        >
          <div className="flex items-center gap-2 font-semibold">
            <Clock className="h-4 w-4 text-blue-600" />
            <h3>Create Work Shift</h3>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <input
              required
              placeholder="Shift Name (e.g. General IST)"
              value={shiftForm.name}
              onChange={(e) => setShiftForm((f) => ({ ...f, name: e.target.value }))}
              className="rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
            />
            <input
              required
              placeholder="Code (e.g. GEN-IST)"
              value={shiftForm.code}
              onChange={(e) => setShiftForm((f) => ({ ...f, code: e.target.value.toUpperCase() }))}
              className="rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
            />
            <select
              value={shiftForm.shiftType}
              onChange={(e) => setShiftForm((f) => ({ ...f, shiftType: e.target.value }))}
              className="rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
            >
              <option value="DAY">Day Shift</option>
              <option value="OVERNIGHT">Overnight Shift</option>
              <option value="FLEXIBLE">Flexible Shift</option>
            </select>
            <input
              type="number"
              min={0}
              max={120}
              value={shiftForm.graceMinutes}
              onChange={(e) => setShiftForm((f) => ({ ...f, graceMinutes: Number(e.target.value) }))}
              placeholder="Grace minutes"
              className="rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
            />
          </div>
          <button
            type="submit"
            disabled={createShift.isPending}
            className="inline-flex items-center gap-1.5 rounded-xl btn-primary px-4 py-2 text-sm font-semibold disabled:opacity-60"
          >
            <Plus className="h-4 w-4" />
            {createShift.isPending ? 'Creating Shift...' : 'Create Shift'}
          </button>
        </form>

        <div>
          {shiftsQuery.isLoading ? (
            <TableSkeleton rows={3} cols={4} />
          ) : shiftsQuery.isError ? (
            <ErrorBanner message="Unable to load shifts." onRetry={() => void shiftsQuery.refetch()} />
          ) : (shiftsQuery.data?.shifts ?? []).length === 0 ? (
            <EmptyState title="No shifts configured" description="Create your first work shift to track attendance." />
          ) : (
            <div className="rounded-2xl border bg-[var(--bg-surface)] overflow-hidden">
              <table className="w-full text-sm">
                <thead className="bg-[var(--bg-elevated)] text-left text-xs uppercase text-[var(--text-secondary)]">
                  <tr>
                    <th className="px-4 py-3">Shift</th>
                    <th className="px-4 py-3">Window</th>
                    <th className="px-4 py-3">Type</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {(shiftsQuery.data?.shifts ?? []).map((s) => (
                    <tr key={s.id}>
                      <td className="px-4 py-3 font-medium">
                        {s.name} <span className="text-xs font-mono text-[var(--text-secondary)]">({s.code})</span>
                      </td>
                      <td className="px-4 py-3">
                        {fmtMinutes(s.startTimeMinutes)} – {fmtMinutes(s.endTimeMinutes)}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge status={s.shiftType} />
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => deleteShift.mutate(s.id)}
                          className="text-xs text-rose-600 hover:underline"
                        >
                          Remove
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

      {/* Holidays */}
      <div className="grid gap-6 lg:grid-cols-2">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createHoliday.mutate();
          }}
          className="rounded-2xl border bg-[var(--bg-surface)] p-5 space-y-3"
        >
          <div className="flex items-center gap-2 font-semibold">
            <Calendar className="h-4 w-4 text-indigo-600" />
            <h3>Add Company Holiday</h3>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <input
              required
              placeholder="Holiday Name"
              value={holidayForm.name}
              onChange={(e) => setHolidayForm((f) => ({ ...f, name: e.target.value }))}
              className="rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
            />
            <input
              type="date"
              required
              value={holidayForm.date}
              onChange={(e) => setHolidayForm((f) => ({ ...f, date: e.target.value }))}
              className="rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
            />
          </div>
          <button
            type="submit"
            disabled={createHoliday.isPending}
            className="inline-flex items-center gap-1.5 rounded-xl btn-primary px-4 py-2 text-sm font-semibold disabled:opacity-60"
          >
            <Plus className="h-4 w-4" />
            {createHoliday.isPending ? 'Adding...' : 'Add Holiday'}
          </button>
        </form>

        <div>
          {holidaysQuery.isLoading ? (
            <TableSkeleton rows={3} cols={3} />
          ) : (holidaysQuery.data?.holidays ?? []).length === 0 ? (
            <EmptyState title="No holidays added" description="Add public holidays to exclude them from leave calculations." />
          ) : (
            <div className="rounded-2xl border bg-[var(--bg-surface)] overflow-hidden">
              <table className="w-full text-sm">
                <thead className="bg-[var(--bg-elevated)] text-left text-xs uppercase text-[var(--text-secondary)]">
                  <tr>
                    <th className="px-4 py-3">Holiday</th>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {(holidaysQuery.data?.holidays ?? []).map((h) => (
                    <tr key={h.id}>
                      <td className="px-4 py-3 font-medium">{h.name}</td>
                      <td className="px-4 py-3">{h.date.slice(0, 10)}</td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => deleteHoliday.mutate(h.id)}
                          className="inline-flex items-center gap-1 text-xs text-rose-600 hover:underline"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Delete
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

      {/* Leave Policies */}
      <div className="grid gap-6 lg:grid-cols-2">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            savePolicy.mutate();
          }}
          className="rounded-2xl border bg-[var(--bg-surface)] p-5 space-y-3"
        >
          <div className="flex items-center gap-2 font-semibold">
            <ShieldCheck className="h-4 w-4 text-emerald-600" />
            <h3>Configure Leave Policy</h3>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <input
              required
              placeholder="Leave Name (e.g. Casual Leave)"
              value={policyForm.name}
              onChange={(e) => setPolicyForm((f) => ({ ...f, name: e.target.value }))}
              className="rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
            />
            <input
              required
              placeholder="Code (e.g. CL)"
              value={policyForm.code}
              onChange={(e) => setPolicyForm((f) => ({ ...f, code: e.target.value.toUpperCase() }))}
              className="rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
            />
            <input
              type="number"
              min={0}
              max={365}
              required
              placeholder="Annual Days"
              value={policyForm.annualEntitlement}
              onChange={(e) => setPolicyForm((f) => ({ ...f, annualEntitlement: Number(e.target.value) }))}
              className="rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
            />
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={policyForm.isPaid}
                onChange={(e) => setPolicyForm((f) => ({ ...f, isPaid: e.target.checked }))}
              />
              Paid Leave
            </label>
          </div>
          <button
            type="submit"
            disabled={savePolicy.isPending}
            className="inline-flex items-center gap-1.5 rounded-xl btn-primary px-4 py-2 text-sm font-semibold disabled:opacity-60"
          >
            <Plus className="h-4 w-4" />
            {savePolicy.isPending ? 'Saving...' : 'Save Leave Policy'}
          </button>
        </form>

        <div className="rounded-2xl border bg-[var(--bg-surface)] overflow-hidden">
          <div className="border-b px-4 py-3 font-semibold text-sm">Active Leave Policies</div>
          <table className="w-full text-sm">
            <thead className="bg-[var(--bg-elevated)] text-left text-xs uppercase text-[var(--text-secondary)]">
              <tr>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Paid</th>
                <th className="px-4 py-3">Annual Allocation</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {(leaveQuery.data?.types ?? []).map((lt) => (
                <tr key={lt.id}>
                  <td className="px-4 py-3 font-medium">
                    {lt.name} ({lt.code})
                  </td>
                  <td className="px-4 py-3">{lt.isPaid ? 'Paid' : 'Unpaid'}</td>
                  <td className="px-4 py-3">{lt.policies[0]?.annualEntitlement ?? '0'} days</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
