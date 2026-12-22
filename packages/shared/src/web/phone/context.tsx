import { createContext, useContext, useEffect, useState } from 'react';
import type { ApiError, EventHandler } from '../api.ts';

/** How the phone talks to the server. The admin preview passes a read-only mock. */
export type PhoneBackend = {
  view: <T = any>(name: string, params?: Record<string, string>) => Promise<T>;
  action: <T = any>(name: string, body?: unknown) => Promise<T>;
  subscribe?: (handler: EventHandler) => () => void;
};

export type Screen = { name: string; params?: Record<string, string> };

export type PhoneApi = {
  backend: PhoneBackend;
  push: (name: string, params?: Record<string, string>) => void;
  pop: () => void;
  home: () => void;
  replace: (name: string, params?: Record<string, string>) => void;
  toast: (message: string, kind?: 'ok' | 'error') => void;
  /** Runs an action, surfaces errors as toasts and refreshes the current screen. */
  run: <T = any>(action: string, body?: unknown, success?: string) => Promise<T | undefined>;
  version: number;
};

export const PhoneContext = createContext<PhoneApi | null>(null);
export const usePhone = () => {
  const phone = useContext(PhoneContext);
  if (!phone) throw new Error('usePhone outside <Phone>');
  return phone;
};

export function useView<T = any>(name: string, params?: Record<string, string>) {
  const { backend, version } = usePhone();
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const key = JSON.stringify(params ?? {});
  useEffect(() => {
    let stale = false;
    backend.view<T>(name, params).then(
      (value) => { if (!stale) { setData(value); setError(null); } },
      (e: ApiError) => { if (!stale) setError(e.message); },
    );
    return () => { stale = true; };
  }, [backend, name, key, version]);
  return { data, error };
}
