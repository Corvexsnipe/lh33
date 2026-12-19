export const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api';

export function token(kind: 'user' | 'admin' = 'user') {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem(kind === 'admin' ? 'luma_admin_token' : 'luma_token');
}

export async function api(path: string, options: RequestInit = {}, kind: 'user' | 'admin' | 'none' = 'user') {
  const headers: Record<string, string> = { ...(options.headers as any || {}) };
  const auth = kind !== 'none' ? token(kind) : null;
  if (auth) headers.Authorization = `Bearer ${auth}`;
  if (!(options.body instanceof FormData) && options.body && !headers['Content-Type']) headers['Content-Type'] = 'application/json';
  const response = await fetch(`${API_URL}${path}`, { ...options, headers });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `Request failed (${response.status})`);
  return data;
}

export async function mediaUrl(id: string, kind: 'user' | 'admin' = 'user') {
  const data = await api(`/media/${id}/access`, {}, kind);
  return `${API_URL}${data.url}`;
}

export async function mediaThumbnailUrl(id: string, kind: 'user' | 'admin' = 'user') {
  const data = await api(`/media/${id}/access`, {}, kind);
  return `${API_URL}${data.thumbnailUrl || data.url}`;
}
