'use client';

import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Edit2, Eye, Search, Trash2, X } from 'lucide-react';
import { apiRequest, ApiError } from '@/lib/api';
import { notifyError, notifySuccess } from '@/lib/notify';
import {
  ConfirmModal,
  EmptyState,
  ErrorBanner,
  PageHeader,
  StatusBadge,
  TableSkeleton,
} from '@/components/ui/DesignSystem';

interface EmployeeSummary {
  id: string;
  employeeCode: string;
  fullName: string;
  email: string;
  phone?: string | null;
  employmentType: string;
  joiningDate: string;
  status: string;
  department?: { id: string; name: string } | null;
  designation?: { id: string; title: string } | null;
  reportingManager?: { id: string; fullName: string; employeeCode: string } | null;
  membership?: { role: string; isActive: boolean } | null;
  shiftAssignments?: Array<{ shift: { id: string; name: string } }>;
}

interface EmployeeDetail extends EmployeeSummary {
  dateOfBirth?: string | null;
  address?: string | null;
  workLocation?: string | null;
  probationEndDate?: string | null;
  emergencyContact?: { name?: string; relation?: string; phone?: string } | null;
  onboardingTasks?: Array<{ id: string; title: string; status: string; isMandatory: boolean }>;
  documents?: Array<{ id: string; title: string; category: string; status: string; fileName: string }>;
  leaveBalances?: Array<{ id: string; year: number; availableDays: number; usedDays: number; leaveType: { name: string; code: string } }>;
  employmentHistory?: Array<{ id: string; eventType: string; effectiveDate: string }>;
}

export function DirectoryPanel({ readOnly = false }: { readOnly?: boolean }) {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [profileTab, setProfileTab] = useState<'overview' | 'personal' | 'employment' | 'onboarding' | 'leave' | 'documents' | 'history'>('overview');
  const [editingEmp, setEditingEmp] = useState<EmployeeDetail | null>(null);
  const [deletingEmp, setDeletingEmp] = useState<EmployeeSummary | null>(null);

  const [editForm, setEditForm] = useState({
    fullName: '',
    phone: '',
    dateOfBirth: '',
    address: '',
    workLocation: '',
    departmentId: '',
    designationId: '',
    reportingManagerId: '',
    employmentType: 'FULL_TIME',
    shiftId: '',
    joiningDate: '',
    probationEndDate: '',
    effectiveDate: new Date().toISOString().slice(0, 10),
    ecName: '',
    ecRelation: '',
    ecPhone: '',
  });

  const dirQuery = useQuery({
    queryKey: ['employees', search, deptFilter, statusFilter],
    queryFn: () => {
      const q = new URLSearchParams({ pageSize: '100' });
      if (search.trim()) q.set('search', search.trim());
      if (deptFilter) q.set('departmentId', deptFilter);
      if (statusFilter) q.set('status', statusFilter);
      return apiRequest<{ employees: EmployeeSummary[]; total: number }>(`/employees?${q.toString()}`);
    },
  });

  const deptsQuery = useQuery({
    queryKey: ['org-departments'],
    queryFn: () => apiRequest<{ departments: Array<{ id: string; name: string }> }>('/org/departments'),
  });
  const desigsQuery = useQuery({
    queryKey: ['org-designations'],
    queryFn: () => apiRequest<{ designations: Array<{ id: string; title: string; departmentId?: string | null }> }>('/org/designations'),
  });
  const shiftsQuery = useQuery({
    queryKey: ['org-shifts'],
    queryFn: () => apiRequest<{ shifts: Array<{ id: string; name: string }> }>('/attendance/shifts'),
  });
  const managersQuery = useQuery({
    queryKey: ['eligible-managers'],
    queryFn: () => apiRequest<{ managers: Array<{ id: string; fullName: string; employeeCode: string }> }>('/employees/eligible-managers'),
  });

  const detailQuery = useQuery({
    queryKey: ['employee-detail', selectedId],
    enabled: Boolean(selectedId),
    queryFn: () => apiRequest<{ employee: EmployeeDetail }>(`/employees/${selectedId}`),
  });

  const filteredDesignations = useMemo(() => {
    const all = desigsQuery.data?.designations ?? [];
    if (!editForm.departmentId) return all;
    return all.filter((d) => !d.departmentId || d.departmentId === editForm.departmentId);
  }, [desigsQuery.data, editForm.departmentId]);

  const employees = useMemo(() => {
    const raw = dirQuery.data?.employees ?? [];
    if (!roleFilter) return raw;
    return raw.filter((e) => e.membership?.role === roleFilter);
  }, [dirQuery.data, roleFilter]);

  const openEdit = async (emp: EmployeeSummary) => {
    try {
      const res = await apiRequest<{ employee: EmployeeDetail }>(`/employees/${emp.id}`);
      const d = res.employee;
      setEditingEmp(d);
      setEditForm({
        fullName: d.fullName || '',
        phone: d.phone || '',
        dateOfBirth: d.dateOfBirth ? d.dateOfBirth.slice(0, 10) : '',
        address: d.address || '',
        workLocation: d.workLocation || '',
        departmentId: d.department?.id || '',
        designationId: d.designation?.id || '',
        reportingManagerId: d.reportingManager?.id || '',
        employmentType: d.employmentType || 'FULL_TIME',
        shiftId: d.shiftAssignments?.[0]?.shift?.id || '',
        joiningDate: d.joiningDate ? d.joiningDate.slice(0, 10) : '',
        probationEndDate: d.probationEndDate ? d.probationEndDate.slice(0, 10) : '',
        effectiveDate: new Date().toISOString().slice(0, 10),
        ecName: d.emergencyContact?.name || '',
        ecRelation: d.emergencyContact?.relation || '',
        ecPhone: d.emergencyContact?.phone || '',
      });
    } catch (err) {
      notifyError(err instanceof ApiError ? err.message : 'Failed to load employee details.');
    }
  };

  const updateMutation = useMutation({
    mutationFn: () =>
      apiRequest(`/employees/${editingEmp!.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          fullName: editForm.fullName.trim(),
          phone: editForm.phone.trim() || null,
          dateOfBirth: editForm.dateOfBirth || null,
          address: editForm.address.trim() || null,
          workLocation: editForm.workLocation.trim() || null,
          departmentId: editForm.departmentId || null,
          designationId: editForm.designationId || null,
          reportingManagerId: editForm.reportingManagerId || null,
          employmentType: editForm.employmentType,
          shiftId: editForm.shiftId || null,
          joiningDate: editForm.joiningDate || undefined,
          probationEndDate: editForm.probationEndDate || null,
          effectiveDate: editForm.effectiveDate || undefined,
          emergencyContact:
            editForm.ecName.trim() && editForm.ecPhone.trim()
              ? {
                  name: editForm.ecName.trim(),
                  relation: editForm.ecRelation.trim() || 'Family',
                  phone: editForm.ecPhone.trim(),
                }
              : null,
        }),
      }),
    onSuccess: () => {
      notifySuccess('Employee record updated successfully');
      setEditingEmp(null);
      void qc.invalidateQueries({ queryKey: ['employees'] });
      void qc.invalidateQueries({ queryKey: ['employee-detail'] });
      void qc.invalidateQueries({ queryKey: ['eligible-managers'] });
    },
    onError: (err) => notifyError(err instanceof ApiError ? err.message : 'Unable to update employee'),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiRequest(`/employees/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      notifySuccess('Unactivated employee record deleted');
      setDeletingEmp(null);
      void qc.invalidateQueries({ queryKey: ['employees'] });
    },
    onError: (err) => notifyError(err instanceof ApiError ? err.message : 'Cannot delete employee'),
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Employee Directory"
        subtitle="Search, view profiles, and manage employee assignments across your organization."
      />

      <div className="rounded-2xl border bg-[var(--bg-surface)] p-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--text-secondary)]" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, email, or code..."
            className="w-full rounded-xl border bg-[var(--bg-canvas)] pl-9 pr-3 py-2 text-sm"
          />
        </div>
        <select
          value={deptFilter}
          onChange={(e) => setDeptFilter(e.target.value)}
          className="rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
        >
          <option value="">All Departments</option>
          {(deptsQuery.data?.departments ?? []).map((d) => (
            <option key={d.id} value={d.id}>{d.name}</option>
          ))}
        </select>
        <select
          value={roleFilter}
          onChange={(e) => setRoleFilter(e.target.value)}
          className="rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
        >
          <option value="">All Roles</option>
          <option value="COMPANY_ADMIN">Company Admin</option>
          <option value="HR_OFFICER">HR Officer</option>
          <option value="MANAGER">Manager</option>
          <option value="PAYROLL_SPECIALIST">Payroll Specialist</option>
          <option value="EMPLOYEE">Employee</option>
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
        >
          <option value="">All Statuses</option>
          <option value="ACTIVE">Active</option>
          <option value="ONBOARDING">Onboarding</option>
          <option value="INVITED">Invited</option>
          <option value="ON_NOTICE">On Notice</option>
          <option value="OFFBOARDED">Offboarded</option>
        </select>
      </div>

      {dirQuery.isLoading ? (
        <TableSkeleton rows={6} cols={7} />
      ) : dirQuery.isError ? (
        <ErrorBanner message="Failed to load employee directory." onRetry={() => void dirQuery.refetch()} />
      ) : employees.length === 0 ? (
        <EmptyState title="No matching employees" description="Try clearing your filters or invite a new employee." />
      ) : (
        <div className="rounded-2xl border bg-[var(--bg-surface)] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-[var(--bg-elevated)] text-left text-xs uppercase text-[var(--text-secondary)]">
                <tr>
                  <th className="px-4 py-3">Employee</th>
                  <th className="px-4 py-3">Code</th>
                  <th className="px-4 py-3">Department / Designation</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Manager</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {employees.map((e) => (
                  <tr key={e.id} className="hover:bg-[var(--bg-elevated)]/60">
                    <td className="px-4 py-3">
                      <p className="font-medium">{e.fullName}</p>
                      <p className="text-xs text-[var(--text-secondary)]">{e.email}</p>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs">{e.employeeCode}</td>
                    <td className="px-4 py-3">
                      <p className="font-medium">{e.department?.name || '—'}</p>
                      <p className="text-xs text-[var(--text-secondary)]">
                        {e.designation?.title || 'Designation not assigned'}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-xs">{e.membership?.role?.replace(/_/g, ' ') || 'EMPLOYEE'}</td>
                    <td className="px-4 py-3 text-xs">
                      {e.reportingManager ? `${e.reportingManager.fullName}` : '—'}
                    </td>
                    <td className="px-4 py-3"><StatusBadge status={e.status} /></td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedId(e.id);
                            setProfileTab('overview');
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs hover:bg-[var(--bg-muted)]"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          View
                        </button>
                        {!readOnly && e.membership?.role !== 'COMPANY_ADMIN' && (
                          <button
                            type="button"
                            onClick={() => void openEdit(e)}
                            className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs hover:bg-[var(--bg-muted)]"
                          >
                            <Edit2 className="h-3.5 w-3.5" />
                            Edit
                          </button>
                        )}
                        {!readOnly && e.status === 'INVITED' && (
                          <button
                            type="button"
                            onClick={() => setDeletingEmp(e)}
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-300 px-2.5 py-1 text-xs text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Delete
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

      {/* Profile Drawer / Modal */}
      {selectedId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="max-w-3xl w-full max-h-[88vh] overflow-y-auto rounded-2xl border bg-[var(--bg-surface)] p-6 space-y-5 shadow-2xl">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-lg font-bold">{detailQuery.data?.employee.fullName || 'Employee Profile'}</h3>
                <p className="text-xs text-[var(--text-secondary)]">
                  {detailQuery.data?.employee.employeeCode} • {detailQuery.data?.employee.email}
                </p>
              </div>
              <button type="button" onClick={() => setSelectedId(null)} className="rounded-lg p-1 hover:bg-[var(--bg-muted)]">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex flex-wrap gap-2 border-b pb-3">
              {(['overview', 'personal', 'employment', 'onboarding', 'leave', 'documents', 'history'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setProfileTab(t)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold capitalize ${
                    profileTab === t ? 'btn-primary' : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>

            {detailQuery.isLoading ? (
              <TableSkeleton rows={4} cols={2} />
            ) : detailQuery.data?.employee ? (
              <div className="text-sm space-y-3">
                {profileTab === 'overview' && (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <p><span className="text-[var(--text-secondary)]">Department:</span> <strong>{detailQuery.data.employee.department?.name || '—'}</strong></p>
                    <p><span className="text-[var(--text-secondary)]">Designation:</span> <strong>{detailQuery.data.employee.designation?.title || '—'}</strong></p>
                    <p><span className="text-[var(--text-secondary)]">Role:</span> <strong>{detailQuery.data.employee.membership?.role?.replace(/_/g, ' ') || 'EMPLOYEE'}</strong></p>
                    <p><span className="text-[var(--text-secondary)]">Manager:</span> <strong>{detailQuery.data.employee.reportingManager?.fullName || '—'}</strong></p>
                    <p><span className="text-[var(--text-secondary)]">Shift:</span> <strong>{detailQuery.data.employee.shiftAssignments?.[0]?.shift?.name || '—'}</strong></p>
                    <p><span className="text-[var(--text-secondary)]">Status:</span> <StatusBadge status={detailQuery.data.employee.status} /></p>
                  </div>
                )}
                {profileTab === 'personal' && (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <p><span className="text-[var(--text-secondary)]">Phone:</span> <strong>{detailQuery.data.employee.phone || '—'}</strong></p>
                    <p><span className="text-[var(--text-secondary)]">Date of Birth:</span> <strong>{detailQuery.data.employee.dateOfBirth?.slice(0, 10) || '—'}</strong></p>
                    <p className="sm:col-span-2"><span className="text-[var(--text-secondary)]">Address:</span> <strong>{detailQuery.data.employee.address || '—'}</strong></p>
                    <p className="sm:col-span-2"><span className="text-[var(--text-secondary)]">Emergency Contact:</span> <strong>{detailQuery.data.employee.emergencyContact?.name ? `${detailQuery.data.employee.emergencyContact.name} (${detailQuery.data.employee.emergencyContact.phone})` : '—'}</strong></p>
                  </div>
                )}
                {profileTab === 'employment' && (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <p><span className="text-[var(--text-secondary)]">Employee Code:</span> <strong className="font-mono">{detailQuery.data.employee.employeeCode}</strong></p>
                    <p><span className="text-[var(--text-secondary)]">Employment Type:</span> <strong>{detailQuery.data.employee.employmentType.replace(/_/g, ' ')}</strong></p>
                    <p><span className="text-[var(--text-secondary)]">Joining Date:</span> <strong>{new Date(detailQuery.data.employee.joiningDate).toLocaleDateString()}</strong></p>
                    <p><span className="text-[var(--text-secondary)]">Probation End:</span> <strong>{detailQuery.data.employee.probationEndDate ? new Date(detailQuery.data.employee.probationEndDate).toLocaleDateString() : '—'}</strong></p>
                    <p><span className="text-[var(--text-secondary)]">Work Location:</span> <strong>{detailQuery.data.employee.workLocation || '—'}</strong></p>
                  </div>
                )}
                {profileTab === 'onboarding' && (
                  <div className="space-y-2">
                    {(detailQuery.data.employee.onboardingTasks ?? []).length === 0 ? (
                      <p className="text-[var(--text-secondary)]">No onboarding tasks assigned.</p>
                    ) : (
                      detailQuery.data.employee.onboardingTasks!.map((t) => (
                        <div key={t.id} className="flex items-center justify-between rounded-xl border p-3">
                          <span>{t.title}</span>
                          <StatusBadge status={t.status} />
                        </div>
                      ))
                    )}
                  </div>
                )}
                {profileTab === 'leave' && (
                  <div className="space-y-2">
                    {(detailQuery.data.employee.leaveBalances ?? []).map((b) => (
                      <div key={b.id} className="flex items-center justify-between rounded-xl border p-3">
                        <span>{b.leaveType.name} ({b.year})</span>
                        <span>Available: <strong>{b.availableDays}</strong> | Used: <strong>{b.usedDays}</strong></span>
                      </div>
                    ))}
                  </div>
                )}
                {profileTab === 'documents' && (
                  <div className="space-y-2">
                    {(detailQuery.data.employee.documents ?? []).map((doc) => (
                      <div key={doc.id} className="flex items-center justify-between rounded-xl border p-3">
                        <div>
                          <p className="font-medium">{doc.title}</p>
                          <p className="text-xs text-[var(--text-secondary)]">{doc.fileName}</p>
                        </div>
                        <StatusBadge status={doc.status} />
                      </div>
                    ))}
                  </div>
                )}
                {profileTab === 'history' && (
                  <div className="space-y-2">
                    {(detailQuery.data.employee.employmentHistory ?? []).map((h) => (
                      <div key={h.id} className="flex items-center justify-between rounded-xl border p-3">
                        <span className="font-medium">{h.eventType.replace(/_/g, ' ')}</span>
                        <span className="text-xs text-[var(--text-secondary)]">{new Date(h.effectiveDate).toLocaleDateString()}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : null}
          </div>
        </div>
      )}

      {/* Edit Employee Modal */}
      {editingEmp && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              updateMutation.mutate();
            }}
            className="max-w-3xl w-full max-h-[90vh] overflow-y-auto rounded-2xl border bg-[var(--bg-surface)] p-6 space-y-5 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold">Edit Employee — {editingEmp.fullName}</h3>
                <p className="text-xs text-[var(--text-secondary)] font-mono">Employee Code (Read-Only): {editingEmp.employeeCode}</p>
              </div>
              <button type="button" onClick={() => setEditingEmp(null)} className="rounded-lg p-1 hover:bg-[var(--bg-muted)]">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Full Name *</label>
                <input required value={editForm.fullName} onChange={(e) => setEditForm((f) => ({ ...f, fullName: e.target.value }))} className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Phone Number</label>
                <input value={editForm.phone} onChange={(e) => setEditForm((f) => ({ ...f, phone: e.target.value }))} className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Date of Birth</label>
                <input type="date" value={editForm.dateOfBirth} onChange={(e) => setEditForm((f) => ({ ...f, dateOfBirth: e.target.value }))} className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm" />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Address</label>
                <input value={editForm.address} onChange={(e) => setEditForm((f) => ({ ...f, address: e.target.value }))} className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Work Location</label>
                <input value={editForm.workLocation} onChange={(e) => setEditForm((f) => ({ ...f, workLocation: e.target.value }))} className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Department</label>
                <select
                  value={editForm.departmentId}
                  onChange={(e) => {
                    const nextDept = e.target.value;
                    setEditForm((f) => ({ ...f, departmentId: nextDept, designationId: '' }));
                  }}
                  className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                >
                  <option value="">Select department</option>
                  {(deptsQuery.data?.departments ?? []).map((d) => (
                    <option key={d.id} value={d.id}>{d.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Designation</label>
                <select
                  value={editForm.designationId}
                  onChange={(e) => setEditForm((f) => ({ ...f, designationId: e.target.value }))}
                  className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                >
                  <option value="">Select designation</option>
                  {filteredDesignations.map((dg) => (
                    <option key={dg.id} value={dg.id}>{dg.title}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Reporting Manager</label>
                <select
                  value={editForm.reportingManagerId}
                  onChange={(e) => setEditForm((f) => ({ ...f, reportingManagerId: e.target.value }))}
                  className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                >
                  <option value="">No reporting manager</option>
                  {(managersQuery.data?.managers ?? [])
                    .filter((m) => m.id !== editingEmp.id)
                    .map((m) => (
                      <option key={m.id} value={m.id}>{m.fullName} ({m.employeeCode})</option>
                    ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Employment Type</label>
                <select value={editForm.employmentType} onChange={(e) => setEditForm((f) => ({ ...f, employmentType: e.target.value }))} className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm">
                  <option value="FULL_TIME">Full Time</option>
                  <option value="PART_TIME">Part Time</option>
                  <option value="CONTRACT">Contract</option>
                  <option value="INTERN">Intern</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Assigned Shift</label>
                <select value={editForm.shiftId} onChange={(e) => setEditForm((f) => ({ ...f, shiftId: e.target.value }))} className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm">
                  <option value="">Keep current shift</option>
                  {(shiftsQuery.data?.shifts ?? []).map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Joining Date</label>
                <input type="date" value={editForm.joiningDate} onChange={(e) => setEditForm((f) => ({ ...f, joiningDate: e.target.value }))} className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Probation End Date</label>
                <input type="date" value={editForm.probationEndDate} onChange={(e) => setEditForm((f) => ({ ...f, probationEndDate: e.target.value }))} className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Effective Date</label>
                <input type="date" value={editForm.effectiveDate} onChange={(e) => setEditForm((f) => ({ ...f, effectiveDate: e.target.value }))} className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Emergency Contact Name</label>
                <input value={editForm.ecName} onChange={(e) => setEditForm((f) => ({ ...f, ecName: e.target.value }))} className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Emergency Contact Phone</label>
                <input value={editForm.ecPhone} onChange={(e) => setEditForm((f) => ({ ...f, ecPhone: e.target.value }))} className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm" />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditingEmp(null)} className="rounded-xl border px-4 py-2 text-sm font-medium">Cancel</button>
              <button type="submit" disabled={updateMutation.isPending} className="rounded-xl btn-primary px-5 py-2 text-sm font-semibold disabled:opacity-60">
                {updateMutation.isPending ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}

      {deletingEmp && (
        <ConfirmModal
          open={Boolean(deletingEmp)}
          title={`Delete ${deletingEmp.fullName}?`}
          description="This will remove the unactivated invited employee record. Activated employees cannot be deleted."
          confirmLabel="Delete Employee"
          destructive
          loading={deleteMutation.isPending}
          onConfirm={() => deleteMutation.mutate(deletingEmp.id)}
          onCancel={() => setDeletingEmp(null)}
        />
      )}
    </div>
  );
}
