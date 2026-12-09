'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Clock, LogIn, LogOut } from 'lucide-react';
import { apiRequest, ApiError } from '@/lib/api';

interface AttendanceRecord {
  id: string;
  shiftDate: string;
  checkInUtc: string | null;
  checkOutUtc: string | null;
  workedMinutes: number;
  overtimeMinutes: number;
  lateMinutes: number;
  status: string;
  employee?: { fullName: string; employeeCode: string };
}

export function AttendancePanel({ showAll = false }: { showAll?: boolean }) {
  const qc = useQueryClient();
  const [reason, setReason] = useState('');
  const [selectedRecordId, setSelectedRecordId] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['attendance-records'],
    queryFn: () => apiRequest<{ records: AttendanceRecord[] }>('/attendance/records'),
  });

  const checkInMutation = useMutation({
    mutationFn: () => apiRequest('/attendance/check-in', { method: 'POST' }),
    onSuccess: () => {
      toast.success('Checked in successfully');
      void qc.invalidateQueries({ queryKey: ['attendance-records'] });
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Check-in failed'),
  });

  const checkOutMutation = useMutation({
    mutationFn: () => apiRequest('/attendance/check-out', { method: 'POST' }),
    onSuccess: () => {
      toast.success('Checked out successfully');
      void qc.invalidateQueries({ queryKey: ['attendance-records'] });
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Check-out failed'),
  });

  const correctionMutation = useMutation({
    mutationFn: (payload: { attendanceRecordId: string; reason: string }) =>
      apiRequest('/attendance/corrections', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      toast.success('Correction request submitted');
      setSelectedRecordId(null);
      setReason('');
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Submission failed'),
  });

  const records = data?.records ?? [];

  return (
    <div className="space-y-6">
      {!showAll && (
        <div className="rounded-2xl border bg-[var(--bg-surface)] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-teal-700/10 text-teal-700 dark:text-teal-400">
              <Clock className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-semibold">Daily Attendance Punch</h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Authoritative timestamps are recorded server-side in UTC.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              disabled={checkInMutation.isPending}
              onClick={() => checkInMutation.mutate()}
              className="inline-flex items-center gap-2 rounded-xl bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
            >
              <LogIn className="h-4 w-4" />
              Check In
            </button>
            <button
              type="button"
              disabled={checkOutMutation.isPending}
              onClick={() => checkOutMutation.mutate()}
              className="inline-flex items-center gap-2 rounded-xl border px-4 py-2 text-sm font-semibold hover:bg-[var(--bg-muted)] disabled:opacity-60"
            >
              <LogOut className="h-4 w-4" />
              Check Out
            </button>
          </div>
        </div>
      )}

      <div className="rounded-2xl border bg-[var(--bg-surface)] overflow-hidden">
        <div className="border-b px-6 py-4">
          <h3 className="font-semibold">Attendance Records</h3>
        </div>
        {isLoading ? (
          <div className="p-6 text-sm text-[var(--text-secondary)]">Loading attendance records...</div>
        ) : records.length === 0 ? (
          <div className="p-6 text-sm text-[var(--text-secondary)]">No attendance records found yet.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-[var(--bg-muted)]/60 text-left text-xs uppercase text-[var(--text-secondary)]">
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
                  <tr key={r.id}>
                    {showAll && (
                      <td className="px-4 py-3 font-medium">
                        {r.employee?.fullName} ({r.employee?.employeeCode})
                      </td>
                    )}
                    <td className="px-4 py-3">{r.shiftDate.slice(0, 10)}</td>
                    <td className="px-4 py-3">{r.checkInUtc ? new Date(r.checkInUtc).toLocaleTimeString() : '—'}</td>
                    <td className="px-4 py-3">{r.checkOutUtc ? new Date(r.checkOutUtc).toLocaleTimeString() : '—'}</td>
                    <td className="px-4 py-3">{Math.floor(r.workedMinutes / 60)}h {r.workedMinutes % 60}m</td>
                    <td className="px-4 py-3">
                      <span className="rounded-full bg-teal-700/10 px-2.5 py-0.5 text-xs font-semibold text-teal-700 dark:text-teal-300">
                        {r.status}
                      </span>
                    </td>
                    {!showAll && (
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => setSelectedRecordId(r.id)}
                          className="text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline"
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
        )}
      </div>

      {selectedRecordId && (
        <div className="rounded-2xl border bg-[var(--bg-surface)] p-6 space-y-3">
          <h4 className="font-semibold">Submit Attendance Correction</h4>
          <textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Describe why this punch needs correction (min 5 characters)..."
            className="w-full rounded-xl border bg-[var(--bg-canvas)] p-3 text-sm"
            rows={3}
          />
          <div className="flex gap-3">
            <button
              type="button"
              onClick={() => correctionMutation.mutate({ attendanceRecordId: selectedRecordId, reason })}
              className="rounded-xl bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800"
            >
              Submit Correction
            </button>
            <button
              type="button"
              onClick={() => setSelectedRecordId(null)}
              className="rounded-xl border px-4 py-2 text-sm font-medium"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
