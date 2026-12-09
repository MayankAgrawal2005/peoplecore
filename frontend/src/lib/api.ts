export class ApiError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly requestId?: string;

  constructor(status: number, code: string, message: string, requestId?: string) {
    super(message);
    this.status = status;
    this.code = code;
    this.requestId = requestId;
  }
}

function getCookie(name: string): string | undefined {
  if (typeof document === 'undefined') return undefined;
  const match = document.cookie.match(new RegExp(`(^| )${name}=([^;]+)`));
  return match ? decodeURIComponent(match[2]) : undefined;
}

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL || '/api/v1';

const CSRF_EXEMPT_CLIENT_PATHS = new Set([
  '/auth/login',
  '/auth/register-company',
  '/auth/verify-email',
  '/auth/forgot-password',
  '/auth/reset-password',
  '/auth/refresh',
  '/invitations/accept',
]);

async function ensureCsrfToken(): Promise<string | undefined> {
  const existing = getCookie('pc_csrf_token');
  if (existing) return existing;
  try {
    const res = await fetch(`${API_BASE}/auth/csrf`, { method: 'GET', credentials: 'include' });
    if (res.ok) {
      const data = (await res.json()) as { csrfToken?: string };
      return data.csrfToken || getCookie('pc_csrf_token');
    }
  } catch {
    // ignore
  }
  return undefined;
}

async function rawFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  if (!(init.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const method = (init.method || 'GET').toUpperCase();
  if (!['GET', 'HEAD', 'OPTIONS'].includes(method) && !CSRF_EXEMPT_CLIENT_PATHS.has(path)) {
    const csrf = (await ensureCsrfToken()) || getCookie('pc_csrf_token');
    if (csrf) headers.set('x-csrf-token', csrf);
  }

  return fetch(`${API_BASE}${path}`, {
    ...init,
    headers,
    credentials: 'include',
  });
}

function defaultErrorMessage(status: number): string {
  if (status === 401) return 'Authentication required. Please sign in again.';
  if (status === 403) return 'You do not have permission to perform this action.';
  if (status === 404) return 'The requested resource could not be found.';
  if (status === 429) return 'Too many requests. Please wait a moment and try again.';
  if (status >= 500) return 'The server is temporarily unavailable. Please try again in a moment.';
  return 'Unable to complete your request. Please check your input and try again.';
}

export async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  let res = await rawFetch(path, init);

  if (res.status === 401 && !path.startsWith('/auth/login') && !path.startsWith('/auth/refresh')) {
    const refreshRes = await rawFetch('/auth/refresh', { method: 'POST' });
    if (refreshRes.ok) {
      res = await rawFetch(path, init);
    }
  }

  // Safely refresh CSRF cookie once if stale
  if (res.status === 403) {
    const cloned = res.clone();
    try {
      const errBody = (await cloned.json()) as { error?: { code?: string } };
      if (errBody?.error?.code === 'CSRF_INVALID') {
        await fetch(`${API_BASE}/auth/csrf`, { method: 'GET', credentials: 'include' });
        res = await rawFetch(path, init);
      }
    } catch {
      // ignore
    }
  }

  if (!res.ok) {
    let errData: { error?: { code?: string; message?: string; requestId?: string } } = {};
    try {
      errData = (await res.json()) as typeof errData;
    } catch {
      // ignore non-json error body
    }
    throw new ApiError(
      res.status,
      errData.error?.code || 'REQUEST_FAILED',
      errData.error?.message || defaultErrorMessage(res.status),
      errData.error?.requestId
    );
  }

  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    return (await res.json()) as T;
  }
  return (await res.text()) as unknown as T;
}
