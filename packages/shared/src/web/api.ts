import { useCallback, useEffect, useRef, useState } from 'react';

export class ApiError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

/** Same-origin JSON requests with the session cookie and CSRF header. */
export async function api<T = any>(path: string, options: { method?: string; body?: unknown } = {}): Promise<T> {
  const method = options.method ?? (options.body !== undefined ? 'POST' : 'GET');
  const headers: Record<string, string> = { 'x-thb-csrf': '1' };
  let body: string | undefined;
  if (method !== 'GET') {
    headers['content-type'] = 'application/json';
    body = JSON.stringify(options.body ?? {});
  }
  let response: Response;
  try {
    response = await fetch(path, { method, headers, body, credentials: 'same-origin' });
  } catch {
    throw new ApiError(0, 'offline', 'Cannot reach the server. Check your connection.');
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new ApiError(response.status, data?.error?.code ?? 'error', data?.error?.message ?? `Request failed (${response.status})`);
  return data as T;
}

/** Loads data and exposes reload. Keeps the previous data while refreshing. */
export function useLoad<T>(loader: () => Promise<T>, deps: unknown[] = [], intervalMs = 0) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [loading, setLoading] = useState(true);
  const latest = useRef(0);
  const reload = useCallback(async () => {
    const run = ++latest.current;
    try {
      const value = await loader();
      if (run === latest.current) { setData(value); setError(null); }
    } catch (e) {
      if (run === latest.current) setError(e as ApiError);
    } finally {
      if (run === latest.current) setLoading(false);
    }
  }, deps);
  useEffect(() => {
    setLoading(true);
    void reload();
    if (!intervalMs) return;
    const timer = setInterval(() => void reload(), intervalMs);
    return () => clearInterval(timer);
  }, [reload, intervalMs]);
  return { data, error, loading, reload, setData };
}

export type EventHandler = (event: string, data: any) => void;
const EVENT_NAMES = ['notification', 'message.new', 'wallet.changed', 'character.changed', 'ui.published', 'announcement', 'link.completed', 'ticket.issued', 'settings.changed', 'moderation', 'account.updated'];

/** Real-time updates over server-sent events (reconnects automatically). */
export function subscribeEvents(handler: EventHandler): () => void {
  if (typeof EventSource === 'undefined') return () => {};
  const source = new EventSource('/api/events');
  for (const name of EVENT_NAMES) {
    source.addEventListener(name, (e) => handler(name, JSON.parse((e as MessageEvent).data)));
  }
  return () => source.close();
}

export const money = (n: number | null | undefined) => `$${(n ?? 0).toLocaleString('en-US')}`;
export function timeAgo(ms: number): string {
  const s = Math.max(0, (Date.now() - ms) / 1000);
  if (s < 60) return 'now';
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86_400) return `${Math.floor(s / 3600)}h`;
  return `${Math.floor(s / 86_400)}d`;
}
export const clockTime = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
export const dateTime = (ms: number) => new Date(ms).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
