'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { notifyError, notifySuccess } from '@/lib/notify';
import { FileText, Upload } from 'lucide-react';
import { apiRequest, ApiError } from '@/lib/api';

interface DocumentItem {
  id: string;
  title: string;
  category: string;
  fileName: string;
  status: string;
  createdAt: string;
}

export function DocumentsPanel() {
  const qc = useQueryClient();
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('JOINING');
  const [file, setFile] = useState<File | null>(null);

  const { data } = useQuery({
    queryKey: ['documents'],
    queryFn: () => apiRequest<{ documents: DocumentItem[] }>('/documents'),
  });

  const uploadMutation = useMutation({
    mutationFn: () => {
      if (!file) throw new Error('Select a file');
      const fd = new FormData();
      fd.append('title', title);
      fd.append('category', category);
      fd.append('file', file);
      return apiRequest('/documents/upload', { method: 'POST', body: fd });
    },
    onSuccess: () => {
      notifySuccess('Document uploaded securely');
      setTitle('');
      setFile(null);
      void qc.invalidateQueries({ queryKey: ['documents'] });
    },
    onError: (err) => notifyError(err instanceof ApiError ? err.message : 'Upload failed'),
  });

  const documents = data?.documents ?? [];

  return (
    <div className="space-y-6">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          uploadMutation.mutate();
        }}
        className="rounded-2xl border bg-[var(--bg-surface)] p-6 grid gap-4 sm:grid-cols-3"
      >
        <input
          required
          placeholder="Document Title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          className="rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
        />
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          className="rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
        >
          <option value="JOINING">Joining Document</option>
          <option value="ONBOARDING">Onboarding</option>
          <option value="POLICY">Company Policy</option>
          <option value="LEAVE_ATTACHMENT">Leave Attachment</option>
        </select>
        <input
          type="file"
          required
          accept=".pdf,.png,.jpg,.jpeg,.txt,.md"
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          className="text-sm"
        />
        <button
          type="submit"
          disabled={uploadMutation.isPending}
          className="sm:col-span-3 w-fit inline-flex items-center gap-2 rounded-xl bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
        >
          <Upload className="h-4 w-4" />
          Upload to Private Vault
        </button>
      </form>

      <div className="rounded-2xl border bg-[var(--bg-surface)] overflow-hidden">
        <div className="border-b px-6 py-4">
          <h3 className="font-semibold">Authorized Documents</h3>
        </div>
        <div className="divide-y">
          {documents.map((d) => (
            <div key={d.id} className="flex items-center justify-between px-6 py-3.5 text-sm">
              <div className="flex items-center gap-3">
                <FileText className="h-4 w-4 text-teal-700" />
                <div>
                  <p className="font-medium">{d.title}</p>
                  <p className="text-xs text-[var(--text-secondary)]">
                    {d.category} • {d.fileName}
                  </p>
                </div>
              </div>
              <span className="rounded-full bg-[var(--bg-muted)] px-2.5 py-0.5 text-xs font-semibold">
                {d.status}
              </span>
            </div>
          ))}
          {documents.length === 0 && (
            <div className="p-6 text-sm text-[var(--text-secondary)]">No documents uploaded yet.</div>
          )}
        </div>
      </div>
    </div>
  );
}
