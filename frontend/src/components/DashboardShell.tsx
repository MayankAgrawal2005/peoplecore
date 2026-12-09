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
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-teal-700 border-t-transparent" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--bg-canvas)] px-4">
        <div className="max-w-md w-full rounded-2xl border bg-[var(--bg-surface)] p-8 text-center shadow-lg">
          <h1 className="text-xl font-bold">Session Required</h1>
          <p className="mt-2 text-sm text-[var(--text-secondary)]">
            Please sign in to access your PeopleCore dashboard.
          </p>
          <Link
            href="/login"
            className="mt-5 inline-block rounded-xl bg-teal-700 px-6 py-2.5 text-sm font-semibold text-white hover:bg-teal-800"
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
        <div className="max-w-md w-full rounded-2xl border bg-[var(--bg-surface)] p-8 text-center shadow-lg">
          <ShieldAlert className="mx-auto h-12 w-12 text-red-500" />
          <h1 className="mt-4 text-xl font-bold">Access Denied</h1>
          <p className="mt-2 text-sm text-[var(--text-secondary)]">
            Your role ({user.role}) is not authorized to view this dashboard.
          </p>
          <Link
            href={defaultPathForRole(user.role)}
            className="mt-5 inline-block rounded-xl bg-teal-700 px-6 py-2.5 text-sm font-semibold text-white hover:bg-teal-800"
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
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b px-4 py-4">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-teal-700 text-white font-bold">
            P
          </div>
          {!collapsed && (
            <div className="min-w-0">
              <p className="truncate text-sm font-bold">PeopleCore</p>
              <p className="truncate text-[11px] text-[var(--text-secondary)]">
                {organization?.name || 'Platform Console'}
              </p>
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={() => setCollapsed((c) => !c)}
          className="hidden lg:flex rounded-lg p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-muted)]"
          aria-label="Toggle sidebar"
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
              onClick={() => {
                onSelectTab(item.id);
                setMobileOpen(false);
              }}
              className={`w-full flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
                active
                  ? 'bg-teal-700 text-white shadow-sm'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              {!collapsed && <span className="truncate">{item.label}</span>}
            </button>
          );
        })}
      </nav>

      {/* Single fixed Sign Out control at bottom of sidebar */}
      <div className="border-t p-3">
        <button
          type="button"
          onClick={handleSignOut}
          className="w-full flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors"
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
        className={`hidden lg:block sticky top-0 h-screen shrink-0 border-r bg-[var(--bg-surface)] transition-all duration-200 ${
          collapsed ? 'w-18' : 'w-64'
        }`}
      >
        {SidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-black/50" onClick={() => setMobileOpen(false)} />
          <aside className="relative z-10 w-64 max-w-[80vw] h-full bg-[var(--bg-surface)] border-r">
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              className="absolute right-3 top-3 rounded-lg p-1 text-[var(--text-secondary)]"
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
        <header className="sticky top-0 z-20 flex items-center justify-between border-b bg-[var(--bg-surface)]/90 backdrop-blur px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden rounded-lg border p-2 text-[var(--text-secondary)]"
              aria-label="Open navigation"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <h1 className="truncate text-lg font-bold">{title}</h1>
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
              className="rounded-lg border p-2 text-[var(--text-secondary)] hover:bg-[var(--bg-muted)]"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <div className="hidden sm:flex items-center gap-2 rounded-xl border bg-[var(--bg-muted)]/60 px-3 py-1.5 text-xs">
              <span className="font-semibold">{user.fullName}</span>
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}
