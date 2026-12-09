'use client';

import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Clock, LogIn, LogOut, Trash2, X } from 'lucide-react';
import { apiRequest, ApiError } from '@/lib/api';
import { notifyError, notifySuccess } from '@/lib/notify';
import { useAuth } from '@/providers/AppProviders';
import { EmptyState, PageHeader, StatusBadge, TableSkeleton } from '@/components/ui/DesignSystem';

interface AttendanceRecord {
  id: string;
  shiftDate: string;
  checkInUtc: string | null;
  checkOutUtc: string | null;
  workedMinutes: number;
  lateMinutes?: number;
  overtimeMinutes?: number;
  status: string;
  employee?: { fullName: string; employeeCode: string };
}

interface CorrectionItem {
  id: string;
  reason: string;
  status: string;
  requestedCheckIn?: string | null;
  requestedCheckOut?: string | null;
  createdAt: string;
  employee: { fullName: string; employeeCode: string };
  attendanceRecord: { shiftDate: string; checkInUtc: string | null; checkOutUtc: string | null };
}

interface ShiftInfo {
  id: string;
  name: string;
  code: string;
  startTimeMinutes: number;
  endTimeMinutes: number;
  breakMinutes: number;
  graceMinutes: number;
  fullDayMinutes: number;
}

function fmtMins(m: number) {
  const h = String(Math.floor(m / 60)).padStart(2, '0');
  const min = String(m % 60).padStart(2, '0');
  return `${h}:${min}`;
}

function toLocalDateTimeInput(utcStr: string | null, shiftDate: string): string {
  if (!utcStr) return `${shiftDate.slice(0, 10)}T09:00`;
  const d = new Date(utcStr);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function AttendancePanel({ showAll = false, canApproveCorrections = false }: { showAll?: boolean; canApproveCorrections?: boolean }) {
  const { user, organization } = useAuth();
  const scope = showAll ? 'org' : 'self';
  const qc = useQueryClient();

  const [selectedRecord, setSelectedRecord] = useState<AttendanceRecord | null>(null);
  const [reqIn, setReqIn] = useState('');
  const [reqOut, setReqOut] = useState('');
  const [reason, setReason] = useState('');

  const { data, isLoading } = useQuery({
    queryKey: ['attendance-records', user?.id, scope],
    queryFn: () => apiRequest<{ records: AttendanceRecord[] }>(`/attendance/records${scope === 'self' ? '?scope=self' : ''}`),
  });

  const correctionsQuery = useQuery({
    queryKey: ['attendance-corrections', user?.id, scope],
    queryFn: () => apiRequest<{ corrections: CorrectionItem[] }>(`/attendance/corrections${scope === 'self' ? '?scope=self' : ''}`),
  });

  const shiftQuery = useQuery({
    queryKey: ['my-shift', user?.id],
    enabled: !showAll,
    queryFn: () => apiRequest<{ shift: ShiftInfo | null; timezone: string }>('/attendance/my-shift'),
  });

  const records = data?.records ?? [];
  const corrections = correctionsQuery.data?.corrections ?? [];
  const tz = organization?.timezone || shiftQuery.data?.timezone || 'Asia/Kolkata';

  // Determine today's attendance state for personal punch buttons
  const todayStr = useMemo(() => {
    return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  }, [tz]);

  const todayRecord = useMemo(() => {
    if (showAll) return null;
    return records.find((r) => r.shiftDate.slice(0, 10) === todayStr) || null;
  }, [records, todayStr, showAll]);

  const canCheckIn = !todayRecord?.checkInUtc;
  const canCheckOut = Boolean(todayRecord?.checkInUtc && !todayRecord?.checkOutUtc);

  const checkInMutation = useMutation({
    mutationFn: () => apiRequest('/attendance/check-in', { method: 'POST' }),
    onSuccess: () => {
      notifySuccess('Checked in successfully');
      void qc.invalidateQueries({ queryKey: ['attendance-records'] });
    },
    onError: (err) => notifyError(err instanceof ApiError ? err.message : 'Check-in failed'),
  });

  const checkOutMutation = useMutation({
    mutationFn: () => apiRequest('/attendance/check-out', { method: 'POST' }),
    onSuccess: () => {
      notifySuccess('Checked out successfully');
      void qc.invalidateQueries({ queryKey: ['attendance-records'] });
    },
    onError: (err) => notifyError(err instanceof ApiError ? err.message : 'Check-out failed'),
  });

  const correctionMutation = useMutation({
    mutationFn: () =>
      apiRequest('/attendance/corrections', {
        method: 'POST',
        body: JSON.stringify({
          attendanceRecordId: selectedRecord!.id,
          requestedCheckIn: reqIn ? new Date(reqIn).toISOString() : undefined,
          requestedCheckOut: reqOut ? new Date(reqOut).toISOString() : undefined,
          reason: reason.trim(),
        }),
      }),
    onSuccess: () => {
      notifySuccess('Correction request submitted');
      setSelectedRecord(null);
      setReason('');
      void qc.invalidateQueries({ queryKey: ['attendance-corrections'] });
    },
    onError: (err) => notifyError(err instanceof ApiError ? err.message : 'Submission failed'),
  });

  const cancelCorrection = useMutation({
    mutationFn: (id: string) => apiRequest(`/attendance/corrections/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      notifySuccess('Correction request cancelled');
      void qc.invalidateQueries({ queryKey: ['attendance-corrections'] });
    },
    onError: (err) => notifyError(err instanceof ApiError ? err.message : 'Unable to cancel correction'),
  });

  const reviewCorrection = useMutation({
    mutationFn: ({ id, decision }: { id: string; decision: 'APPROVED' | 'REJECTED' }) =>
      apiRequest(`/attendance/corrections/${id}/review`, { method: 'POST', body: JSON.stringify({ decision }) }),
    onSuccess: (_, vars) => {
      notifySuccess(`Correction ${vars.decision.toLowerCase()}`);
      void qc.invalidateQueries({ queryKey: ['attendance-corrections'] });
      void qc.invalidateQueries({ queryKey: ['attendance-records'] });
    },
    onError: (err) => notifyError(err instanceof ApiError ? err.message : 'Review failed'),
  });

  const shift = shiftQuery.data?.shift;

  return (
    <div className="space-y-6">
      <PageHeader
        title={showAll ? 'Attendance & Corrections' : 'Daily Attendance Punch'}
        subtitle={
          showAll
            ? `Monitor employee check-ins and review correction requests (${tz}).`
            : `Record your shift attendance in ${tz}.`
        }
        action={
          !showAll && (
            <div className="flex gap-2">
              <button
                type="button"
                disabled={!canCheckIn || checkInMutation.isPending}
                onClick={() => checkInMutation.mutate()}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-45 disabled:cursor-not-allowed"
              >
                <LogIn className="h-4 w-4" />
                {checkInMutation.isPending ? 'Checking In...' : 'Check In'}
              </button>
              <button
                type="button"
                disabled={!canCheckOut || checkOutMutation.isPending}
                onClick={() => checkOutMutation.mutate()}
                className="inline-flex items-center gap-2 rounded-xl btn-primary px-4 py-2 text-sm font-semibold disabled:opacity-45 disabled:cursor-not-allowed"
              >
                <LogOut className="h-4 w-4" />
                {checkOutMutation.isPending ? 'Checking Out...' : 'Check Out'}
              </button>
            </div>
          )
        }
      />

      {!showAll && shift && (
        <div className="rounded-2xl border bg-[var(--bg-surface)] p-4 flex flex-wrap items-center justify-between gap-4 text-xs">
          <div>
            <span className="text-[var(--text-secondary)]">Assigned Shift: </span>
            <strong className="text-sm">{shift.name} ({shift.code})</strong>
          </div>
          <div className="flex flex-wrap gap-4 text-[var(--text-secondary)]">
            <span>Timing: <strong className="text-[var(--text-primary)]">{fmtMins(shift.startTimeMinutes)} – {fmtMins(shift.endTimeMinutes)}</strong></span>
            <span>Break: <strong className="text-[var(--text-primary)]">{shift.breakMinutes}m</strong></span>
            <span>Grace: <strong className="text-[var(--text-primary)]">{shift.graceMinutes}m</strong></span>
            <span>Required Net: <strong className="text-[var(--text-primary)]">{(shift.fullDayMinutes / 60).toFixed(1)}h</strong></span>
          </div>
        </div>
      )}

      {isLoading ? (
        <TableSkeleton rows={4} cols={5} />
      ) : records.length === 0 ? (
        <EmptyState
          title="No attendance records yet"
          description={
            showAll
              ? 'Employee attendance records will appear here after employees begin recording their attendance.'
              : 'Check in at the start of your shift to begin tracking attendance.'
          }
        />
      ) : (
        <div className="rounded-2xl border bg-[var(--bg-surface)] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-[var(--bg-elevated)] text-left text-xs uppercase text-[var(--text-secondary)]">
                <tr>
                  {showAll && <th className="px-4 py-3">Employee</th>}
                  <th className="px-4 py-3">Shift Date</th>
                  <th className="px-4 py-3">Check In ({tz})</th>
                  <th className="px-4 py-3">Check Out ({tz})</th>
                  <th className="px-4 py-3">Duration</th>
                  <th className="px-4 py-3">Status</th>
                  {!showAll && <th className="px-4 py-3 text-right">Correction</th>}
                </tr>
              </thead>
              <tbody className="divide-y">
                {records.map((r) => (
                  <tr key={r.id} className="hover:bg-[var(--bg-elevated)]/60">
                    {showAll && (
                      <td className="px-4 py-3">
                        <p className="font-medium">{r.employee?.fullName}</p>
                        <p className="text-xs font-mono text-[var(--text-secondary)]">{r.employee?.employeeCode}</p>
                      </td>
                    )}
                    <td className="px-4 py-3 font-medium">{r.shiftDate.slice(0, 10)}</td>
                    <td className="px-4 py-3 text-xs">
                      {r.checkInUtc ? new Date(r.checkInUtc).toLocaleTimeString('en-IN', { timeZone: tz }) : '—'}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      {r.checkOutUtc ? new Date(r.checkOutUtc).toLocaleTimeString('en-IN', { timeZone: tz }) : '—'}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      {Math.floor(r.workedMinutes / 60)}h {r.workedMinutes % 60}m
                    </td>
                    <td className="px-4 py-3"><StatusBadge status={r.status} /></td>
                    {!showAll && (
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedRecord(r);
                            setReqIn(toLocalDateTimeInput(r.checkInUtc, r.shiftDate));
                            setReqOut(toLocalDateTimeInput(r.checkOutUtc, r.shiftDate));
                          }}
                          className="text-xs font-semibold text-blue-600 hover:underline"
                        >
                          Request Correction
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {selectedRecord && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            correctionMutation.mutate();
          }}
          className="rounded-2xl border bg-[var(--bg-surface)] p-5 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h4 className="font-semibold text-sm flex items-center gap-2">
              <Clock className="h-4 w-4 text-blue-600" />
              Request Attendance Correction ({selectedRecord.shiftDate.slice(0, 10)})
            </h4>
            <button type="button" onClick={() => setSelectedRecord(null)} className="text-xs text-[var(--text-secondary)]">Cancel</button>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Requested Check-In ({tz}) *</label>
              <input type="datetime-local" required value={reqIn} onChange={(e) => setReqIn(e.target.value)} className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Requested Check-Out ({tz}) *</label>
              <input type="datetime-local" required value={reqOut} onChange={(e) => setReqOut(e.target.value)} className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm" />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Reason for Correction *</label>
              <input
                required
                minLength={5}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Explain why the punch timestamps need adjustment..."
                className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={correctionMutation.isPending}
            className="rounded-xl btn-primary px-4 py-2 text-sm font-semibold disabled:opacity-60"
          >
            {correctionMutation.isPending ? 'Submitting...' : 'Submit Correction Request'}
          </button>
        </form>
      )}

      {corrections.length > 0 && (
        <div className="rounded-2xl border bg-[var(--bg-surface)] overflow-hidden">
          <div className="border-b px-6 py-4">
            <h3 className="font-semibold">Attendance Corrections</h3>
          </div>
          <div className="divide-y">
            {corrections.map((c) => (
              <div key={c.id} className="px-6 py-3 flex flex-wrap items-center justify-between gap-3 text-sm">
                <div>
                  <p className="font-medium">
                    {c.employee.fullName} — {c.attendanceRecord.shiftDate.slice(0, 10)}
                  </p>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Reason: {c.reason}
                    {c.requestedCheckIn && c.requestedCheckOut && (
                      <>
                        {' '}• Requested: {new Date(c.requestedCheckIn).toLocaleTimeString('en-IN', { timeZone: tz })} –{' '}
                        {new Date(c.requestedCheckOut).toLocaleTimeString('en-IN', { timeZone: tz })}
                      </>
                    )}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <StatusBadge status={c.status} />
                  {!showAll && c.status === 'PENDING' && (
                    <button type="button" onClick={() => cancelCorrection.mutate(c.id)} className="inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-xs text-rose-600">
                      <Trash2 className="h-3 w-3" /> Cancel
                    </button>
                  )}
                  {canApproveCorrections && c.status === 'PENDING' && (
                    <>
                      <button
                        type="button"
                        onClick={() => reviewCorrection.mutate({ id: c.id, decision: 'APPROVED' })}
                        className="rounded-lg bg-emerald-600 p-1.5 text-white hover:bg-emerald-700"
                        title="Approve"
                      >
                        <Check className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => reviewCorrection.mutate({ id: c.id, decision: 'REJECTED' })}
                        className="rounded-lg bg-rose-600 p-1.5 text-white hover:bg-rose-700"
                        title="Reject"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
