'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Clock, LogIn, LogOut, X } from 'lucide-react';
import { apiRequest, ApiError } from '@/lib/api';
import { notifyError, notifySuccess } from '@/lib/notify';
import { EmptyState, PageHeader, StatusBadge, TableSkeleton } from '@/components/ui/DesignSystem';

interface AttendanceRecord {
  id: string;
  shiftDate: string;
  checkInUtc: string | null;
  checkOutUtc: string | null;
  workedMinutes: number;
  status: string;
  employee?: { fullName: string; employeeCode: string };
}

interface CorrectionItem {
  id: string;
  reason: string;
  status: string;
  createdAt: string;
  employee: { fullName: string; employeeCode: string };
  attendanceRecord: { shiftDate: string };
}

export function AttendancePanel({ showAll = false, canApproveCorrections = false }: { showAll?: boolean; canApproveCorrections?: boolean }) {
  const qc = useQueryClient();
  const [reason, setReason] = useState('');
  const [selectedRecordId, setSelectedRecordId] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['attendance-records'],
    queryFn: () => apiRequest<{ records: AttendanceRecord[] }>('/attendance/records'),
  });

  const correctionsQuery = useQuery({
    queryKey: ['attendance-corrections'],
    queryFn: () => apiRequest<{ corrections: CorrectionItem[] }>('/attendance/corrections'),
  });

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
    mutationFn: (payload: { attendanceRecordId: string; reason: string }) =>
      apiRequest('/attendance/corrections', { method: 'POST', body: JSON.stringify(payload) }),
    onSuccess: () => {
      notifySuccess('Correction request submitted');
      setSelectedRecordId(null);
      setReason('');
      void qc.invalidateQueries({ queryKey: ['attendance-corrections'] });
    },
    onError: (err) => notifyError(err instanceof ApiError ? err.message : 'Submission failed'),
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

  const records = data?.records ?? [];
  const corrections = correctionsQuery.data?.corrections ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        title={showAll ? 'Attendance & Corrections' : 'My Attendance'}
        subtitle="Server-side UTC punch tracking with organization timezone display and auditable corrections."
      />

      {!showAll && (
        <div className="rounded-2xl border bg-[var(--bg-surface)] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 card-interactive">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-600/10 text-blue-600 dark:text-blue-400">
              <Clock className="h-5 w-5" />
            </div>
            <div>
              <h3 className="font-semibold">Daily Attendance Punch</h3>
              <p className="text-xs text-[var(--text-secondary)]">Authoritative timestamps recorded in UTC.</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              disabled={checkInMutation.isPending}
              onClick={() => checkInMutation.mutate()}
              className="inline-flex items-center gap-2 rounded-xl btn-primary px-4 py-2 text-sm font-semibold disabled:opacity-60"
            >
              <LogIn className="h-4 w-4" />
              {checkInMutation.isPending ? 'Checking In...' : 'Check In'}
            </button>
            <button
              type="button"
              disabled={checkOutMutation.isPending}
              onClick={() => checkOutMutation.mutate()}
              className="inline-flex items-center gap-2 rounded-xl border px-4 py-2 text-sm font-semibold hover:bg-[var(--bg-muted)] disabled:opacity-60"
            >
              <LogOut className="h-4 w-4" />
              {checkOutMutation.isPending ? 'Checking Out...' : 'Check Out'}
            </button>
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
                  <th className="px-4 py-3">Check In</th>
                  <th className="px-4 py-3">Check Out</th>
                  <th className="px-4 py-3">Worked</th>
                  <th className="px-4 py-3">Status</th>
                  {!showAll && <th className="px-4 py-3">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y">
                {records.map((r) => (
                  <tr key={r.id} className="hover:bg-[var(--bg-elevated)]/60">
                    {showAll && <td className="px-4 py-3 font-medium">{r.employee?.fullName} ({r.employee?.employeeCode})</td>}
                    <td className="px-4 py-3">{r.shiftDate.slice(0, 10)}</td>
                    <td className="px-4 py-3">{r.checkInUtc ? new Date(r.checkInUtc).toLocaleTimeString() : '—'}</td>
                    <td className="px-4 py-3">{r.checkOutUtc ? new Date(r.checkOutUtc).toLocaleTimeString() : '—'}</td>
                    <td className="px-4 py-3">{Math.floor(r.workedMinutes / 60)}h {r.workedMinutes % 60}m</td>
                    <td className="px-4 py-3"><StatusBadge status={r.status} /></td>
                    {!showAll && (
                      <td className="px-4 py-3">
                        <button type="button" onClick={() => setSelectedRecordId(r.id)} className="text-xs font-semibold text-blue-600 hover:underline">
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

      {selectedRecordId && (
        <div className="rounded-2xl border bg-[var(--bg-surface)] p-5 space-y-3">
          <h4 className="font-semibold">Submit Attendance Correction</h4>
          <textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Describe why this punch needs correction (min 5 characters)..."
            className="w-full rounded-xl border bg-[var(--bg-canvas)] p-3 text-sm"
            rows={2}
          />
          <div className="flex gap-2">
            <button type="button" onClick={() => correctionMutation.mutate({ attendanceRecordId: selectedRecordId, reason })} className="rounded-xl btn-primary px-4 py-2 text-sm font-semibold">
              Submit Correction
            </button>
            <button type="button" onClick={() => setSelectedRecordId(null)} className="rounded-xl border px-4 py-2 text-sm font-medium">
              Cancel
            </button>
          </div>
        </div>
      )}

      {corrections.length > 0 && (
        <div className="rounded-2xl border bg-[var(--bg-surface)] overflow-hidden">
          <div className="border-b px-6 py-4 font-semibold text-sm">Attendance Corrections</div>
          <div className="divide-y">
            {corrections.map((c) => (
              <div key={c.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm">
                <div>
                  <p className="font-medium">{c.employee.fullName} — {c.attendanceRecord.shiftDate.slice(0, 10)}</p>
                  <p className="text-xs text-[var(--text-secondary)]">{c.reason}</p>
                </div>
                <div className="flex items-center gap-2">
                  <StatusBadge status={c.status} />
                  {canApproveCorrections && c.status === 'PENDING' && (
                    <>
                      <button type="button" onClick={() => reviewCorrection.mutate({ id: c.id, decision: 'APPROVED' })} className="rounded-lg bg-emerald-600 p-1.5 text-white" title="Approve">
                        <Check className="h-3.5 w-3.5" />
                      </button>
                      <button type="button" onClick={() => reviewCorrection.mutate({ id: c.id, decision: 'REJECTED' })} className="rounded-lg bg-rose-600 p-1.5 text-white" title="Reject">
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
