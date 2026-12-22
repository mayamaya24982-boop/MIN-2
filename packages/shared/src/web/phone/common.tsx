import { ChevronLeft, Loader2 } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { usePhone } from './context.tsx';

export function AppHeader({ title, right, subtitle }: { title: string; subtitle?: string; right?: ReactNode }) {
  const { pop } = usePhone();
  return (
    <header className="p-header">
      <button type="button" className="p-back" onClick={pop} aria-label="Back"><ChevronLeft size={22} /></button>
      <div className="p-title"><strong>{title}</strong>{subtitle && <small>{subtitle}</small>}</div>
      <div className="p-header-right">{right}</div>
    </header>
  );
}

export function Body({ loading, error, children, className = '' }: { loading?: boolean; error?: string | null; children?: ReactNode; className?: string }) {
  return (
    <div className={`p-body ${className}`}>
      {error ? <div className="p-empty error">{error}</div> : loading ? <div className="p-empty"><Loader2 className="spin" size={22} /></div> : children}
    </div>
  );
}

export const Empty = ({ children }: { children: ReactNode }) => <div className="p-empty">{children}</div>;

const hue = (s: string) => [...s].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) % 360, 0);
export function Avatar({ name, size = 38, online }: { name: string; size?: number; online?: boolean }) {
  const initials = name.split(/\s+/).map((p) => p.replace(/[^\p{L}\p{N}]/gu, '')[0] ?? '').join('').slice(0, 2).toUpperCase() || '#';
  return (
    <span className="p-avatar" style={{ width: size, height: size, fontSize: size * 0.36, background: `linear-gradient(145deg, hsl(${hue(name)} 65% 55%), hsl(${(hue(name) + 40) % 360} 60% 32%))` }}>
      {initials}
      {online !== undefined && <i className={online ? 'on' : ''} aria-label={online ? 'online' : 'offline'} />}
    </span>
  );
}

export function Row({ icon, title, subtitle, right, onClick }: { icon?: ReactNode; title: ReactNode; subtitle?: ReactNode; right?: ReactNode; onClick?: () => void }) {
  const content = (
    <>
      {icon}
      <span className="p-row-text"><strong>{title}</strong>{subtitle && <small>{subtitle}</small>}</span>
      {right && <span className="p-row-right">{right}</span>}
    </>
  );
  return onClick ? <button type="button" className="p-row" onClick={onClick}>{content}</button> : <div className="p-row">{content}</div>;
}

/** Two-tap confirmation for destructive or paid actions (window.confirm is blocked inside game webviews). */
export function ConfirmButton({ onConfirm, children, confirmLabel = 'Confirm?', className = 'p-btn' }: { onConfirm: () => unknown; children: ReactNode; confirmLabel?: string; className?: string }) {
  const [armed, setArmed] = useState(false);
  return (
    <button
      type="button"
      className={`${className}${armed ? ' armed' : ''}`}
      onBlur={() => setArmed(false)}
      onClick={async (e) => {
        e.stopPropagation();
        if (!armed) return setArmed(true);
        setArmed(false);
        await onConfirm();
      }}
    >
      {armed ? confirmLabel : children}
    </button>
  );
}

export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: [T, string][]; value: T; onChange: (t: T) => void }) {
  return (
    <div className="p-tabs" role="tablist">
      {tabs.map(([id, label]) => (
        <button key={id} type="button" role="tab" aria-selected={value === id} className={value === id ? 'active' : ''} onClick={() => onChange(id)}>{label}</button>
      ))}
    </div>
  );
}
