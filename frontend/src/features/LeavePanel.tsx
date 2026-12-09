'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { notifyError, notifySuccess } from '@/lib/notify';
import { StatusBadge } from '@/components/ui/DesignSystem';
import { apiRequest, ApiError } from '@/lib/api';

import { useAuth } from '@/providers/AppProviders';

interface LeaveType {
  id: string;
  name: string;
  code: string;
}

interface LeaveBalance {
  id: string;
  available: string;
  used: string;
  reserved: string;
  leaveType: LeaveType;
}

interface LeaveRequestItem {
  id: string;
  startDate: string;
  endDate: string;
  daysCount: string;
  reason: string;
  status: string;
  leaveType: LeaveType;
  employee?: { id: string; fullName: string; employeeCode: string };
}

export function LeavePanel({ canApprove = false, heading }: { canApprove?: boolean; heading?: string }) {
  const { user } = useAuth();
  const scope = canApprove ? 'org' : 'self';
  const qc = useQueryClient();
  const [leaveTypeId, setLeaveTypeId] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [isHalfDay, setIsHalfDay] = useState(false);
  const [reason, setReason] = useState('');

  const { data: typesData } = useQuery({
    queryKey: ['leave-types', user?.id],
    queryFn: () => apiRequest<{ types: LeaveType[] }>('/leave/types'),
  });
  const { data: balData } = useQuery({
    queryKey: ['leave-balances', user?.id, scope],
    queryFn: () => apiRequest<{ balances: LeaveBalance[] }>(`/leave/balances${scope === 'self' ? '?scope=self' : ''}`),
  });
  const { data: reqData } = useQuery({
    queryKey: ['leave-requests', user?.id, scope],
    queryFn: () => apiRequest<{ requests: LeaveRequestItem[] }>(`/leave/requests${scope === 'self' ? '?scope=self' : ''}`),
  });

  const applyMutation = useMutation({
    mutationFn: () =>
      apiRequest('/leave/requests', {
        method: 'POST',
        body: JSON.stringify({
          leaveTypeId: leaveTypeId || typesData?.types[0]?.id,
          startDate,
          endDate: isHalfDay ? startDate : endDate,
          isHalfDay,
          reason,
        }),
      }),
    onSuccess: () => {
      notifySuccess('Leave request submitted');
      setReason('');
      void qc.invalidateQueries({ queryKey: ['leave-requests'] });
      void qc.invalidateQueries({ queryKey: ['leave-balances'] });
    },
    onError: (err) => notifyError(err instanceof ApiError ? err.message : 'Unable to apply'),
  });

  const reviewMutation = useMutation({
    mutationFn: ({ id, decision }: { id: string; decision: 'APPROVED' | 'REJECTED' }) =>
      apiRequest(`/leave/requests/${id}/review`, {
        method: 'POST',
        body: JSON.stringify({ decision }),
      }),
    onSuccess: () => {
      notifySuccess('Leave request updated');
      void qc.invalidateQueries({ queryKey: ['leave-requests'] });
    },
    onError: (err) => notifyError(err instanceof ApiError ? err.message : 'Review failed'),
  });

  const cancelMutation = useMutation({
    mutationFn: (id: string) => apiRequest(`/leave/requests/${id}/cancel`, { method: 'POST' }),
    onSuccess: () => {
      notifySuccess('Leave request cancelled');
      void qc.invalidateQueries({ queryKey: ['leave-requests'] });
      void qc.invalidateQueries({ queryKey: ['leave-balances'] });
    },
    onError: (err) => notifyError(err instanceof ApiError ? err.message : 'Cancel failed'),
  });

  const types = typesData?.types ?? [];
  const balances = balData?.balances ?? [];
  const requests = reqData?.requests ?? [];

  return (
    <div className="space-y-6">
      {/* Balances */}
      <div className="grid gap-4 sm:grid-cols-3">
        {balances.map((b) => (
          <div key={b.id} className="rounded-2xl border bg-[var(--bg-surface)] p-5">
            <p className="text-xs font-semibold text-[var(--text-secondary)]">{b.leaveType.name}</p>
            <p className="mt-1 text-2xl font-bold text-teal-700 dark:text-teal-400">
              {b.available} <span className="text-xs font-normal text-[var(--text-secondary)]">avail</span>
            </p>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Used: {b.used} • Reserved: {b.reserved}
            </p>
          </div>
        ))}
      </div>

      {/* Apply Leave */}
      {!canApprove && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            applyMutation.mutate();
          }}
          className="rounded-2xl border bg-[var(--bg-surface)] p-6 grid gap-4 sm:grid-cols-2"
        >
          <h3 className="sm:col-span-2 font-semibold">Apply for Leave</h3>
          <div>
            <label className="block text-xs font-medium mb-1">Leave Type</label>
            <select
              value={leaveTypeId || types[0]?.id || ''}
              onChange={(e) => setLeaveTypeId(e.target.value)}
              className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
            >
              {types.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} ({t.code})
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-end">
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={isHalfDay} onChange={(e) => setIsHalfDay(e.target.checked)} />
              Half-day leave
            </label>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Start Date</label>
            <input
              type="date"
              required
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">End Date</label>
            <input
              type="date"
              required={!isHalfDay}
              disabled={isHalfDay}
              value={isHalfDay ? startDate : endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm disabled:opacity-50"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium mb-1">Reason</label>
            <input
              required
              minLength={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Reason for leave..."
              className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
            />
          </div>
          <div className="sm:col-span-2">
            <button
              type="submit"
              disabled={applyMutation.isPending}
              className="rounded-xl bg-teal-700 px-5 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
            >
              Submit Leave Request
            </button>
          </div>
        </form>
      )}

      {/* Leave Requests Table */}
      <div className="rounded-2xl border bg-[var(--bg-surface)] overflow-hidden">
        <div className="border-b px-6 py-4">
          <h3 className="font-semibold">{heading || (canApprove ? 'Team Leave Approvals' : 'My Leave History')}</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-[var(--bg-muted)]/60 text-left text-xs uppercase text-[var(--text-secondary)]">
              <tr>
                {canApprove && <th className="px-4 py-3">Employee</th>}
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Dates</th>
                <th className="px-4 py-3">Days</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {requests.map((r) => (
                <tr key={r.id}>
                  {canApprove && <td className="px-4 py-3 font-medium">{r.employee?.fullName}</td>}
                  <td className="px-4 py-3">{r.leaveType.name}</td>
                  <td className="px-4 py-3">
                    {r.startDate.slice(0, 10)} → {r.endDate.slice(0, 10)}
                  </td>
                  <td className="px-4 py-3">{r.daysCount}</td>
                  <td className="px-4 py-3">
                    <span className="rounded-full bg-[var(--bg-muted)] px-2.5 py-0.5 text-xs font-semibold">
                      {r.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 space-x-2">
                    {canApprove && r.status === 'PENDING' && (
                      <>
                        <button
                          type="button"
                          onClick={() => reviewMutation.mutate({ id: r.id, decision: 'APPROVED' })}
                          className="rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white"
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          onClick={() => reviewMutation.mutate({ id: r.id, decision: 'REJECTED' })}
                          className="rounded-lg bg-red-600 px-2.5 py-1 text-xs font-semibold text-white"
                        >
                          Reject
                        </button>
                      </>
                    )}
                    {!canApprove && (r.status === 'PENDING' || r.status === 'APPROVED') && (
                      <button
                        type="button"
                        onClick={() => cancelMutation.mutate(r.id)}
                        className="text-xs font-medium text-red-600 hover:underline"
                      >
                        Cancel
                      </button>
                    )}
                  </td>
                </tr>
              ))}
              {requests.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-center text-[var(--text-secondary)]">
                    No leave requests found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
