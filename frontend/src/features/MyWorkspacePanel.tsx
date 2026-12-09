'use client';

import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CalendarCheck,
  ClipboardList,
  Clock,
  Eye,
  EyeOff,
  FileText,
  KeyRound,
  Receipt,
  Save,
  User,
} from 'lucide-react';
import { apiRequest, ApiError } from '@/lib/api';
import { notifyError, notifySuccess } from '@/lib/notify';
import { useAuth } from '@/providers/AppProviders';
import { PageHeader, StatusBadge, TableSkeleton } from '@/components/ui/DesignSystem';
import { AttendancePanel } from './AttendancePanel';
import { LeavePanel } from './LeavePanel';
import { PayslipsPanel } from './PayslipsPanel';
import { DocumentsPanel } from './DocumentsPanel';
import { OnboardingPanel } from './OnboardingOffboardingPanel';

interface MyEmployeeProfile {
  id: string;
  employeeCode: string;
  fullName: string;
  email: string;
  phone?: string | null;
  dateOfBirth?: string | null;
  address?: string | null;
  emergencyContact?: { name?: string; relation?: string; phone?: string } | null;
  employmentType: string;
  joiningDate: string;
  probationEndDate?: string | null;
  status: string;
  department?: { name: string } | null;
  designation?: { title: string } | null;
  reportingManager?: { fullName: string; employeeCode: string } | null;
  shiftAssignments?: Array<{ shift: { name: string; startTimeMinutes: number; endTimeMinutes: number } }>;
}

export function MyWorkspacePanel({ defaultSection = 'profile', hideTabs = false }: { defaultSection?: string; hideTabs?: boolean }) {
  const { user, organization } = useAuth();
  const qc = useQueryClient();
  const [section, setSection] = useState(defaultSection);
  const [pwForm, setPwForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [showPw, setShowPw] = useState({ cur: false, next: false, conf: false });

  const profileQuery = useQuery({
    queryKey: ['my-employee-profile', user?.employeeId],
    enabled: Boolean(user?.employeeId),
    queryFn: () => apiRequest<{ employee: MyEmployeeProfile }>(`/employees/${user!.employeeId}`),
  });

  const emp = profileQuery.data?.employee;
  const [personalForm, setPersonalForm] = useState({
    fullName: '',
    phone: '',
    dateOfBirth: '',
    address: '',
    ecName: '',
    ecRelation: '',
    ecPhone: '',
  });

  useEffect(() => {
    if (emp) {
      setPersonalForm({
        fullName: emp.fullName || '',
        phone: emp.phone || '',
        dateOfBirth: emp.dateOfBirth ? emp.dateOfBirth.slice(0, 10) : '',
        address: emp.address || '',
        ecName: emp.emergencyContact?.name || '',
        ecRelation: emp.emergencyContact?.relation || '',
        ecPhone: emp.emergencyContact?.phone || '',
      });
    }
  }, [emp]);

  const updateProfile = useMutation({
    mutationFn: () =>
      apiRequest('/employees/me/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          fullName: personalForm.fullName.trim(),
          phone: personalForm.phone.trim() || null,
          dateOfBirth: personalForm.dateOfBirth || null,
          address: personalForm.address.trim() || null,
          emergencyContact:
            personalForm.ecName.trim() && personalForm.ecPhone.trim()
              ? {
                  name: personalForm.ecName.trim(),
                  relation: personalForm.ecRelation.trim() || 'Family',
                  phone: personalForm.ecPhone.trim(),
                }
              : null,
        }),
      }),
    onSuccess: () => {
      notifySuccess('Personal profile updated successfully');
      void qc.invalidateQueries({ queryKey: ['my-employee-profile'] });
    },
    onError: (err) => notifyError(err instanceof ApiError ? err.message : 'Unable to update profile'),
  });

  const changePw = useMutation({
    mutationFn: () => apiRequest('/auth/change-password', { method: 'POST', body: JSON.stringify(pwForm) }),
    onSuccess: () => {
      notifySuccess('Password updated successfully');
      setPwForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
    },
    onError: (err) => notifyError(err instanceof ApiError ? err.message : 'Unable to update password'),
  });

  const sections = [
    { id: 'profile', label: 'My Profile', icon: User },
    { id: 'attendance', label: 'My Attendance', icon: Clock },
    { id: 'leaves', label: 'My Leaves', icon: CalendarCheck },
    { id: 'onboarding', label: 'My Onboarding', icon: ClipboardList },
    { id: 'documents', label: 'My Documents', icon: FileText },
    { id: 'payslips', label: 'My Payslips', icon: Receipt },
    { id: 'security', label: 'Account & Security', icon: KeyRound },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="My Workspace & Account Settings"
        subtitle="Manage your personal profile, self-service attendance, leaves, documents, payslips, and security."
      />

      {!hideTabs && (
        <div className="flex flex-wrap gap-2">
          {sections.map((s) => {
            const Icon = s.icon;
            const active = section === s.id;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => setSection(s.id)}
                className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                  active
                    ? 'btn-primary'
                    : 'border bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {s.label}
              </button>
            );
          })}
        </div>
      )}

      {section === 'profile' && (
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="rounded-2xl border bg-[var(--bg-surface)] p-6 space-y-4">
            <h3 className="font-semibold text-base">Employment Information (Read-Only)</h3>
            {profileQuery.isLoading ? (
              <TableSkeleton rows={4} cols={2} />
            ) : (
              <dl className="grid gap-3 sm:grid-cols-2 text-sm">
                <div>
                  <dt className="text-xs text-[var(--text-secondary)]">Employee Code</dt>
                  <dd className="font-mono font-semibold">{emp?.employeeCode || '—'}</dd>
                </div>
                <div>
                  <dt className="text-xs text-[var(--text-secondary)]">Organization</dt>
                  <dd className="font-medium">{organization?.name || '—'}</dd>
                </div>
                <div>
                  <dt className="text-xs text-[var(--text-secondary)]">Work Email</dt>
                  <dd className="font-medium">{emp?.email || user?.email}</dd>
                </div>
                <div>
                  <dt className="text-xs text-[var(--text-secondary)]">Department</dt>
                  <dd className="font-medium">{emp?.department?.name || 'Not assigned'}</dd>
                </div>
                <div>
                  <dt className="text-xs text-[var(--text-secondary)]">Designation</dt>
                  <dd className="font-medium">{emp?.designation?.title || 'Not assigned'}</dd>
                </div>
                <div>
                  <dt className="text-xs text-[var(--text-secondary)]">Reporting Manager</dt>
                  <dd className="font-medium">
                    {emp?.reportingManager
                      ? `${emp.reportingManager.fullName} (${emp.reportingManager.employeeCode})`
                      : 'Not assigned'}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-[var(--text-secondary)]">Employment Type</dt>
                  <dd className="font-medium">{emp?.employmentType?.replace(/_/g, ' ') || '—'}</dd>
                </div>
                <div>
                  <dt className="text-xs text-[var(--text-secondary)]">Joining Date</dt>
                  <dd className="font-medium">
                    {emp?.joiningDate ? new Date(emp.joiningDate).toLocaleDateString() : '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-[var(--text-secondary)]">Assigned Shift</dt>
                  <dd className="font-medium">{emp?.shiftAssignments?.[0]?.shift?.name || 'Default Shift'}</dd>
                </div>
                <div>
                  <dt className="text-xs text-[var(--text-secondary)]">Employment Status</dt>
                  <dd><StatusBadge status={emp?.status || 'ACTIVE'} /></dd>
                </div>
              </dl>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              updateProfile.mutate();
            }}
            className="rounded-2xl border bg-[var(--bg-surface)] p-6 space-y-4"
          >
            <h3 className="font-semibold text-base">Personal Information</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Full Name *</label>
                <input
                  required
                  value={personalForm.fullName}
                  onChange={(e) => setPersonalForm((f) => ({ ...f, fullName: e.target.value }))}
                  className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Phone Number</label>
                <input
                  value={personalForm.phone}
                  onChange={(e) => setPersonalForm((f) => ({ ...f, phone: e.target.value }))}
                  placeholder="+91 98765 43210"
                  className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Date of Birth</label>
                <input
                  type="date"
                  value={personalForm.dateOfBirth}
                  onChange={(e) => setPersonalForm((f) => ({ ...f, dateOfBirth: e.target.value }))}
                  className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Address</label>
                <input
                  value={personalForm.address}
                  onChange={(e) => setPersonalForm((f) => ({ ...f, address: e.target.value }))}
                  placeholder="Residential address"
                  className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Emergency Contact Name</label>
                <input
                  value={personalForm.ecName}
                  onChange={(e) => setPersonalForm((f) => ({ ...f, ecName: e.target.value }))}
                  placeholder="Contact person"
                  className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Emergency Contact Phone</label>
                <input
                  value={personalForm.ecPhone}
                  onChange={(e) => setPersonalForm((f) => ({ ...f, ecPhone: e.target.value }))}
                  placeholder="+91 90000 00000"
                  className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={updateProfile.isPending || !emp}
                className="inline-flex items-center gap-2 rounded-xl btn-primary px-4 py-2 text-sm font-semibold disabled:opacity-60"
              >
                <Save className="h-4 w-4" />
                {updateProfile.isPending ? 'Saving...' : 'Save Personal Info'}
              </button>
            </div>
          </form>
        </div>
      )}

      {section === 'attendance' && <AttendancePanel showAll={false} />}
      {section === 'leaves' && <LeavePanel canApprove={false} />}
      {section === 'onboarding' && <OnboardingPanel isHr={false} />}
      {section === 'documents' && <DocumentsPanel scope="self" />}
      {section === 'payslips' && <PayslipsPanel scope="self" />}

      {section === 'security' && (
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="rounded-2xl border bg-[var(--bg-surface)] p-6 space-y-3 text-sm">
            <h3 className="font-semibold text-base">Account Information</h3>
            <p><span className="text-[var(--text-secondary)]">Name:</span> <strong>{user?.fullName}</strong></p>
            <p><span className="text-[var(--text-secondary)]">Email:</span> <strong>{user?.email}</strong></p>
            <p><span className="text-[var(--text-secondary)]">Organization:</span> <strong>{organization?.name}</strong></p>
            <p><span className="text-[var(--text-secondary)]">Role:</span> <StatusBadge status={user?.role || 'EMPLOYEE'} /></p>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (pwForm.newPassword !== pwForm.confirmPassword) {
                notifyError('New passwords do not match.');
                return;
              }
              changePw.mutate();
            }}
            className="rounded-2xl border bg-[var(--bg-surface)] p-6 space-y-4"
          >
            <h3 className="font-semibold text-base flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-blue-600" />
              Change Password
            </h3>
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Current Password *</label>
              <div className="relative">
                <input
                  type={showPw.cur ? 'text' : 'password'}
                  required
                  value={pwForm.currentPassword}
                  onChange={(e) => setPwForm((f) => ({ ...f, currentPassword: e.target.value }))}
                  className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 pr-10 text-sm"
                />
                <button
                  type="button"
                  onClick={() => setShowPw((s) => ({ ...s, cur: !s.cur }))}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--text-secondary)]"
                >
                  {showPw.cur ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">New Password *</label>
              <div className="relative">
                <input
                  type={showPw.next ? 'text' : 'password'}
                  required
                  minLength={8}
                  value={pwForm.newPassword}
                  onChange={(e) => setPwForm((f) => ({ ...f, newPassword: e.target.value }))}
                  className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 pr-10 text-sm"
                />
                <button
                  type="button"
                  onClick={() => setShowPw((s) => ({ ...s, next: !s.next }))}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--text-secondary)]"
                >
                  {showPw.next ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Confirm New Password *</label>
              <div className="relative">
                <input
                  type={showPw.conf ? 'text' : 'password'}
                  required
                  minLength={8}
                  value={pwForm.confirmPassword}
                  onChange={(e) => setPwForm((f) => ({ ...f, confirmPassword: e.target.value }))}
                  className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 pr-10 text-sm"
                />
                <button
                  type="button"
                  onClick={() => setShowPw((s) => ({ ...s, conf: !s.conf }))}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--text-secondary)]"
                >
                  {showPw.conf ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
            <button
              type="submit"
              disabled={changePw.isPending}
              className="rounded-xl btn-primary px-4 py-2 text-sm font-semibold disabled:opacity-60"
            >
              {changePw.isPending ? 'Updating...' : 'Update Password'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
