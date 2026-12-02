import type { IdTemplate, SessionCode } from '../types/template';

export interface AuthState {
  authenticated: boolean;
  role?: 'admin' | 'teacher';
  sessionCode?: string;
  schoolYear?: string;
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: 'include',
    ...init,
    headers: {
      ...(init?.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
      ...(init?.headers ?? {}),
    },
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export const api = {
  getMe: () => request<AuthState>('/api/auth/me'),

  adminLogin: (password: string) =>
    request<{ ok: boolean; role: 'admin' }>('/api/auth/admin-login', {
      method: 'POST',
      body: JSON.stringify({ password }),
    }),

  teacherSession: (code: string) =>
    request<{ ok: boolean; role: 'teacher'; sessionCode: string; schoolYear: string; label: string }>(
      '/api/auth/teacher-session',
      {
        method: 'POST',
        body: JSON.stringify({ code }),
      }
    ),

  logout: () => request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),

  getTemplates: () => request<{ templates: IdTemplate[] }>('/api/templates'),

  saveTemplate: (tpl: IdTemplate) =>
    request<{ ok: boolean; id: string }>('/api/templates', {
      method: 'POST',
      body: JSON.stringify(tpl),
    }),

  deleteTemplate: (id: string) =>
    request<{ ok: boolean }>(`/api/templates/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  getSessionCodes: () => request<{ codes: SessionCode[] }>('/api/session-codes'),

  createSessionCode: (payload: { code?: string; label: string; schoolYear: string }) =>
    request<{ ok: boolean; code: string }>('/api/session-codes', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  toggleSessionCode: (code: string, isActive: boolean) =>
    request<{ ok: boolean }>(`/api/session-codes/${encodeURIComponent(code)}`, {
      method: 'PATCH',
      body: JSON.stringify({ isActive }),
    }),

  deleteSessionCode: (code: string) =>
    request<{ ok: boolean }>(`/api/session-codes/${encodeURIComponent(code)}`, {
      method: 'DELETE',
    }),

  uploadAsset: (file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return request<{ ok: boolean; r2Key: string }>('/api/assets', {
      method: 'POST',
      body: fd,
    });
  },
};
