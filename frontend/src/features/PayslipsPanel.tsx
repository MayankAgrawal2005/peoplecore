'use client';

import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { apiRequest } from '@/lib/api';

import { useAuth } from '@/providers/AppProviders';

interface PayslipItem {
  id: string;
  referenceCode: string;
  year: number;
  month: number;
  grossEarnings: string;
  totalDeductions: string;
  netPayable: string;
  isPublished: boolean;
  employee?: { fullName: string; employeeCode: string };
}

export function PayslipsPanel({ scope = 'org' }: { scope?: 'self' | 'org' }) {
  const { user } = useAuth();
  const { data, isLoading } = useQuery({
    queryKey: ['payslips', user?.id, scope],
    queryFn: () => apiRequest<{ payslips: PayslipItem[] }>(`/payslips${scope === 'self' ? '?scope=self' : ''}`),
  });

  const payslips = data?.payslips ?? [];

  return (
    <div className="rounded-2xl border bg-[var(--bg-surface)] overflow-hidden">
      <div className="border-b px-6 py-4">
        <h3 className="font-semibold">Published Payslips</h3>
      </div>
      {isLoading ? (
        <div className="p-6 text-sm text-[var(--text-secondary)]">Loading payslips...</div>
      ) : payslips.length === 0 ? (
        <div className="p-6 text-sm text-[var(--text-secondary)]">No published payslips available yet.</div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-[var(--bg-muted)]/60 text-left text-xs uppercase text-[var(--text-secondary)]">
              <tr>
                <th className="px-4 py-3">Reference</th>
                <th className="px-4 py-3">Period</th>
                <th className="px-4 py-3">Gross</th>
                <th className="px-4 py-3">Deductions</th>
                <th className="px-4 py-3">Net Payable</th>
                <th className="px-4 py-3">PDF</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {payslips.map((p) => (
                <tr key={p.id}>
                  <td className="px-4 py-3 font-mono text-xs">{p.referenceCode}</td>
                  <td className="px-4 py-3">
                    {p.year}-{String(p.month).padStart(2, '0')}
                  </td>
                  <td className="px-4 py-3">₹{p.grossEarnings}</td>
                  <td className="px-4 py-3">₹{p.totalDeductions}</td>
                  <td className="px-4 py-3 font-semibold text-teal-700 dark:text-teal-400">₹{p.netPayable}</td>
                  <td className="px-4 py-3">
                    <a
                      href={`/api/v1/payslips/${p.id}/pdf`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium hover:bg-[var(--bg-muted)]"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download PDF
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
