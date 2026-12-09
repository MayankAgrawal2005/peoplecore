'use client';

import React, { useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Download, Edit2, FileUp, RefreshCw, Trash2, Upload, X, XCircle } from 'lucide-react';
import { apiRequest, ApiError } from '@/lib/api';
import { notifyError, notifySuccess } from '@/lib/notify';
import { useAuth } from '@/providers/AppProviders';
import {
  ConfirmModal,
  EmptyState,
  ErrorBanner,
  PageHeader,
  StatusBadge,
  TableSkeleton,
} from '@/components/ui/DesignSystem';

interface DocumentItem {
  id: string;
  title: string;
  description?: string | null;
  category: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  version: number;
  status: string;
  expiryDate?: string | null;
  employeeVisible: boolean;
  acknowledgementRequired: boolean;
  acknowledgedAt?: string | null;
  verificationRequired: boolean;
  rejectionReason?: string | null;
  policyCategory?: string | null;
  policyVersion?: string | null;
  effectiveDate?: string | null;
  aiIndexed?: boolean;
  createdAt: string;
  employeeId?: string | null;
  employee?: { id: string; fullName: string; employeeCode: string } | null;
}

export function DocumentsPanel({ scope = 'org' }: { scope?: 'self' | 'org' }) {
  const { user } = useAuth();
  const isHrOrAdmin = (user?.role === 'HR_OFFICER' || user?.role === 'COMPANY_ADMIN') && scope === 'org';
  const qc = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const replaceInputRef = useRef<HTMLInputElement | null>(null);

  const [docTab, setDocTab] = useState<'employee' | 'policies' | 'pending'>('employee');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [form, setForm] = useState({
    employeeId: '',
    title: '',
    category: 'EMPLOYMENT_LETTER',
    description: '',
    expiryDate: '',
    employeeVisible: true,
    acknowledgementRequired: false,
    verificationRequired: true,
    policyCategory: 'HR Policy',
    policyVersion: '1.0',
    effectiveDate: '',
    aiIndexed: false,
  });

  const [editingDoc, setEditingDoc] = useState<DocumentItem | null>(null);
  const [replacingDoc, setReplacingDoc] = useState<DocumentItem | null>(null);
  const [replaceFile, setReplaceFile] = useState<File | null>(null);
  const [deletingDoc, setDeletingDoc] = useState<DocumentItem | null>(null);
  const [rejectingDoc, setRejectingDoc] = useState<DocumentItem | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  const docsQuery = useQuery({
    queryKey: ['documents', user?.id, scope],
    queryFn: () => apiRequest<{ documents: DocumentItem[] }>(`/documents${scope === 'self' ? '?scope=self' : ''}`),
  });

  const empsQuery = useQuery({
    queryKey: ['employees-select'],
    enabled: isHrOrAdmin,
    queryFn: () => apiRequest<{ employees: Array<{ id: string; fullName: string; employeeCode: string }> }>('/employees?pageSize=100'),
  });

  const uploadMutation = useMutation({
    mutationFn: async () => {
      if (!selectedFile) throw new Error('Please choose a file to upload.');
      const fd = new FormData();
      fd.append('file', selectedFile);
      fd.append('title', form.title.trim());
      fd.append('category', docTab === 'policies' ? 'POLICY' : form.category);
      if (form.description.trim()) fd.append('description', form.description.trim());
      if (docTab !== 'policies' && isHrOrAdmin && form.employeeId) {
        fd.append('employeeId', form.employeeId);
      }
      if (form.expiryDate) fd.append('expiryDate', form.expiryDate);
      fd.append('employeeVisible', String(form.employeeVisible));
      fd.append('acknowledgementRequired', String(form.acknowledgementRequired));
      fd.append('verificationRequired', String(form.verificationRequired));
      if (docTab === 'policies') {
        fd.append('policyCategory', form.policyCategory);
        fd.append('policyVersion', form.policyVersion);
        if (form.effectiveDate) fd.append('effectiveDate', form.effectiveDate);
        fd.append('aiIndexed', String(form.aiIndexed));
      }

      return apiRequest('/documents/upload', {
        method: 'POST',
        body: fd,
      });
    },
    onSuccess: () => {
      notifySuccess('Document uploaded successfully');
      setForm((f) => ({
        ...f,
        employeeId: '',
        title: '',
        description: '',
        expiryDate: '',
        effectiveDate: '',
      }));
      setSelectedFile(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
      void qc.invalidateQueries({ queryKey: ['documents'] });
    },
    onError: (err) => notifyError(err instanceof ApiError ? err.message : (err as Error).message || 'Upload failed'),
  });

  const editMutation = useMutation({
    mutationFn: () =>
      apiRequest(`/documents/${editingDoc!.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          title: editingDoc!.title,
          category: editingDoc!.category,
          employeeId: editingDoc!.employeeId || null,
          description: editingDoc!.description || null,
          expiryDate: editingDoc!.expiryDate ? editingDoc!.expiryDate.slice(0, 10) : null,
          employeeVisible: editingDoc!.employeeVisible,
          acknowledgementRequired: editingDoc!.acknowledgementRequired,
          verificationRequired: editingDoc!.verificationRequired,
        }),
      }),
    onSuccess: () => {
      notifySuccess('Document metadata updated');
      setEditingDoc(null);
      void qc.invalidateQueries({ queryKey: ['documents'] });
    },
    onError: (err) => notifyError(err instanceof ApiError ? err.message : 'Unable to update document'),
  });

  const replaceMutation = useMutation({
    mutationFn: async () => {
      if (!replaceFile || !replacingDoc) throw new Error('Select a replacement file.');
      const fd = new FormData();
      fd.append('file', replaceFile);
      return apiRequest(`/documents/${replacingDoc.id}/replace`, { method: 'POST', body: fd });
    },
    onSuccess: () => {
      notifySuccess('Document file replaced');
      setReplacingDoc(null);
      setReplaceFile(null);
      if (replaceInputRef.current) replaceInputRef.current.value = '';
      void qc.invalidateQueries({ queryKey: ['documents'] });
    },
    onError: (err) => notifyError(err instanceof ApiError ? err.message : 'Unable to replace file'),
  });

  const verifyMutation = useMutation({
    mutationFn: ({ id, status, rejectionReason }: { id: string; status: 'VERIFIED' | 'REJECTED'; rejectionReason?: string }) =>
      apiRequest(`/documents/${id}/verify`, {
        method: 'PATCH',
        body: JSON.stringify({ status, rejectionReason }),
      }),
    onSuccess: () => {
      notifySuccess('Document verification updated');
      setRejectingDoc(null);
      setRejectReason('');
      void qc.invalidateQueries({ queryKey: ['documents'] });
    },
    onError: (err) => notifyError(err instanceof ApiError ? err.message : 'Unable to update verification'),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiRequest(`/documents/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      notifySuccess('Document deleted');
      setDeletingDoc(null);
      void qc.invalidateQueries({ queryKey: ['documents'] });
    },
    onError: (err) => notifyError(err instanceof ApiError ? err.message : 'Unable to delete document'),
  });

  const indexMutation = useMutation({
    mutationFn: (id: string) => apiRequest<{ chunksCount: number }>(`/documents/${id}/index`, { method: 'POST' }),
    onSuccess: (res) => {
      notifySuccess(`Policy indexed for AI Assistant (${res.chunksCount} chunk(s))`);
      void qc.invalidateQueries({ queryKey: ['documents'] });
    },
    onError: (err) => notifyError(err instanceof ApiError ? err.message : 'Unable to index policy'),
  });

  const handleDownload = async (id: string) => {
    try {
      const res = await apiRequest<{ signedUrl: string | null; notice?: string }>(`/documents/${id}/signed-url`);
      if (res.signedUrl) {
        window.open(res.signedUrl, '_blank', 'noopener,noreferrer');
      } else {
        notifyError(res.notice || 'Storage signed URL unavailable.');
      }
    } catch (err) {
      notifyError(err instanceof ApiError ? err.message : 'Unable to fetch signed download link.');
    }
  };

  const allDocs = docsQuery.data?.documents ?? [];
  const visibleDocs = useMemo(() => {
    if (docTab === 'policies') return allDocs.filter((d) => d.category === 'POLICY');
    if (docTab === 'pending') return allDocs.filter((d) => d.status === 'UPLOADED');
    return allDocs.filter((d) => d.category !== 'POLICY');
  }, [allDocs, docTab]);

  const employees = empsQuery.data?.employees ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        title={isHrOrAdmin ? 'Document Management' : 'My Documents & Company Policies'}
        subtitle="Securely upload, organize, verify, and download private employee documents and company policies."
      />

      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => setDocTab('employee')} className={`rounded-xl px-4 py-2 text-xs font-semibold ${docTab === 'employee' ? 'btn-primary' : 'border bg-[var(--bg-surface)]'}`}>
          Employee Documents
        </button>
        <button type="button" onClick={() => setDocTab('policies')} className={`rounded-xl px-4 py-2 text-xs font-semibold ${docTab === 'policies' ? 'btn-primary' : 'border bg-[var(--bg-surface)]'}`}>
          Company Policies
        </button>
        {isHrOrAdmin && (
          <button type="button" onClick={() => setDocTab('pending')} className={`rounded-xl px-4 py-2 text-xs font-semibold ${docTab === 'pending' ? 'btn-primary' : 'border bg-[var(--bg-surface)]'}`}>
            Pending Verification ({allDocs.filter((d) => d.status === 'UPLOADED').length})
          </button>
        )}
      </div>

      {(docTab !== 'pending' && (isHrOrAdmin || docTab === 'employee')) && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            uploadMutation.mutate();
          }}
          className="rounded-2xl border bg-[var(--bg-surface)] p-6 space-y-4"
        >
          <h3 className="font-semibold flex items-center gap-2">
            <FileUp className="h-4 w-4 text-blue-600" />
            {docTab === 'policies' ? 'Upload Company Policy' : 'Upload Document'}
          </h3>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {isHrOrAdmin && docTab !== 'policies' && (
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Employee *</label>
                <select
                  required
                  value={form.employeeId}
                  onChange={(e) => setForm((f) => ({ ...f, employeeId: e.target.value }))}
                  className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                >
                  <option value="">Select Employee</option>
                  {employees.map((emp) => (
                    <option key={emp.id} value={emp.id}>{emp.fullName} ({emp.employeeCode})</option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                {docTab === 'policies' ? 'Policy Title *' : 'Document Title *'}
              </label>
              <input
                required
                placeholder={docTab === 'policies' ? 'e.g. Leave & Attendance Policy' : 'e.g. Offer Letter'}
                value={form.title}
                onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
              />
            </div>

            {docTab !== 'policies' && (
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Document Category *</label>
                <select
                  value={form.category}
                  onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
                  className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                >
                  <option value="JOINING">Joining Document</option>
                  <option value="EMPLOYMENT_LETTER">Offer / Appointment Letter</option>
                  <option value="ONBOARDING">Onboarding / Identity / Education</option>
                  <option value="LEAVE_ATTACHMENT">Leave Supporting Document</option>
                  <option value="OFFBOARDING">Offboarding Document</option>
                  <option value="OTHER">Other Employment Document</option>
                </select>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Description</label>
              <input
                placeholder="Optional document notes..."
                value={form.description}
                onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Select File (PDF, PNG, JPEG, TXT) *</label>
              <input
                ref={fileInputRef}
                type="file"
                required
                accept=".pdf,.png,.jpg,.jpeg,.txt,.md"
                onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-1.5 text-xs"
              />
            </div>

            {docTab !== 'policies' && (
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Expiry Date (Optional)</label>
                <input
                  type="date"
                  value={form.expiryDate}
                  onChange={(e) => setForm((f) => ({ ...f, expiryDate: e.target.value }))}
                  className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                />
              </div>
            )}
          </div>

          {isHrOrAdmin && (
            <div className="flex flex-wrap gap-6 text-xs">
              {docTab !== 'policies' ? (
                <>
                  <label className="inline-flex items-center gap-2">
                    <input type="checkbox" checked={form.employeeVisible} onChange={(e) => setForm((f) => ({ ...f, employeeVisible: e.target.checked }))} />
                    Visible to Employee
                  </label>
                  <label className="inline-flex items-center gap-2">
                    <input type="checkbox" checked={form.verificationRequired} onChange={(e) => setForm((f) => ({ ...f, verificationRequired: e.target.checked }))} />
                    Verification Required
                  </label>
                </>
              ) : (
                <label className="inline-flex items-center gap-2">
                  <input type="checkbox" checked={form.aiIndexed} onChange={(e) => setForm((f) => ({ ...f, aiIndexed: e.target.checked }))} />
                  Include in AI HR Assistant Knowledge Base
                </label>
              )}
            </div>
          )}

          <button
            type="submit"
            disabled={uploadMutation.isPending}
            className="inline-flex items-center gap-2 rounded-xl btn-primary px-5 py-2 text-sm font-semibold disabled:opacity-60"
          >
            <Upload className="h-4 w-4" />
            {uploadMutation.isPending ? 'Uploading...' : 'Upload Document'}
          </button>
        </form>
      )}

      {docsQuery.isLoading ? (
        <TableSkeleton rows={4} cols={6} />
      ) : docsQuery.isError ? (
        <ErrorBanner message="Failed to load documents." onRetry={() => void docsQuery.refetch()} />
      ) : visibleDocs.length === 0 ? (
        <EmptyState title="No documents found" description="Uploaded documents and company policies will appear here." />
      ) : (
        <div className="rounded-2xl border bg-[var(--bg-surface)] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-[var(--bg-elevated)] text-left text-xs uppercase text-[var(--text-secondary)]">
                <tr>
                  <th className="px-4 py-3">Document Title</th>
                  {docTab !== 'policies' && <th className="px-4 py-3">Employee</th>}
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">File</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {visibleDocs.map((d) => (
                  <tr key={d.id} className="hover:bg-[var(--bg-elevated)]/60">
                    <td className="px-4 py-3">
                      <p className="font-medium">{d.title} (v{d.version})</p>
                      {d.description && <p className="text-xs text-[var(--text-secondary)]">{d.description}</p>}
                      {d.rejectionReason && <p className="text-xs text-rose-600 mt-1">Rejected: {d.rejectionReason}</p>}
                    </td>
                    {docTab !== 'policies' && (
                      <td className="px-4 py-3 text-xs">
                        {d.employee ? `${d.employee.fullName} (${d.employee.employeeCode})` : 'Unassigned'}
                      </td>
                    )}
                    <td className="px-4 py-3 text-xs">{d.category.replace(/_/g, ' ')}</td>
                    <td className="px-4 py-3 text-xs">
                      <p>{d.fileName}</p>
                      <p className="text-[var(--text-secondary)]">{Math.max(1, Math.round(d.sizeBytes / 1024))} KB</p>
                    </td>
                    <td className="px-4 py-3"><StatusBadge status={d.status} /></td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-1.5 flex-wrap">
                        <button type="button" onClick={() => void handleDownload(d.id)} className="inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-xs hover:bg-[var(--bg-muted)]">
                          <Download className="h-3 w-3" /> Download
                        </button>
                        {isHrOrAdmin && (
                          <>
                            <button type="button" onClick={() => setEditingDoc(d)} className="inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-xs hover:bg-[var(--bg-muted)]">
                              <Edit2 className="h-3 w-3" /> Edit
                            </button>
                            <button type="button" onClick={() => setReplacingDoc(d)} className="inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-xs hover:bg-[var(--bg-muted)]">
                              <RefreshCw className="h-3 w-3" /> Replace
                            </button>
                            {d.category === 'POLICY' && (
                              <button
                                type="button"
                                disabled={indexMutation.isPending}
                                onClick={() => indexMutation.mutate(d.id)}
                                className="inline-flex items-center gap-1 rounded-lg border border-blue-400 px-2 py-1 text-xs text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/40"
                              >
                                Index AI
                              </button>
                            )}
                            {d.status === 'UPLOADED' && (
                              <>
                                <button type="button" onClick={() => verifyMutation.mutate({ id: d.id, status: 'VERIFIED' })} className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2 py-1 text-xs font-semibold text-white">
                                  <CheckCircle2 className="h-3 w-3" /> Verify
                                </button>
                                <button type="button" onClick={() => setRejectingDoc(d)} className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-2 py-1 text-xs font-semibold text-white">
                                  <XCircle className="h-3 w-3" /> Reject
                                </button>
                              </>
                            )}
                            {d.category !== 'PAYSLIP' && (
                              <button type="button" onClick={() => setDeletingDoc(d)} className="inline-flex items-center gap-1 rounded-lg border border-rose-300 px-2 py-1 text-xs text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40">
                                <Trash2 className="h-3 w-3" /> Delete
                              </button>
                            )}
                          </>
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

      {editingDoc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              editMutation.mutate();
            }}
            className="max-w-lg w-full rounded-2xl border bg-[var(--bg-surface)] p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-bold">Edit Document Metadata</h3>
              <button type="button" onClick={() => setEditingDoc(null)}><X className="h-5 w-5" /></button>
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Title *</label>
              <input required value={editingDoc.title} onChange={(e) => setEditingDoc((d) => d ? { ...d, title: e.target.value } : null)} className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm" />
            </div>
            {editingDoc.category !== 'POLICY' && (
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Assigned Employee</label>
                <select value={editingDoc.employeeId || ''} onChange={(e) => setEditingDoc((d) => d ? { ...d, employeeId: e.target.value || null } : null)} className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm">
                  <option value="">Unassigned</option>
                  {employees.map((emp) => (
                    <option key={emp.id} value={emp.id}>{emp.fullName} ({emp.employeeCode})</option>
                  ))}
                </select>
              </div>
            )}
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Description</label>
              <input value={editingDoc.description || ''} onChange={(e) => setEditingDoc((d) => d ? { ...d, description: e.target.value } : null)} className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm" />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setEditingDoc(null)} className="rounded-xl border px-4 py-2 text-sm">Cancel</button>
              <button type="submit" disabled={editMutation.isPending} className="rounded-xl btn-primary px-4 py-2 text-sm font-semibold">Save</button>
            </div>
          </form>
        </div>
      )}

      {replacingDoc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              replaceMutation.mutate();
            }}
            className="max-w-md w-full rounded-2xl border bg-[var(--bg-surface)] p-6 space-y-4 shadow-2xl"
          >
            <h3 className="font-bold">Replace File — {replacingDoc.title}</h3>
            <input ref={replaceInputRef} type="file" required accept=".pdf,.png,.jpg,.jpeg,.txt,.md" onChange={(e) => setReplaceFile(e.target.files?.[0] || null)} className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-xs" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setReplacingDoc(null)} className="rounded-xl border px-4 py-2 text-sm">Cancel</button>
              <button type="submit" disabled={replaceMutation.isPending} className="rounded-xl btn-primary px-4 py-2 text-sm font-semibold">Upload New Version</button>
            </div>
          </form>
        </div>
      )}

      {rejectingDoc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              verifyMutation.mutate({ id: rejectingDoc.id, status: 'REJECTED', rejectionReason: rejectReason });
            }}
            className="max-w-md w-full rounded-2xl border bg-[var(--bg-surface)] p-6 space-y-4 shadow-2xl"
          >
            <h3 className="font-bold">Reject Document — {rejectingDoc.title}</h3>
            <textarea required rows={3} placeholder="Mandatory rejection reason..." value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} className="w-full rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setRejectingDoc(null)} className="rounded-xl border px-4 py-2 text-sm">Cancel</button>
              <button type="submit" className="rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white">Reject</button>
            </div>
          </form>
        </div>
      )}

      {deletingDoc && (
        <ConfirmModal
          open={Boolean(deletingDoc)}
          title={`Delete "${deletingDoc.title}"?`}
          description="This will remove the document from active records."
          confirmLabel="Delete Document"
          destructive
          loading={deleteMutation.isPending}
          onConfirm={() => deleteMutation.mutate(deletingDoc.id)}
          onCancel={() => setDeletingDoc(null)}
        />
      )}
    </div>
  );
}
