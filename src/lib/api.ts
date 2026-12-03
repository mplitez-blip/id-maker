import type { IdTemplate } from '../types/template';

export interface AuthState {
  authenticated: boolean;
  role?: 'admin';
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

  uploadAsset: (file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return request<{ ok: boolean; r2Key: string }>('/api/assets', {
      method: 'POST',
      body: fd,
    });
  },
};
