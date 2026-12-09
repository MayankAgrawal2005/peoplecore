'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Calendar, Clock, Edit2, Plus, ShieldCheck, Trash2 } from 'lucide-react';
import { apiRequest, ApiError } from '@/lib/api';
import { notifyError, notifySuccess } from '@/lib/notify';
import { ConfirmModal, EmptyState, PageHeader, StatusBadge, TableSkeleton } from '@/components/ui/DesignSystem';

interface Shift {
  id: string;
  name: string;
  code: string;
  shiftType: string;
  startTimeMinutes: number;
  endTimeMinutes: number;
  breakMinutes: number;
  graceMinutes: number;
  fullDayMinutes: number;
  workingDays: number[];
  overtimeAllowed: boolean;
  isActive: boolean;
}

interface Holiday {
  id: string;
  name: string;
  date: string;
  holidayType: string;
  description: string | null;
  applicableAll: boolean;
}

interface LeaveType {
  id: string;
  name: string;
  code: string;
  isPaid: boolean;
  allowHalfDay: boolean;
  requiresDoc: boolean;
  policies: Array<{
    annualEntitlement: string;
    accrualMethod: string;
    allowCarryForward: boolean;
    maxCarryForward: string;
    approvalWorkflow: string;
    description: string | null;
  }>;
}

const WEEKDAYS = [
  { day: 1, label: 'Mon' },
  { day: 2, label: 'Tue' },
  { day: 3, label: 'Wed' },
  { day: 4, label: 'Thu' },
  { day: 5, label: 'Fri' },
  { day: 6, label: 'Sat' },
  { day: 0, label: 'Sun' },
];

function minsToTime(m: number): string {
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

function timeToMins(t: string): number {
  const [h, m] = t.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

export function ShiftsHolidaysPanel() {
  const qc = useQueryClient();
  const [editingShiftId, setEditingShiftId] = useState<string | null>(null);
  const [shiftForm, setShiftForm] = useState({
    name: '',
    code: '',
    shiftType: 'DAY',
    startTime: '09:00',
    endTime: '18:00',
    breakMinutes: 60,
    graceMinutes: 15,
    workingDays: [1, 2, 3, 4, 5],
    overtimeAllowed: true,
    isActive: true,
  });

  const [editingHolidayId, setEditingHolidayId] = useState<string | null>(null);
  const [holidayForm, setHolidayForm] = useState({
    name: '',
    date: '',
    holidayType: 'PUBLIC',
    description: '',
    applicableAll: true,
  });

  const [policyForm, setPolicyForm] = useState({
    name: '',
    code: '',
    description: '',
    isPaid: true,
    annualEntitlement: 12,
    accrualMethod: 'ANNUAL',
    allowCarryForward: false,
    maxCarryForward: 5,
    allowHalfDay: true,
    requiresDoc: false,
    approvalWorkflow: 'MANAGER',
  });

  const [deleteTarget, setDeleteTarget] = useState<{ kind: 'shift' | 'holiday' | 'policy'; id: string; label: string } | null>(null);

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

  const startMins = timeToMins(shiftForm.startTime);
  const endMins = timeToMins(shiftForm.endTime);
  const isOvernight = shiftForm.shiftType === 'OVERNIGHT' || endMins <= startMins;
  const spanMins = isOvernight ? 1440 - startMins + endMins : endMins - startMins;
  const netHoursPreview = Math.max(0, (spanMins - shiftForm.breakMinutes) / 60).toFixed(1);

  const saveShift = useMutation({
    mutationFn: () =>
      apiRequest(editingShiftId ? `/attendance/shifts/${editingShiftId}` : '/attendance/shifts', {
        method: editingShiftId ? 'PATCH' : 'POST',
        body: JSON.stringify({
          name: shiftForm.name,
          code: shiftForm.code,
          shiftType: shiftForm.shiftType,
          startTimeMinutes: startMins,
          endTimeMinutes: endMins,
          breakMinutes: shiftForm.breakMinutes,
          graceMinutes: shiftForm.graceMinutes,
          workingDays: shiftForm.workingDays,
          overtimeAllowed: shiftForm.overtimeAllowed,
          isActive: shiftForm.isActive,
        }),
      }),
    onSuccess: () => {
      notifySuccess(editingShiftId ? 'Shift updated successfully' : 'Shift created successfully');
      setEditingShiftId(null);
      setShiftForm({
        name: '',
        code: '',
        shiftType: 'DAY',
        startTime: '09:00',
        endTime: '18:00',
        breakMinutes: 60,
        graceMinutes: 15,
        workingDays: [1, 2, 3, 4, 5],
        overtimeAllowed: true,
        isActive: true,
      });
      void qc.invalidateQueries({ queryKey: ['org-shifts'] });
      void qc.invalidateQueries({ queryKey: ['setup-progress'] });
    },
    onError: (err) => notifyError(err instanceof ApiError ? err.message : 'Unable to save shift'),
  });

  const saveHoliday = useMutation({
    mutationFn: () =>
      apiRequest(editingHolidayId ? `/org/holidays/${editingHolidayId}` : '/org/holidays', {
        method: editingHolidayId ? 'PATCH' : 'POST',
        body: JSON.stringify(holidayForm),
      }),
    onSuccess: () => {
      notifySuccess(editingHolidayId ? 'Holiday updated successfully' : 'Holiday added successfully');
      setEditingHolidayId(null);
      setHolidayForm({ name: '', date: '', holidayType: 'PUBLIC', description: '', applicableAll: true });
      void qc.invalidateQueries({ queryKey: ['org-holidays'] });
      void qc.invalidateQueries({ queryKey: ['setup-progress'] });
    },
    onError: (err) => notifyError(err instanceof ApiError ? err.message : 'Unable to save holiday'),
  });

  const savePolicy = useMutation({
    mutationFn: () => apiRequest('/leave/policies', { method: 'POST', body: JSON.stringify(policyForm) }),
    onSuccess: () => {
      notifySuccess('Leave policy saved and balances initialized');
      setPolicyForm({
        name: '',
        code: '',
        description: '',
        isPaid: true,
        annualEntitlement: 12,
        accrualMethod: 'ANNUAL',
        allowCarryForward: false,
        maxCarryForward: 5,
        allowHalfDay: true,
        requiresDoc: false,
        approvalWorkflow: 'MANAGER',
      });
      void qc.invalidateQueries({ queryKey: ['leave-types'] });
      void qc.invalidateQueries({ queryKey: ['setup-progress'] });
    },
    onError: (err) => notifyError(err instanceof ApiError ? err.message : 'Unable to save leave policy'),
  });

  const confirmDelete = useMutation({
    mutationFn: () => {
      if (!deleteTarget) throw new Error('No target');
      const url =
        deleteTarget.kind === 'shift'
          ? `/attendance/shifts/${deleteTarget.id}`
          : deleteTarget.kind === 'holiday'
          ? `/org/holidays/${deleteTarget.id}`
          : `/leave/policies/${deleteTarget.id}`;
      return apiRequest(url, { method: 'DELETE' });
    },
    onSuccess: () => {
      notifySuccess(`${deleteTarget?.label} deleted successfully`);
      setDeleteTarget(null);
      void qc.invalidateQueries({ queryKey: ['org-shifts'] });
      void qc.invalidateQueries({ queryKey: ['org-holidays'] });
      void qc.invalidateQueries({ queryKey: ['leave-types'] });
    },
    onError: (err) => {
      setDeleteTarget(null);
      notifyError(err instanceof ApiError ? err.message : 'Unable to delete record');
    },
  });

  return (
    <div className="space-y-8">
      <PageHeader
        title="Shifts, Holidays & Leave Policies"
        subtitle="Configure custom shift timings, holiday calendars, and leave policy allocation rules."
      />

      {/* Shifts */}
      <div className="grid gap-6 lg:grid-cols-2">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            saveShift.mutate();
          }}
          className="rounded-2xl border bg-[var(--bg-surface)] p-5 space-y-4"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 font-semibold">
              <Clock className="h-4 w-4 text-blue-600" />
              <h3>{editingShiftId ? 'Edit Work Shift' : 'Create Work Shift'}</h3>
            </div>
            <span className="text-xs font-semibold text-blue-600">Net: {netHoursPreview} hrs/day</span>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium mb-1">Shift Name *</label>
              <input
                required
                placeholder="e.g. General Day Shift"
                value={shiftForm.name}
                onChange={(e) => setShiftForm((f) => ({ ...f, name: e.target.value }))}
                className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Shift Code *</label>
              <input
                required
                placeholder="e.g. GEN"
                value={shiftForm.code}
                onChange={(e) => setShiftForm((f) => ({ ...f, code: e.target.value.toUpperCase() }))}
                className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Shift Type *</label>
              <select
                value={shiftForm.shiftType}
                onChange={(e) => setShiftForm((f) => ({ ...f, shiftType: e.target.value }))}
                className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
              >
                <option value="DAY">Day Shift</option>
                <option value="OVERNIGHT">Night / Overnight Shift</option>
                <option value="FLEXIBLE">Flexible Shift</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Grace Period (Minutes)</label>
              <input
                type="number"
                min={0}
                max={120}
                value={shiftForm.graceMinutes}
                onChange={(e) => setShiftForm((f) => ({ ...f, graceMinutes: Number(e.target.value) }))}
                className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Start Time *</label>
              <input
                type="time"
                required
                value={shiftForm.startTime}
                onChange={(e) => setShiftForm((f) => ({ ...f, startTime: e.target.value }))}
                className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">End Time *</label>
              <input
                type="time"
                required
                value={shiftForm.endTime}
                onChange={(e) => setShiftForm((f) => ({ ...f, endTime: e.target.value }))}
                className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Break Duration (Minutes)</label>
              <input
                type="number"
                min={0}
                max={240}
                value={shiftForm.breakMinutes}
                onChange={(e) => setShiftForm((f) => ({ ...f, breakMinutes: Number(e.target.value) }))}
                className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
              />
            </div>
            <div className="flex items-end">
              <label className="flex items-center gap-2 text-xs font-medium pb-2">
                <input
                  type="checkbox"
                  checked={shiftForm.overtimeAllowed}
                  onChange={(e) => setShiftForm((f) => ({ ...f, overtimeAllowed: e.target.checked }))}
                />
                Overtime Allowed
              </label>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium mb-1.5">Working Days (Weekly offs auto-derived)</label>
              <div className="flex flex-wrap gap-2">
                {WEEKDAYS.map((w) => {
                  const checked = shiftForm.workingDays.includes(w.day);
                  return (
                    <button
                      key={w.day}
                      type="button"
                      onClick={() =>
                        setShiftForm((f) => ({
                          ...f,
                          workingDays: checked
                            ? f.workingDays.filter((d) => d !== w.day)
                            : [...f.workingDays, w.day],
                        }))
                      }
                      className={`rounded-lg px-2.5 py-1 text-xs font-semibold border ${
                        checked ? 'bg-blue-600 text-white border-blue-600' : 'bg-[var(--bg-canvas)]'
                      }`}
                    >
                      {w.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <button type="submit" disabled={saveShift.isPending} className="inline-flex items-center gap-1.5 rounded-xl btn-primary px-4 py-2 text-sm font-semibold">
            <Plus className="h-4 w-4" />
            {saveShift.isPending ? 'Saving Shift...' : editingShiftId ? 'Update Shift' : 'Create Shift'}
          </button>
        </form>

        <div>
          {shiftsQuery.isLoading ? (
            <TableSkeleton rows={3} cols={4} />
          ) : (shiftsQuery.data?.shifts ?? []).length === 0 ? (
            <EmptyState title="No shifts configured" description="Create your first custom work shift." />
          ) : (
            <div className="rounded-2xl border bg-[var(--bg-surface)] overflow-hidden">
              <table className="w-full text-sm">
                <thead className="bg-[var(--bg-elevated)] text-left text-xs uppercase text-[var(--text-secondary)]">
                  <tr>
                    <th className="px-4 py-3">Shift</th>
                    <th className="px-4 py-3">Window</th>
                    <th className="px-4 py-3">Net Hrs</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {(shiftsQuery.data?.shifts ?? []).map((s) => (
                    <tr key={s.id}>
                      <td className="px-4 py-3">
                        <p className="font-medium">{s.name} <span className="font-mono text-xs text-[var(--text-secondary)]">({s.code})</span></p>
                        <StatusBadge status={s.shiftType} />
                      </td>
                      <td className="px-4 py-3 text-xs">{minsToTime(s.startTimeMinutes)} – {minsToTime(s.endTimeMinutes)}</td>
                      <td className="px-4 py-3 text-xs">{(s.fullDayMinutes / 60).toFixed(1)}h</td>
                      <td className="px-4 py-3 text-right space-x-2">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingShiftId(s.id);
                            setShiftForm({
                              name: s.name,
                              code: s.code,
                              shiftType: s.shiftType,
                              startTime: minsToTime(s.startTimeMinutes),
                              endTime: minsToTime(s.endTimeMinutes),
                              breakMinutes: s.breakMinutes,
                              graceMinutes: s.graceMinutes,
                              workingDays: s.workingDays ?? [1, 2, 3, 4, 5],
                              overtimeAllowed: s.overtimeAllowed ?? true,
                              isActive: s.isActive ?? true,
                            });
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-xs"
                        >
                          <Edit2 className="h-3 w-3" /> Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget({ kind: 'shift', id: s.id, label: s.name })}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-300 px-2 py-1 text-xs text-rose-600"
                        >
                          <Trash2 className="h-3 w-3" /> Delete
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
            saveHoliday.mutate();
          }}
          className="rounded-2xl border bg-[var(--bg-surface)] p-5 space-y-4"
        >
          <div className="flex items-center gap-2 font-semibold">
            <Calendar className="h-4 w-4 text-indigo-600" />
            <h3>{editingHolidayId ? 'Edit Holiday' : 'Add Company Holiday'}</h3>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium mb-1">Holiday Name *</label>
              <input
                required
                placeholder="e.g. Republic Day"
                value={holidayForm.name}
                onChange={(e) => setHolidayForm((f) => ({ ...f, name: e.target.value }))}
                className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Holiday Date *</label>
              <input
                type="date"
                required
                value={holidayForm.date}
                onChange={(e) => setHolidayForm((f) => ({ ...f, date: e.target.value }))}
                className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Holiday Type *</label>
              <select
                value={holidayForm.holidayType}
                onChange={(e) => setHolidayForm((f) => ({ ...f, holidayType: e.target.value }))}
                className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
              >
                <option value="PUBLIC">Public Holiday</option>
                <option value="COMPANY">Company Holiday</option>
                <option value="OPTIONAL">Optional Holiday</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Description (Optional)</label>
              <input
                placeholder="Optional note"
                value={holidayForm.description}
                onChange={(e) => setHolidayForm((f) => ({ ...f, description: e.target.value }))}
                className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
              />
            </div>
          </div>
          <button type="submit" disabled={saveHoliday.isPending} className="inline-flex items-center gap-1.5 rounded-xl btn-primary px-4 py-2 text-sm font-semibold">
            <Plus className="h-4 w-4" />
            {saveHoliday.isPending ? 'Saving...' : editingHolidayId ? 'Update Holiday' : 'Add Holiday'}
          </button>
        </form>

        <div>
          {holidaysQuery.isLoading ? (
            <TableSkeleton rows={3} cols={3} />
          ) : (holidaysQuery.data?.holidays ?? []).length === 0 ? (
            <EmptyState title="No holidays added" description="Add public or company holidays above." />
          ) : (
            <div className="rounded-2xl border bg-[var(--bg-surface)] overflow-hidden">
              <table className="w-full text-sm">
                <thead className="bg-[var(--bg-elevated)] text-left text-xs uppercase text-[var(--text-secondary)]">
                  <tr>
                    <th className="px-4 py-3">Holiday</th>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Type</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {(holidaysQuery.data?.holidays ?? []).map((h) => (
                    <tr key={h.id}>
                      <td className="px-4 py-3 font-medium">{h.name}</td>
                      <td className="px-4 py-3 text-xs">{h.date.slice(0, 10)}</td>
                      <td className="px-4 py-3"><StatusBadge status={h.holidayType || 'PUBLIC'} /></td>
                      <td className="px-4 py-3 text-right space-x-2">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingHolidayId(h.id);
                            setHolidayForm({
                              name: h.name,
                              date: h.date.slice(0, 10),
                              holidayType: h.holidayType || 'PUBLIC',
                              description: h.description || '',
                              applicableAll: h.applicableAll ?? true,
                            });
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-xs"
                        >
                          <Edit2 className="h-3 w-3" /> Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget({ kind: 'holiday', id: h.id, label: h.name })}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-300 px-2 py-1 text-xs text-rose-600"
                        >
                          <Trash2 className="h-3 w-3" /> Delete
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
          className="rounded-2xl border bg-[var(--bg-surface)] p-5 space-y-4"
        >
          <div className="flex items-center gap-2 font-semibold">
            <ShieldCheck className="h-4 w-4 text-emerald-600" />
            <h3>Create / Update Leave Policy</h3>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium mb-1">Leave Name *</label>
              <input
                required
                placeholder="e.g. Casual Leave"
                value={policyForm.name}
                onChange={(e) => setPolicyForm((f) => ({ ...f, name: e.target.value }))}
                className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Leave Code *</label>
              <input
                required
                placeholder="e.g. CL"
                value={policyForm.code}
                onChange={(e) => setPolicyForm((f) => ({ ...f, code: e.target.value.toUpperCase() }))}
                className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Annual Allocation (Days) *</label>
              <input
                type="number"
                min={0}
                max={365}
                required
                value={policyForm.annualEntitlement}
                onChange={(e) => setPolicyForm((f) => ({ ...f, annualEntitlement: Number(e.target.value) }))}
                className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Accrual Method *</label>
              <select
                value={policyForm.accrualMethod}
                onChange={(e) => setPolicyForm((f) => ({ ...f, accrualMethod: e.target.value }))}
                className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
              >
                <option value="ANNUAL">Annual Front-Loaded</option>
                <option value="MONTHLY">Monthly Accrual</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Approval Workflow *</label>
              <select
                value={policyForm.approvalWorkflow}
                onChange={(e) => setPolicyForm((f) => ({ ...f, approvalWorkflow: e.target.value }))}
                className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
              >
                <option value="MANAGER">Manager Approval</option>
                <option value="HR">HR Approval</option>
                <option value="MANAGER_HR">Manager followed by HR</option>
              </select>
            </div>
            <div className="flex flex-col justify-center gap-1.5 pt-2 text-xs">
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={policyForm.isPaid} onChange={(e) => setPolicyForm((f) => ({ ...f, isPaid: e.target.checked }))} />
                Paid Leave
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={policyForm.allowHalfDay} onChange={(e) => setPolicyForm((f) => ({ ...f, allowHalfDay: e.target.checked }))} />
                Allow Half-Day Leave
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={policyForm.allowCarryForward} onChange={(e) => setPolicyForm((f) => ({ ...f, allowCarryForward: e.target.checked }))} />
                Allow Carry Forward
              </label>
            </div>
            {policyForm.allowCarryForward && (
              <div>
                <label className="block text-xs font-medium mb-1">Max Carry Forward Days</label>
                <input
                  type="number"
                  min={0}
                  max={365}
                  value={policyForm.maxCarryForward}
                  onChange={(e) => setPolicyForm((f) => ({ ...f, maxCarryForward: Number(e.target.value) }))}
                  className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                />
              </div>
            )}
          </div>
          <button type="submit" disabled={savePolicy.isPending} className="inline-flex items-center gap-1.5 rounded-xl btn-primary px-4 py-2 text-sm font-semibold">
            <Plus className="h-4 w-4" />
            {savePolicy.isPending ? 'Saving...' : 'Save Leave Policy'}
          </button>
        </form>

        <div className="rounded-2xl border bg-[var(--bg-surface)] overflow-hidden">
          <div className="border-b px-4 py-3 font-semibold text-sm">Configured Leave Policies</div>
          <table className="w-full text-sm">
            <thead className="bg-[var(--bg-elevated)] text-left text-xs uppercase text-[var(--text-secondary)]">
              <tr>
                <th className="px-4 py-3">Leave Type</th>
                <th className="px-4 py-3">Allocation</th>
                <th className="px-4 py-3">Workflow</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {(leaveQuery.data?.types ?? []).map((lt) => {
                const p = lt.policies[0];
                return (
                  <tr key={lt.id}>
                    <td className="px-4 py-3">
                      <p className="font-medium">{lt.name} ({lt.code})</p>
                      <span className="text-xs text-[var(--text-secondary)]">{lt.isPaid ? 'Paid' : 'Unpaid'}</span>
                    </td>
                    <td className="px-4 py-3 text-xs">{p?.annualEntitlement ?? '0'} days ({p?.accrualMethod || 'ANNUAL'})</td>
                    <td className="px-4 py-3 text-xs">{p?.approvalWorkflow || 'MANAGER'}</td>
                    <td className="px-4 py-3 text-right space-x-2">
                      <button
                        type="button"
                        onClick={() =>
                          setPolicyForm({
                            name: lt.name,
                            code: lt.code,
                            description: p?.description || '',
                            isPaid: lt.isPaid,
                            annualEntitlement: Number(p?.annualEntitlement ?? 0),
                            accrualMethod: p?.accrualMethod || 'ANNUAL',
                            allowCarryForward: p?.allowCarryForward ?? false,
                            maxCarryForward: Number(p?.maxCarryForward ?? 0),
                            allowHalfDay: lt.allowHalfDay,
                            requiresDoc: lt.requiresDoc,
                            approvalWorkflow: p?.approvalWorkflow || 'MANAGER',
                          })
                        }
                        className="inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-xs"
                      >
                        <Edit2 className="h-3 w-3" /> Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget({ kind: 'policy', id: lt.id, label: lt.name })}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-300 px-2 py-1 text-xs text-rose-600"
                      >
                        <Trash2 className="h-3 w-3" /> Delete
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title={`Delete ${deleteTarget?.label}?`}
        description="Referenced records cannot be deleted to preserve attendance, leave, and payroll history."
        confirmLabel="Delete"
        destructive
        loading={confirmDelete.isPending}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => confirmDelete.mutate()}
      />
    </div>
  );
}
