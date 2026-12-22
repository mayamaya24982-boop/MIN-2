'use client';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { hasPermission, type Permission, type Role } from '@thamburaan/shared/web';

export type Me = { account: { id: string; username: string; role: Role; roleLabel: string }; permissions: Permission[] };
export const MeContext = createContext<Me | null>(null);
export const useMe = () => {
  const me = useContext(MeContext)!;
  return { ...me, can: (p: Permission) => hasPermission(me.account.role, p) };
};

type Toast = { id: number; text: string; ok: boolean };
const ToastContext = createContext<(text: string, ok?: boolean) => void>(() => {});
export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const next = useRef(0);
  const push = useCallback((text: string, ok = true) => {
    const id = ++next.current;
    setToasts((list) => [...list.slice(-3), { id, text, ok }]);
    setTimeout(() => setToasts((list) => list.filter((t) => t.id !== id)), ok ? 3500 : 6000);
  }, []);
  return (
    <ToastContext.Provider value={push}>
      {children}
      <div className="toasts" aria-live="polite">
        {toasts.map((t) => <div key={t.id} className={`toast ${t.ok ? 'ok' : 'error'}`}>{t.text}</div>)}
      </div>
    </ToastContext.Provider>
  );
}

/** Runs a mutation and reports the outcome as a toast. Returns true when it succeeded. */
export function useAction() {
  const toast = useToast();
  return useCallback(async (fn: () => Promise<unknown>, success?: string) => {
    try {
      await fn();
      if (success) toast(success);
      return true;
    } catch (e) {
      toast((e as Error).message, false);
      return false;
    }
  }, [toast]);
}

export function Confirm({ children, onConfirm, label = 'Confirm?', className = 'btn small', disabled, title }: { children: ReactNode; onConfirm: () => void; label?: string; className?: string; disabled?: boolean; title?: string }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(false), 3500);
    return () => clearTimeout(t);
  }, [armed]);
  return (
    <button type="button" title={title} disabled={disabled} className={`${className}${armed ? ' armed' : ''}`} onClick={() => { if (armed) onConfirm(); setArmed(!armed); }}>
      {armed ? label : children}
    </button>
  );
}

export function PageHeader({ title, subtitle, children }: { title: string; subtitle?: ReactNode; children?: ReactNode }) {
  return (
    <div className="page-head">
      <div>
        <h1>{title}</h1>
        {subtitle && <p className="muted small">{subtitle}</p>}
      </div>
      <div className="row">{children}</div>
    </div>
  );
}

export function Loading({ error }: { error?: Error | null }) {
  return error ? <div className="alert error" role="alert">{error.message}</div> : <div className="muted">Loading…</div>;
}

export function Table({ head, rows, empty = 'Nothing here yet.' }: { head: ReactNode[]; rows: { key: string; cells: ReactNode[]; onClick?: () => void; className?: string }[]; empty?: string }) {
  return (
    <div className="table-wrap">
      <table>
        <thead><tr>{head.map((h, i) => <th key={i}>{h}</th>)}</tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key} className={`${r.className ?? ''}${r.onClick ? ' clickable' : ''}`} onClick={r.onClick} tabIndex={r.onClick ? 0 : undefined} onKeyDown={(e) => r.onClick && e.key === 'Enter' && r.onClick()}>
              {r.cells.map((c, i) => <td key={i}>{c}</td>)}
            </tr>
          ))}
          {rows.length === 0 && <tr><td colSpan={head.length} className="muted center">{empty}</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

export function Modal({ title, onClose, children, wide }: { title: ReactNode; onClose: () => void; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal card${wide ? ' wide' : ''}`} role="dialog" aria-modal="true" aria-label={typeof title === 'string' ? title : undefined}>
        <div className="card-head"><h2>{title}</h2><button type="button" className="btn small ghost" onClick={onClose} aria-label="Close"><X size={16} /></button></div>
        {children}
      </div>
    </div>
  );
}

export function Stat({ label, value, icon, tone }: { label: string; value: ReactNode; icon?: ReactNode; tone?: 'ok' | 'danger' | 'warn' }) {
  return (
    <div className={`card stat ${tone ?? ''}`}>
      <span className="muted small">{label}</span>
      <strong>{value}</strong>
      {icon && <span className="stat-icon">{icon}</span>}
    </div>
  );
}
