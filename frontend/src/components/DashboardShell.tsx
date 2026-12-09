'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ChevronLeft,
  ChevronRight,
  LogOut,
  Menu,
  Moon,
  ShieldAlert,
  Sun,
  X,
} from 'lucide-react';
import { useAuth, useTheme, UserRole } from '@/providers/AppProviders';

export interface NavItem {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

interface DashboardShellProps {
  allowedRoles: UserRole[];
  title: string;
  navItems: NavItem[];
  activeTab: string;
  onSelectTab: (id: string) => void;
  children: React.ReactNode;
}

function defaultPathForRole(role: UserRole): string {
  switch (role) {
    case 'SUPER_ADMIN':
      return '/dashboard/super-admin';
    case 'COMPANY_ADMIN':
      return '/dashboard/company-admin';
    case 'HR_OFFICER':
      return '/dashboard/hr';
    case 'MANAGER':
      return '/dashboard/manager';
    case 'PAYROLL_SPECIALIST':
      return '/dashboard/payroll';
    default:
      return '/dashboard/employee';
  }
}

export function DashboardShell({
  allowedRoles,
  title,
  navItems,
  activeTab,
  onSelectTab,
  children,
}: DashboardShellProps) {
  const router = useRouter();
  const { user, organization, isLoading, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--bg-canvas)]">
        <div className="h-9 w-9 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--bg-canvas)] px-4">
        <div className="max-w-md w-full rounded-2xl border bg-[var(--bg-surface)] p-8 text-center shadow-xl animate-fade-in-up">
          <h1 className="text-xl font-bold">Session Required</h1>
          <p className="mt-2 text-sm text-[var(--text-secondary)]">
            Please sign in to access your PeopleCore workspace.
          </p>
          <Link
            href="/login"
            className="mt-5 inline-block rounded-xl btn-primary px-6 py-2.5 text-sm font-semibold"
          >
            Sign In
          </Link>
        </div>
      </div>
    );
  }

  if (!allowedRoles.includes(user.role)) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--bg-canvas)] px-4">
        <div className="max-w-md w-full rounded-2xl border bg-[var(--bg-surface)] p-8 text-center shadow-xl animate-fade-in-up">
          <ShieldAlert className="mx-auto h-12 w-12 text-rose-500" />
          <h1 className="mt-4 text-xl font-bold">Access Denied</h1>
          <p className="mt-2 text-sm text-[var(--text-secondary)]">
            Your role ({user.role.replace(/_/g, ' ')}) is not authorized to view this dashboard.
          </p>
          <Link
            href={defaultPathForRole(user.role)}
            className="mt-5 inline-block rounded-xl btn-primary px-6 py-2.5 text-sm font-semibold"
          >
            Go to My Dashboard
          </Link>
        </div>
      </div>
    );
  }

  const handleSignOut = async () => {
    await logout();
    router.push('/login');
  };

  const SidebarContent = (
    <div className="flex h-full flex-col bg-slate-950 text-slate-100 border-r border-slate-800/80">
      <div className="flex items-center justify-between border-b border-slate-800/80 px-4 py-4">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-blue-500 to-indigo-600 text-white font-bold shadow-md">
            P
          </div>
          {!collapsed && (
            <div className="min-w-0">
              <p className="truncate text-sm font-bold tracking-tight text-white">PeopleCore</p>
              <p className="truncate text-[11px] text-slate-400">
                {organization?.name || 'Platform Console'}
              </p>
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={() => setCollapsed((c) => !c)}
          className="hidden lg:flex rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white transition-colors"
          aria-label="Toggle sidebar"
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
        </button>
      </div>

      {/* Scrollable navigation region */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              title={collapsed ? item.label : undefined}
              onClick={() => {
                onSelectTab(item.id);
                setMobileOpen(false);
              }}
              className={`w-full flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all duration-150 ${
                active
                  ? 'bg-blue-600 text-white shadow-md shadow-blue-600/25'
                  : 'text-slate-300 hover:bg-slate-800/80 hover:text-white hover:translate-x-0.5'
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              {!collapsed && <span className="truncate">{item.label}</span>}
            </button>
          );
        })}
      </nav>

      {/* Single fixed Sign Out control at bottom of sidebar */}
      <div className="border-t border-slate-800/80 p-3">
        <button
          type="button"
          title={collapsed ? 'Sign Out' : undefined}
          onClick={handleSignOut}
          className="w-full flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-rose-400 hover:bg-rose-950/50 hover:text-rose-300 transition-colors"
        >
          <LogOut className="h-4 w-4 shrink-0" />
          {!collapsed && <span>Sign Out</span>}
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Desktop Fixed-Height Sidebar */}
      <aside
        className={`hidden lg:block sticky top-0 h-screen shrink-0 transition-all duration-200 ${
          collapsed ? 'w-[72px]' : 'w-64'
        }`}
      >
        {SidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs" onClick={() => setMobileOpen(false)} />
          <aside className="relative z-10 w-64 max-w-[82vw] h-full shadow-2xl animate-fade-in-up">
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              className="absolute right-3 top-3.5 rounded-lg p-1.5 text-slate-400 hover:text-white"
              aria-label="Close navigation"
            >
              <X className="h-5 w-5" />
            </button>
            {SidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-20 flex items-center justify-between border-b bg-[var(--bg-surface)]/90 backdrop-blur-md px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden rounded-xl border p-2 text-[var(--text-secondary)] hover:bg-[var(--bg-muted)]"
              aria-label="Open navigation"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <h1 className="truncate text-lg font-bold tracking-tight">{title}</h1>
              <p className="truncate text-xs text-[var(--text-secondary)]">
                {organization?.name || 'PeopleCore Platform'} • {user.role.replace(/_/g, ' ')}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle theme"
              className="rounded-xl border p-2 text-[var(--text-secondary)] hover:bg-[var(--bg-muted)] transition-colors"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <div className="hidden sm:flex items-center gap-2 rounded-xl border bg-[var(--bg-elevated)] px-3 py-1.5 text-xs">
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
              <span className="font-semibold">{user.fullName}</span>
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto animate-fade-in-up">
          {children}
        </main>
      </div>
    </div>
  );
}
