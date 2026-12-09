'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { RefreshCw, Send, XCircle } from 'lucide-react';
import { apiRequest, ApiError } from '@/lib/api';
import { notifyError, notifySuccess } from '@/lib/notify';
import { EmptyState, ErrorBanner, PageHeader, StatusBadge, TableSkeleton } from '@/components/ui/DesignSystem';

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
    role: allowStaffRoles ? 'HR_OFFICER' : 'EMPLOYEE',
    departmentId: '',
    designationId: '',
    reportingManagerId: '',
    shiftId: '',
    joiningDate: new Date().toISOString().slice(0, 10),
  });

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['invitations'],
    queryFn: () => apiRequest<{ invitations: InvitationItem[] }>('/invitations'),
  });
  const deptsQuery = useQuery({
    queryKey: ['org-departments'],
    queryFn: () => apiRequest<{ departments: Array<{ id: string; name: string }> }>('/org/departments'),
  });
  const desigsQuery = useQuery({
    queryKey: ['org-designations'],
    queryFn: () => apiRequest<{ designations: Array<{ id: string; title: string }> }>('/org/designations'),
  });
  const shiftsQuery = useQuery({
    queryKey: ['org-shifts'],
    queryFn: () => apiRequest<{ shifts: Array<{ id: string; name: string }> }>('/attendance/shifts'),
  });
  const empsQuery = useQuery({
    queryKey: ['employees-select'],
    queryFn: () => apiRequest<{ employees: Array<{ id: string; fullName: string; employeeCode: string }> }>('/employees?pageSize=50'),
  });

  const inviteMutation = useMutation({
    mutationFn: () =>
      apiRequest<{ deliveryMessage: string }>('/invitations', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          departmentId: form.departmentId || undefined,
          designationId: form.designationId || undefined,
          reportingManagerId: form.reportingManagerId || undefined,
          shiftId: form.shiftId || undefined,
        }),
      }),
    onSuccess: (res) => {
      notifySuccess(res.deliveryMessage || 'Invitation sent successfully');
      setForm((f) => ({ ...f, fullName: '', email: '', employeeCode: '' }));
      void qc.invalidateQueries({ queryKey: ['invitations'] });
      void qc.invalidateQueries({ queryKey: ['employees'] });
      void qc.invalidateQueries({ queryKey: ['setup-progress'] });
    },
    onError: (err) => notifyError(err instanceof ApiError ? err.message : 'Unable to send invitation'),
  });

  const actionMutation = useMutation({
    mutationFn: ({ id, action }: { id: string; action: 'resend' | 'revoke' }) =>
      apiRequest(`/invitations/${id}/${action}`, { method: 'POST' }),
    onSuccess: (_, vars) => {
      notifySuccess(vars.action === 'resend' ? 'Invitation resent' : 'Invitation revoked');
      void qc.invalidateQueries({ queryKey: ['invitations'] });
    },
    onError: (err) => notifyError(err instanceof ApiError ? err.message : 'Unable to update invitation'),
  });

  const invitations = data?.invitations ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        title={allowStaffRoles ? 'Staff Invitations' : 'Employee Invitations'}
        subtitle={
          allowStaffRoles
            ? 'Invite HR Officers, Managers, Payroll Specialists, and Company Administrators.'
            : 'Invite employees and assign their department, designation, manager, and shift.'
        }
      />

      <form
        onSubmit={(e) => {
          e.preventDefault();
          inviteMutation.mutate();
        }}
        className="rounded-2xl border bg-[var(--bg-surface)] p-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
      >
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
          onChange={(e) => setForm((f) => ({ ...f, employeeCode: e.target.value.toUpperCase() }))}
          className="rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
        />
        <select
          value={form.role}
          onChange={(e) => setForm((f) => ({ ...f, role: e.target.value }))}
          className="rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
        >
          {allowStaffRoles ? (
            <>
              <option value="HR_OFFICER">HR Officer</option>
              <option value="MANAGER">Manager</option>
              <option value="PAYROLL_SPECIALIST">Payroll Specialist</option>
              <option value="COMPANY_ADMIN">Company Administrator</option>
            </>
          ) : (
            <option value="EMPLOYEE">Employee</option>
          )}
        </select>

        <select
          value={form.departmentId}
          onChange={(e) => setForm((f) => ({ ...f, departmentId: e.target.value }))}
          className="rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
        >
          <option value="">Department (Optional)</option>
          {(deptsQuery.data?.departments ?? []).map((d) => (
            <option key={d.id} value={d.id}>{d.name}</option>
          ))}
        </select>

        <select
          value={form.designationId}
          onChange={(e) => setForm((f) => ({ ...f, designationId: e.target.value }))}
          className="rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
        >
          <option value="">Designation (Optional)</option>
          {(desigsQuery.data?.designations ?? []).map((dg) => (
            <option key={dg.id} value={dg.id}>{dg.title}</option>
          ))}
        </select>

        <select
          value={form.reportingManagerId}
          onChange={(e) => setForm((f) => ({ ...f, reportingManagerId: e.target.value }))}
          className="rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
        >
          <option value="">Reporting Manager (Optional)</option>
          {(empsQuery.data?.employees ?? []).map((emp) => (
            <option key={emp.id} value={emp.id}>{emp.fullName} ({emp.employeeCode})</option>
          ))}
        </select>

        <select
          value={form.shiftId}
          onChange={(e) => setForm((f) => ({ ...f, shiftId: e.target.value }))}
          className="rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
        >
          <option value="">Shift (Optional)</option>
          {(shiftsQuery.data?.shifts ?? []).map((s) => (
            <option key={s.id} value={s.id}>{s.name}</option>
          ))}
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
          className="inline-flex items-center justify-center gap-2 rounded-xl btn-primary px-4 py-2 text-sm font-semibold disabled:opacity-60"
        >
          <Send className="h-4 w-4" />
          {inviteMutation.isPending ? 'Sending Invitation...' : 'Send Invitation'}
        </button>
      </form>

      {isLoading ? (
        <TableSkeleton rows={4} cols={5} />
      ) : isError ? (
        <ErrorBanner message="Failed to load invitations." onRetry={() => void refetch()} />
      ) : invitations.length === 0 ? (
        <EmptyState
          title="No invitations sent yet"
          description="Send an invitation above to onboard staff and employees via secure email activation."
        />
      ) : (
        <div className="rounded-2xl border bg-[var(--bg-surface)] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-[var(--bg-elevated)] text-left text-xs uppercase text-[var(--text-secondary)]">
                <tr>
                  <th className="px-4 py-3">Name</th>
                  <th className="px-4 py-3">Code</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Delivery Status</th>
                  <th className="px-4 py-3">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {invitations.map((inv) => (
                  <tr key={inv.id} className="hover:bg-[var(--bg-elevated)]/60">
                    <td className="px-4 py-3">
                      <p className="font-medium">{inv.fullName}</p>
                      <p className="text-xs text-[var(--text-secondary)]">{inv.email}</p>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs">{inv.employeeCode}</td>
                    <td className="px-4 py-3">{inv.role.replace(/_/g, ' ')}</td>
                    <td className="px-4 py-3"><StatusBadge status={inv.status} /></td>
                    <td className="px-4 py-3 flex gap-2">
                      {inv.status !== 'ACCEPTED' && inv.status !== 'REVOKED' && (
                        <>
                          <button
                            type="button"
                            onClick={() => actionMutation.mutate({ id: inv.id, action: 'resend' })}
                            className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs hover:bg-[var(--bg-muted)]"
                          >
                            <RefreshCw className="h-3 w-3" />
                            Resend
                          </button>
                          <button
                            type="button"
                            onClick={() => actionMutation.mutate({ id: inv.id, action: 'revoke' })}
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-300 px-2.5 py-1 text-xs text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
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
      )}
    </div>
  );
}
