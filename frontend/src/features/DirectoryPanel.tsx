'use client';

import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { apiRequest } from '@/lib/api';

interface EmployeeItem {
  id: string;
  employeeCode: string;
  fullName: string;
  email: string;
  status: string;
  department?: { name: string } | null;
  designation?: { title: string } | null;
  reportingManager?: { fullName: string } | null;
}

export function DirectoryPanel() {
  const [search, setSearch] = useState('');
  const { data, isLoading } = useQuery({
    queryKey: ['employees', search],
    queryFn: () =>
      apiRequest<{ employees: EmployeeItem[] }>(
        `/employees?search=${encodeURIComponent(search)}&pageSize=50`
      ),
  });

  const employees = data?.employees ?? [];

  return (
    <div className="space-y-4">
      <div className="relative max-w-md">
        <Search className="absolute left-3 top-3 h-4 w-4 text-[var(--text-secondary)]" />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by name, email, or employee code..."
          className="w-full rounded-xl border bg-[var(--bg-surface)] pl-10 pr-3 py-2 text-sm"
        />
      </div>

      <div className="rounded-2xl border bg-[var(--bg-surface)] overflow-hidden">
        {isLoading ? (
          <div className="p-6 text-sm text-[var(--text-secondary)]">Loading directory...</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-[var(--bg-muted)]/60 text-left text-xs uppercase text-[var(--text-secondary)]">
                <tr>
                  <th className="px-4 py-3">Code</th>
                  <th className="px-4 py-3">Name</th>
                  <th className="px-4 py-3">Department</th>
                  <th className="px-4 py-3">Designation</th>
                  <th className="px-4 py-3">Manager</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {employees.map((e) => (
                  <tr key={e.id}>
                    <td className="px-4 py-3 font-mono text-xs">{e.employeeCode}</td>
                    <td className="px-4 py-3">
                      <p className="font-medium">{e.fullName}</p>
                      <p className="text-xs text-[var(--text-secondary)]">{e.email}</p>
                    </td>
                    <td className="px-4 py-3">{e.department?.name ?? '—'}</td>
                    <td className="px-4 py-3">{e.designation?.title ?? '—'}</td>
                    <td className="px-4 py-3">{e.reportingManager?.fullName ?? '—'}</td>
                    <td className="px-4 py-3">
                      <span className="rounded-full bg-[var(--bg-muted)] px-2.5 py-0.5 text-xs font-semibold">
                        {e.status}
                      </span>
                    </td>
                  </tr>
                ))}
                {employees.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-4 py-6 text-center text-[var(--text-secondary)]">
                      No employees match your filter.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
