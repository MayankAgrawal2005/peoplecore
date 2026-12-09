'use client';

import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Info, RefreshCw, Send, Trash2, XCircle } from 'lucide-react';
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
  createdAt?: string;
}

interface DepartmentOption {
  id: string;
  name: string;
  isActive?: boolean;
}

interface DesignationOption {
  id: string;
  title: string;
  departmentId?: string | null;
  level?: number;
  isActive?: boolean;
}

interface EligibleManagerOption {
  id: string;
  fullName: string;
  employeeCode: string;
  departmentName?: string | null;
}

interface ShiftOption {
  id: string;
  name: string;
  startTime?: string;
  endTime?: string;
}

export function InvitationsPanel({ allowStaffRoles = false }: { allowStaffRoles?: boolean }) {
  const qc = useQueryClient();
  const [form, setForm] = useState({
    fullName: '',
    email: '',
    role: allowStaffRoles ? 'HR_OFFICER' : 'EMPLOYEE',
    employmentType: 'FULL_TIME',
    departmentId: '',
    designationId: '',
    reportingManagerId: '',
    shiftId: '',
    joiningDate: new Date().toISOString().slice(0, 10),
    probationEndDate: '',
  });

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['invitations'],
    queryFn: () => apiRequest<{ invitations: InvitationItem[] }>('/invitations'),
  });
  const deptsQuery = useQuery({
    queryKey: ['org-departments'],
    queryFn: () => apiRequest<{ departments: DepartmentOption[] }>('/org/departments'),
  });
  const desigsQuery = useQuery({
    queryKey: ['org-designations'],
    queryFn: () => apiRequest<{ designations: DesignationOption[] }>('/org/designations'),
  });
  const shiftsQuery = useQuery({
    queryKey: ['org-shifts'],
    queryFn: () => apiRequest<{ shifts: ShiftOption[] }>('/attendance/shifts'),
  });
  const managersQuery = useQuery({
    queryKey: ['eligible-managers'],
    queryFn: () => apiRequest<{ managers: EligibleManagerOption[] }>('/employees/eligible-managers'),
  });

  const activeDepartments = useMemo(
    () => (deptsQuery.data?.departments ?? []).filter((d) => d.isActive !== false),
    [deptsQuery.data]
  );

  const filteredDesignations = useMemo(() => {
    const all = (desigsQuery.data?.designations ?? []).filter((dg) => dg.isActive !== false);
    if (!form.departmentId) return all;
    return all.filter((dg) => !dg.departmentId || dg.departmentId === form.departmentId);
  }, [desigsQuery.data, form.departmentId]);

  const eligibleManagers = managersQuery.data?.managers ?? [];

  const inviteMutation = useMutation({
    mutationFn: () =>
      apiRequest<{ deliveryMessage: string; employeeCode?: string }>('/invitations', {
        method: 'POST',
        body: JSON.stringify({
          fullName: form.fullName.trim(),
          email: form.email.trim(),
          role: form.role,
          employmentType: form.employmentType,
          departmentId: form.departmentId || undefined,
          designationId: form.designationId || undefined,
          reportingManagerId: form.reportingManagerId || undefined,
          shiftId: form.shiftId || undefined,
          joiningDate: form.joiningDate,
          probationEndDate: form.probationEndDate || undefined,
        }),
      }),
    onSuccess: (res) => {
      notifySuccess(res.deliveryMessage || 'Invitation sent successfully');
      setForm((f) => ({
        ...f,
        fullName: '',
        email: '',
        probationEndDate: '',
      }));
      void qc.invalidateQueries({ queryKey: ['invitations'] });
      void qc.invalidateQueries({ queryKey: ['employees'] });
      void qc.invalidateQueries({ queryKey: ['setup-progress'] });
    },
    onError: (err) => notifyError(err instanceof ApiError ? err.message : 'Unable to send invitation'),
  });

  const actionMutation = useMutation({
    mutationFn: ({ id, action }: { id: string; action: 'resend' | 'revoke' | 'remove' }) =>
      action === 'remove'
        ? apiRequest(`/invitations/${id}`, { method: 'DELETE' })
        : apiRequest(`/invitations/${id}/${action}`, { method: 'POST' }),
    onSuccess: (_, vars) => {
      const msg =
        vars.action === 'resend'
          ? 'Invitation resent'
          : vars.action === 'revoke'
          ? 'Invitation revoked'
          : 'Invitation removed';
      notifySuccess(msg);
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
        className="rounded-2xl border bg-[var(--bg-surface)] p-6 space-y-5"
      >
        <div className="flex items-start gap-2.5 rounded-xl border border-blue-500/20 bg-blue-500/5 px-3.5 py-2.5 text-xs text-[var(--text-secondary)]">
          <Info className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400 mt-0.5" />
          <span>
            Employee codes are generated automatically using your organization prefix and sequence (e.g.{' '}
            <span className="font-mono font-semibold text-[var(--text-primary)]">ORG-EMP-0002</span>).
          </span>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <label htmlFor="inv-fullname" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
              Full Name *
            </label>
            <input
              id="inv-fullname"
              required
              placeholder="e.g. Priya Sharma"
              value={form.fullName}
              onChange={(e) => setForm((f) => ({ ...f, fullName: e.target.value }))}
              className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label htmlFor="inv-email" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
              Work Email *
            </label>
            <input
              id="inv-email"
              type="email"
              required
              placeholder="priya@company.com"
              value={form.email}
              onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
              className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label htmlFor="inv-role" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
              Application Role *
            </label>
            <select
              id="inv-role"
              value={form.role}
              onChange={(e) => setForm((f) => ({ ...f, role: e.target.value }))}
              className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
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
          </div>

          <div>
            <label htmlFor="inv-emptype" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
              Employment Type *
            </label>
            <select
              id="inv-emptype"
              value={form.employmentType}
              onChange={(e) => setForm((f) => ({ ...f, employmentType: e.target.value }))}
              className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
            >
              <option value="FULL_TIME">Full Time</option>
              <option value="PART_TIME">Part Time</option>
              <option value="CONTRACT">Contract</option>
              <option value="INTERN">Intern</option>
            </select>
          </div>

          <div>
            <label htmlFor="inv-dept" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
              Department
            </label>
            <select
              id="inv-dept"
              value={form.departmentId}
              onChange={(e) => {
                const nextDeptId = e.target.value;
                setForm((f) => {
                  const currentDesig = (desigsQuery.data?.designations ?? []).find((d) => d.id === f.designationId);
                  const keepDesig =
                    currentDesig && (!nextDeptId || !currentDesig.departmentId || currentDesig.departmentId === nextDeptId);
                  return {
                    ...f,
                    departmentId: nextDeptId,
                    designationId: keepDesig ? f.designationId : '',
                  };
                });
              }}
              className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
            >
              <option value="">Select department (Optional)</option>
              {activeDepartments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="inv-desig" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
              Designation
            </label>
            <select
              id="inv-desig"
              value={form.designationId}
              onChange={(e) => setForm((f) => ({ ...f, designationId: e.target.value }))}
              className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
            >
              <option value="">
                {filteredDesignations.length === 0
                  ? 'No designations for selected department'
                  : 'Select designation (Optional)'}
              </option>
              {filteredDesignations.map((dg) => (
                <option key={dg.id} value={dg.id}>
                  {dg.title}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="inv-manager" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
              Reporting Manager
            </label>
            <select
              id="inv-manager"
              value={form.reportingManagerId}
              onChange={(e) => setForm((f) => ({ ...f, reportingManagerId: e.target.value }))}
              className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
            >
              <option value="">
                {eligibleManagers.length === 0
                  ? 'No active reporting managers available.'
                  : 'Select active manager (Optional)'}
              </option>
              {eligibleManagers.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.fullName} ({emp.employeeCode})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="inv-shift" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
              Assigned Shift
            </label>
            <select
              id="inv-shift"
              value={form.shiftId}
              onChange={(e) => setForm((f) => ({ ...f, shiftId: e.target.value }))}
              className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
            >
              <option value="">Select shift (Optional)</option>
              {(shiftsQuery.data?.shifts ?? []).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                  {s.startTime && s.endTime ? ` (${s.startTime} - ${s.endTime})` : ''}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="inv-joining" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
              Joining Date *
            </label>
            <input
              id="inv-joining"
              type="date"
              required
              value={form.joiningDate}
              onChange={(e) => setForm((f) => ({ ...f, joiningDate: e.target.value }))}
              className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label htmlFor="inv-probation" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
              Probation End Date (Optional)
            </label>
            <input
              id="inv-probation"
              type="date"
              value={form.probationEndDate}
              onChange={(e) => setForm((f) => ({ ...f, probationEndDate: e.target.value }))}
              className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={inviteMutation.isPending}
            className="inline-flex items-center justify-center gap-2 rounded-xl btn-primary px-5 py-2.5 text-sm font-semibold disabled:opacity-60"
          >
            <Send className="h-4 w-4" />
            {inviteMutation.isPending ? 'Sending Invitation...' : 'Send Invitation'}
          </button>
        </div>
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
                  <th className="px-4 py-3">Employee Code</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Delivery Status</th>
                  <th className="px-4 py-3">Expires</th>
                  <th className="px-4 py-3 text-right">Actions</th>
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
                    <td className="px-4 py-3">
                      <StatusBadge status={inv.status} />
                    </td>
                    <td className="px-4 py-3 text-xs text-[var(--text-secondary)]">
                      {new Date(inv.expiresAt).toLocaleDateString()}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-2">
                        {inv.status !== 'ACCEPTED' && inv.status !== 'REVOKED' && (
                          <>
                            <button
                              type="button"
                              disabled={actionMutation.isPending}
                              onClick={() => actionMutation.mutate({ id: inv.id, action: 'resend' })}
                              className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs hover:bg-[var(--bg-muted)]"
                            >
                              <RefreshCw className="h-3 w-3" />
                              Resend
                            </button>
                            <button
                              type="button"
                              disabled={actionMutation.isPending}
                              onClick={() => actionMutation.mutate({ id: inv.id, action: 'revoke' })}
                              className="inline-flex items-center gap-1 rounded-lg border border-rose-300 px-2.5 py-1 text-xs text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                            >
                              <XCircle className="h-3 w-3" />
                              Revoke
                            </button>
                          </>
                        )}
                        {(inv.status === 'REVOKED' || inv.status === 'EXPIRED') && (
                          <button
                            type="button"
                            disabled={actionMutation.isPending}
                            onClick={() => actionMutation.mutate({ id: inv.id, action: 'remove' })}
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-300 px-2.5 py-1 text-xs text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                          >
                            <Trash2 className="h-3 w-3" />
                            Remove
                          </button>
                        )}
                      </div>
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
