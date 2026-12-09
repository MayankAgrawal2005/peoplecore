'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { RefreshCw, Send, XCircle } from 'lucide-react';
import { apiRequest, ApiError } from '@/lib/api';

interface InvitationItem {
  id: string;
  fullName: string;
  email: string;
  employeeCode: string;
  role: string;
  status: string;
  expiresAt: string;
}

export function InvitationsPanel({ allowStaffRoles = false }: { allowStaffRoles?: boolean }) {
  const qc = useQueryClient();
  const [form, setForm] = useState({
    fullName: '',
    email: '',
    employeeCode: '',
    role: 'EMPLOYEE',
    joiningDate: new Date().toISOString().slice(0, 10),
  });

  const { data } = useQuery({
    queryKey: ['invitations'],
    queryFn: () => apiRequest<{ invitations: InvitationItem[] }>('/invitations'),
  });

  const inviteMutation = useMutation({
    mutationFn: () =>
      apiRequest<{ deliveryMessage: string }>('/invitations', {
        method: 'POST',
        body: JSON.stringify(form),
      }),
    onSuccess: (res) => {
      toast.success(res.deliveryMessage);
      setForm((f) => ({ ...f, fullName: '', email: '', employeeCode: '' }));
      void qc.invalidateQueries({ queryKey: ['invitations'] });
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Invitation failed'),
  });

  const actionMutation = useMutation({
    mutationFn: ({ id, action }: { id: string; action: 'resend' | 'revoke' }) =>
      apiRequest(`/invitations/${id}/${action}`, { method: 'POST' }),
    onSuccess: () => {
      toast.success('Invitation updated');
      void qc.invalidateQueries({ queryKey: ['invitations'] });
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Action failed'),
  });

  const invitations = data?.invitations ?? [];

  return (
    <div className="space-y-6">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          inviteMutation.mutate();
        }}
        className="rounded-2xl border bg-[var(--bg-surface)] p-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
      >
        <h3 className="sm:col-span-2 lg:col-span-3 font-semibold">Send Staff / Employee Invitation</h3>
        <input
          required
          placeholder="Full Name"
          value={form.fullName}
          onChange={(e) => setForm((f) => ({ ...f, fullName: e.target.value }))}
          className="rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
        />
        <input
          type="email"
          required
          placeholder="Work Email"
          value={form.email}
          onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
          className="rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
        />
        <input
          required
          placeholder="Employee Code (e.g. PC-025)"
          value={form.employeeCode}
          onChange={(e) => setForm((f) => ({ ...f, employeeCode: e.target.value }))}
          className="rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
        />
        <select
          value={form.role}
          onChange={(e) => setForm((f) => ({ ...f, role: e.target.value }))}
          className="rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
        >
          <option value="EMPLOYEE">Employee</option>
          {allowStaffRoles && (
            <>
              <option value="MANAGER">Manager</option>
              <option value="HR_OFFICER">HR Officer</option>
              <option value="PAYROLL_SPECIALIST">Payroll Specialist</option>
            </>
          )}
        </select>
        <input
          type="date"
          required
          value={form.joiningDate}
          onChange={(e) => setForm((f) => ({ ...f, joiningDate: e.target.value }))}
          className="rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
        />
        <button
          type="submit"
          disabled={inviteMutation.isPending}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
        >
          <Send className="h-4 w-4" />
          {inviteMutation.isPending ? 'Sending...' : 'Send Invitation'}
        </button>
      </form>

      <div className="rounded-2xl border bg-[var(--bg-surface)] overflow-hidden">
        <div className="border-b px-6 py-4">
          <h3 className="font-semibold">Invitation Delivery Status</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-[var(--bg-muted)]/60 text-left text-xs uppercase text-[var(--text-secondary)]">
              <tr>
                <th className="px-4 py-3">Name</th>
                <th className="px-4 py-3">Code</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {invitations.map((inv) => (
                <tr key={inv.id}>
                  <td className="px-4 py-3">
                    <p className="font-medium">{inv.fullName}</p>
                    <p className="text-xs text-[var(--text-secondary)]">{inv.email}</p>
                  </td>
                  <td className="px-4 py-3 font-mono text-xs">{inv.employeeCode}</td>
                  <td className="px-4 py-3">{inv.role}</td>
                  <td className="px-4 py-3">
                    <span className="rounded-full bg-[var(--bg-muted)] px-2.5 py-0.5 text-xs font-semibold">
                      {inv.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 flex gap-2">
                    {inv.status !== 'ACCEPTED' && inv.status !== 'REVOKED' && (
                      <>
                        <button
                          type="button"
                          onClick={() => actionMutation.mutate({ id: inv.id, action: 'resend' })}
                          className="inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-xs"
                        >
                          <RefreshCw className="h-3 w-3" />
                          Resend
                        </button>
                        <button
                          type="button"
                          onClick={() => actionMutation.mutate({ id: inv.id, action: 'revoke' })}
                          className="inline-flex items-center gap-1 rounded-lg border border-red-300 px-2 py-1 text-xs text-red-600"
                        >
                          <XCircle className="h-3 w-3" />
                          Revoke
                        </button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
