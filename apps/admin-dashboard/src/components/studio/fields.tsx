'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ANCHORS, type Anchor } from '@thamburaan/shared/web';

export function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  return (
    <label className="label color-field">
      {label}
      <span className="row">
        <input type="color" value={value} onChange={(e) => onChange(e.target.value)} aria-label={`${label} picker`} />
        <input className="mono" value={text} maxLength={7} onChange={(e) => { setText(e.target.value); if (/^#[0-9a-fA-F]{6}$/.test(e.target.value)) onChange(e.target.value); }} />
      </span>
    </label>
  );
}

export function NumberField({ label, value, onChange, min, max, step = 1 }: { label: string; value: number; onChange: (v: number) => void; min: number; max: number; step?: number }) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  return (
    <label className="label">
      {label}
      <input
        type="number" min={min} max={max} step={step} value={text}
        onChange={(e) => {
          setText(e.target.value);
          const n = Number(e.target.value);
          if (e.target.value !== '' && Number.isFinite(n) && n >= min && n <= max) onChange(n);
        }}
        onBlur={() => setText(String(value))}
      />
    </label>
  );
}

export function RangeField({ label, value, onChange, min, max, step, format }: { label: string; value: number; onChange: (v: number) => void; min: number; max: number; step: number; format?: (v: number) => string }) {
  return (
    <label className="label">
      <span className="row spread"><span>{label}</span><span>{format ? format(value) : value}</span></span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  );
}

export function AnchorPicker({ value, onChange }: { value: Anchor; onChange: (v: Anchor) => void }) {
  return (
    <div className="label">
      Anchor
      <div className="anchor-grid" role="radiogroup" aria-label="Anchor">
        {ANCHORS.map((a) => <button key={a} type="button" role="radio" aria-checked={a === value} aria-label={a.replace('-', ' ')} title={a.replace('-', ' ')} className={a === value ? 'active' : ''} onClick={() => onChange(a)} />)}
      </div>
    </div>
  );
}

/** A 16:9 (or other) stage that reports its pixel size, for positioned previews. */
export function Stage({ aspect = 16 / 9, className = '', children }: { aspect?: number; className?: string; children: (width: number, height: number) => ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current!;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return (
    <div ref={ref} className="stage-outer">
      <div className={`stage ${className}`} style={{ height: width / aspect }}>{width > 0 && children(width, width / aspect)}</div>
    </div>
  );
}

/** Renders fixed-size content scaled down to the available width. */
export function ScaledFrame({ width, height, children }: { width: number; height: number; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.5);
  useEffect(() => {
    const el = ref.current!;
    const observer = new ResizeObserver(([entry]) => setScale(Math.min(1, entry.contentRect.width / width)));
    observer.observe(el);
    return () => observer.disconnect();
  }, [width]);
  return (
    <div ref={ref} className="frame-outer" style={{ height: height * scale }}>
      <div className="frame-inner" style={{ width, height, transform: `scale(${scale})` }}>{children}</div>
    </div>
  );
}
