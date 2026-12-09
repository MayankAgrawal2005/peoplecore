'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from 'sonner';
import { apiRequest } from '@/lib/api';

export type UserRole =
  | 'SUPER_ADMIN'
  | 'COMPANY_ADMIN'
  | 'HR_OFFICER'
  | 'MANAGER'
  | 'PAYROLL_SPECIALIST'
  | 'EMPLOYEE';

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  organizationId: string | null;
  employeeId: string | null;
  permissions: string[];
}

export interface AuthOrganization {
  id: string;
  name: string;
  slug: string;
  timezone: string;
  currency: string;
  status: string;
  logoUrl?: string | null;
}

interface AuthContextValue {
  user: AuthUser | null;
  organization: AuthOrganization | null;
  isLoading: boolean;
  refreshAuth: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  organization: null,
  isLoading: true,
  refreshAuth: async () => {},
  logout: async () => {},
});

interface ThemeContextValue {
  theme: 'light' | 'dark';
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: 'light',
  toggleTheme: () => {},
});

export function useAuth() {
  return useContext(AuthContext);
}

export function useTheme() {
  return useContext(ThemeContext);
}

export function AppProviders({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 30 * 1000,
            retry: 1,
          },
        },
      })
  );

  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [user, setUser] = useState<AuthUser | null>(null);
  const [organization, setOrganization] = useState<AuthOrganization | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const saved = typeof window !== 'undefined' ? localStorage.getItem('pc_theme') : null;
    const initial = saved === 'dark' ? 'dark' : 'light';
    setTheme(initial);
    document.documentElement.classList.toggle('dark', initial === 'dark');
  }, []);

  const toggleTheme = () => {
    setTheme((prev) => {
      const next = prev === 'light' ? 'dark' : 'light';
      localStorage.setItem('pc_theme', next);
      document.documentElement.classList.toggle('dark', next === 'dark');
      return next;
    });
  };

  const refreshAuth = async () => {
    try {
      const data = await apiRequest<{ user: AuthUser; organization: AuthOrganization | null }>('/auth/me');
      if (data.user?.id !== user?.id) {
        queryClient.clear();
      }
      setUser(data.user);
      setOrganization(data.organization);
    } catch {
      queryClient.clear();
      setUser(null);
      setOrganization(null);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void refreshAuth();
  }, []);

  const logout = async () => {
    await apiRequest('/auth/logout', { method: 'POST' }).catch(() => undefined);
    setUser(null);
    setOrganization(null);
    queryClient.clear();
  };

  return (
    <QueryClientProvider client={queryClient}>
      <ThemeContext.Provider value={{ theme, toggleTheme }}>
        <AuthContext.Provider value={{ user, organization, isLoading, refreshAuth, logout }}>
          {children}
          <Toaster
            richColors
            position="top-right"
            duration={2000}
            visibleToasts={3}
            toastOptions={{ duration: 2000 }}
          />
        </AuthContext.Provider>
      </ThemeContext.Provider>
    </QueryClientProvider>
  );
}
