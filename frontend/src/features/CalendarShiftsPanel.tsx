'use client';

import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight, Clock, Download } from 'lucide-react';
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/providers/AppProviders';
import { PageHeader, StatusBadge, TableSkeleton } from '@/components/ui/DesignSystem';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

function fmtMins(m: number) {
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

export function CalendarShiftsPanel({ isManager = false }: { isManager?: boolean }) {
  const { user, organization } = useAuth();
  const now = new Date();
  const [viewYear, setViewYear] = useState(now.getUTCFullYear());
  const [viewMonth, setViewMonth] = useState(now.getUTCMonth()); // 0-indexed

  const calQuery = useQuery({
    queryKey: ['calendar-events', user?.id, isManager ? 'manager' : 'emp'],
    queryFn: () =>
      apiRequest<{
        events: Array<{ id: string; title: string; type: string; startDate: string; endDate: string }>;
      }>('/calendar/events'),
  });

  const shiftQuery = useQuery({
    queryKey: ['my-shift', user?.id],
    queryFn: () =>
      apiRequest<{
        shift: {
          id: string;
          name: string;
          code: string;
          startTimeMinutes: number;
          endTimeMinutes: number;
          breakMinutes: number;
          graceMinutes: number;
          fullDayMinutes: number;
          workingDays: number[];
          weeklyOffDays: number[];
        } | null;
        timezone: string;
      }>('/attendance/my-shift'),
  });

  const shift = shiftQuery.data?.shift;
  const tz = organization?.timezone || shiftQuery.data?.timezone || 'Asia/Kolkata';
  const events = calQuery.data?.events ?? [];

  const gridDays = useMemo(() => {
    const firstDay = new Date(Date.UTC(viewYear, viewMonth, 1)).getUTCDay();
    const totalDays = new Date(Date.UTC(viewYear, viewMonth + 1, 0)).getUTCDate();
    const cells: Array<{ dateStr: string; dayNum: number; dow: number } | null> = [];
    for (let i = 0; i < firstDay; i++) cells.push(null);
    for (let d = 1; d <= totalDays; d++) {
      const dt = new Date(Date.UTC(viewYear, viewMonth, d));
      cells.push({
        dateStr: dt.toISOString().slice(0, 10),
        dayNum: d,
        dow: dt.getUTCDay(),
      });
    }
    return cells;
  }, [viewYear, viewMonth]);

  const weeklyOffSet = new Set(shift?.weeklyOffDays ?? [0, 6]);

  return (
    <div className="space-y-6">
      <PageHeader
        title={isManager ? 'Team Calendar & Shifts' : 'Calendar & Shifts'}
        subtitle={
          isManager
            ? 'Authorized team leave schedule, company holidays, and shift calendar.'
            : `Your assigned shift schedule, weekly offs, holidays, and approved leave (${tz}).`
        }
        action={
          <a
            href="/api/v1/calendar/ics"
            className="inline-flex items-center gap-2 rounded-xl border bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-semibold hover:bg-[var(--bg-muted)]"
          >
            <Download className="h-3.5 w-3.5" />
            Download ICS
          </a>
        }
      />

      {shift && (
        <div className="rounded-2xl border bg-[var(--bg-surface)] p-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-5 text-sm">
          <div>
            <span className="text-xs text-[var(--text-secondary)] block">Assigned Shift</span>
            <strong className="flex items-center gap-1.5"><Clock className="h-4 w-4 text-blue-600" /> {shift.name} ({shift.code})</strong>
          </div>
          <div>
            <span className="text-xs text-[var(--text-secondary)] block">Shift Timing ({tz})</span>
            <strong>{fmtMins(shift.startTimeMinutes)} – {fmtMins(shift.endTimeMinutes)}</strong>
          </div>
          <div>
            <span className="text-xs text-[var(--text-secondary)] block">Break & Grace</span>
            <strong>{shift.breakMinutes}m break • {shift.graceMinutes}m grace</strong>
          </div>
          <div>
            <span className="text-xs text-[var(--text-secondary)] block">Net Scheduled Hours</span>
            <strong>{(shift.fullDayMinutes / 60).toFixed(1)} hrs/day</strong>
          </div>
          <div>
            <span className="text-xs text-[var(--text-secondary)] block">Weekly Offs</span>
            <strong>{(shift.weeklyOffDays ?? [0, 6]).map((d) => DAYS[d]).join(', ')}</strong>
          </div>
        </div>
      )}

      <div className="rounded-2xl border bg-[var(--bg-surface)] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CalendarIcon className="h-5 w-5 text-blue-600" />
            <h3 className="font-bold text-base">{MONTHS[viewMonth]} {viewYear}</h3>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                if (viewMonth === 0) {
                  setViewMonth(11);
                  setViewYear((y) => y - 1);
                } else {
                  setViewMonth((m) => m - 1);
                }
              }}
              className="rounded-lg border p-1.5 hover:bg-[var(--bg-muted)]"
              aria-label="Previous month"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                setViewYear(now.getUTCFullYear());
                setViewMonth(now.getUTCMonth());
              }}
              className="rounded-lg border px-3 py-1 text-xs font-semibold hover:bg-[var(--bg-muted)]"
            >
              Today
            </button>
            <button
              type="button"
              onClick={() => {
                if (viewMonth === 11) {
                  setViewMonth(0);
                  setViewYear((y) => y + 1);
                } else {
                  setViewMonth((m) => m + 1);
                }
              }}
              className="rounded-lg border p-1.5 hover:bg-[var(--bg-muted)]"
              aria-label="Next month"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex flex-wrap gap-4 text-[11px] text-[var(--text-secondary)]">
          <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-amber-500" /> Holiday</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-emerald-500" /> Leave</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-slate-400" /> Weekly Off</span>
        </div>

        {calQuery.isLoading ? (
          <TableSkeleton rows={5} cols={7} />
        ) : (
          <div className="grid grid-cols-7 gap-1.5 text-xs">
            {DAYS.map((d) => (
              <div key={d} className="py-1.5 text-center font-semibold text-[var(--text-secondary)]">{d}</div>
            ))}
            {gridDays.map((cell, idx) => {
              if (!cell) return <div key={`empty-${idx}`} className="min-h-[76px] rounded-xl bg-[var(--bg-canvas)]/40" />;
              const isOff = weeklyOffSet.has(cell.dow);
              const dayEvents = events.filter((ev) => {
                const inRange = cell.dateStr >= ev.startDate.slice(0, 10) && cell.dateStr <= ev.endDate.slice(0, 10);
                if (!inRange) return false;
                if (ev.type === 'LEAVE' && isOff) return false;
                return true;
              });
              return (
                <div
                  key={cell.dateStr}
                  className={`min-h-[76px] rounded-xl border p-1.5 space-y-1 ${
                    isOff ? 'bg-[var(--bg-elevated)]/70' : 'bg-[var(--bg-canvas)]'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[11px]">{cell.dayNum}</span>
                    {isOff && <span className="text-[9px] text-[var(--text-secondary)]">OFF</span>}
                  </div>
                  {dayEvents.slice(0, 2).map((ev) => (
                    <div
                      key={ev.id}
                      title={ev.title}
                      className={`truncate rounded px-1 py-0.5 text-[10px] font-medium ${
                        ev.type === 'HOLIDAY'
                          ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                          : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                      }`}
                    >
                      {ev.title}
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {events.length > 0 && (
        <div className="rounded-2xl border bg-[var(--bg-surface)] divide-y">
          {events.map((ev) => (
            <div key={ev.id} className="px-4 py-3 flex items-center justify-between text-sm">
              <div>
                <p className="font-medium">{ev.title}</p>
                <p className="text-xs text-[var(--text-secondary)]">{ev.startDate.slice(0, 10)} → {ev.endDate.slice(0, 10)}</p>
              </div>
              <StatusBadge status={ev.type} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
