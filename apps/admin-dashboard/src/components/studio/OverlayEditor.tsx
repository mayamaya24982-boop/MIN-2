'use client';
import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { Play } from 'lucide-react';
import { offsetsFromRect, REFERENCE, resolveRect, type ChatDoc, type NotificationsDoc } from '@thamburaan/shared/web';
import { AnchorPicker, ColorField, NumberField, RangeField, Stage } from './fields';
import type { Editor } from './useUiDoc';

const CHAT_LINES = [
  ['21:40', 'Player', 'Arjun Menon', 'anyone selling bread?'],
  ['21:41', 'Staff', 'Maya Nair', 'the market opens at dawn'],
  ['21:41', '', 'Server', 'Devika Pillai joined the city'],
  ['21:42', 'Player', 'Kiran Varghese', 'meet me near the castle'],
];

export function ChatEditor({ doc, setDoc }: Editor<'chat'>) {
  const set = <K extends keyof ChatDoc>(key: K, value: ChatDoc[K]) => setDoc((d) => ({ ...d, [key]: value }), key);
  const drag = useRef<{ x: number; y: number; left: number; top: number } | null>(null);
  const box = { anchor: doc.anchor, x: doc.x, y: doc.y, width: doc.width, height: doc.height, scale: 1 };
  return (
    <div className="split-editor">
      <div className="card stack">
        <AnchorPicker value={doc.anchor} onChange={(anchor) => setDoc((d) => ({ ...d, anchor, x: 0, y: 0 }))} />
        <div className="grid2">
          <NumberField label="X" value={doc.x} min={-1920} max={1920} onChange={(v) => set('x', v)} />
          <NumberField label="Y" value={doc.y} min={-1080} max={1080} onChange={(v) => set('y', v)} />
          <NumberField label="Width" value={doc.width} min={200} max={900} onChange={(v) => set('width', v)} />
          <NumberField label="Height" value={doc.height} min={80} max={700} onChange={(v) => set('height', v)} />
          <NumberField label="Font size" value={doc.fontSize} min={8} max={32} onChange={(v) => set('fontSize', v)} />
          <NumberField label="Local chat radius (blocks)" value={doc.localRadius} min={8} max={128} onChange={(v) => set('localRadius', v)} />
        </div>
        <ColorField label="Accent" value={doc.accent} onChange={(v) => set('accent', v)} />
        <RangeField label="Background opacity" value={doc.opacity} min={0} max={1} step={0.02} onChange={(v) => set('opacity', v)} format={(v) => `${Math.round(v * 100)}%`} />
        <label className="row small"><input type="checkbox" checked={doc.showTimestamps} onChange={(e) => set('showTimestamps', e.target.checked)} /> Timestamps</label>
        <label className="row small"><input type="checkbox" checked={doc.showRanks} onChange={(e) => set('showRanks', e.target.checked)} /> Rank tags</label>
      </div>
      <div className="card">
        <Stage className="game-scene">
          {(width, height) => {
            const rect = resolveRect(box, width, height);
            const k = rect.scale;
            const move = (e: ReactPointerEvent) => {
              const d = drag.current;
              if (!d) return;
              const next = offsetsFromRect(box, d.left + e.clientX - d.x, d.top + e.clientY - d.y, width, height);
              setDoc((doc) => ({ ...doc, ...next }), 'chat-drag');
            };
            return (
              <div
                className="chat-preview"
                style={{ left: rect.left, top: rect.top, width: rect.width, height: rect.height, fontSize: doc.fontSize * k, background: `rgba(10,8,18,${doc.opacity})`, borderLeft: `${3 * k}px solid ${doc.accent}`, padding: 8 * k }}
                onPointerDown={(e) => { drag.current = { x: e.clientX, y: e.clientY, left: rect.left, top: rect.top }; e.currentTarget.setPointerCapture(e.pointerId); }}
                onPointerMove={move}
                onPointerUp={() => (drag.current = null)}
              >
                {CHAT_LINES.map(([time, rank, name, text]) => (
                  <div key={text}>
                    {doc.showTimestamps && <span className="muted">{time} </span>}
                    {doc.showRanks && rank && <span style={{ color: doc.accent }}>[{rank}] </span>}
                    <strong>{name}:</strong> {text}
                  </div>
                ))}
              </div>
            );
          }}
        </Stage>
        <p className="muted small">Drag the chat box to reposition it. Used by the enhanced client; vanilla chat keeps its standard position.</p>
      </div>
    </div>
  );
}

export function NotificationsEditor({ doc, setDoc }: Editor<'notifications'>) {
  const set = <K extends keyof NotificationsDoc>(key: K, value: NotificationsDoc[K]) => setDoc((d) => ({ ...d, [key]: value }), key);
  const [replay, setReplay] = useState(0);
  const samples = [['New message', 'Maya: Hello bro!'], ['Salary', 'You were paid $150'], ['Mission complete', 'First Delivery'], ['Invitation', 'Join [VLM] Vellam'], ['Property', 'Your house sold'], ['Staff', 'Server restarts soon']];
  return (
    <div className="split-editor">
      <div className="card stack">
        <AnchorPicker value={doc.anchor} onChange={(anchor) => set('anchor', anchor)} />
        <RangeField label="Duration" value={doc.durationMs} min={1000} max={20000} step={500} onChange={(v) => set('durationMs', v)} format={(v) => `${(v / 1000).toFixed(1)} s`} />
        <NumberField label="Visible at once" value={doc.maxVisible} min={1} max={6} onChange={(v) => set('maxVisible', v)} />
        <ColorField label="Accent" value={doc.accent} onChange={(v) => set('accent', v)} />
        <label className="row small"><input type="checkbox" checked={doc.sound} onChange={(e) => set('sound', e.target.checked)} /> Play a sound</label>
        <button type="button" className="btn small" onClick={() => setReplay((n) => n + 1)}><Play size={13} /> Replay animation</button>
      </div>
      <div className="card">
        <Stage className="game-scene">
          {(width, height) => {
            const s = Math.min(width / REFERENCE.width, height / REFERENCE.height);
            const rect = resolveRect({ anchor: doc.anchor, x: doc.anchor.endsWith('right') ? -24 : doc.anchor.endsWith('left') ? 24 : 0, y: doc.anchor.startsWith('top') ? 24 : doc.anchor.startsWith('bottom') ? -120 : 0, width: 360, height: doc.maxVisible * 84, scale: 1 }, width, height);
            return (
              <div key={replay} className="notice-preview" style={{ left: rect.left, top: rect.top, width: rect.width, height: rect.height, gap: 8 * s, justifyContent: doc.anchor.startsWith('bottom') ? 'flex-end' : doc.anchor.startsWith('middle') ? 'center' : 'flex-start' }}>
                {samples.slice(0, doc.maxVisible).map(([title, body], i) => (
                  <div key={title} style={{ borderLeft: `${4 * s}px solid ${doc.accent}`, fontSize: 18 * s, padding: `${10 * s}px ${14 * s}px`, borderRadius: 10 * s, animationDelay: `${i * 120}ms` }}>
                    <strong style={{ color: doc.accent }}>{title}</strong>
                    <span>{body}</span>
                  </div>
                ))}
              </div>
            );
          }}
        </Stage>
      </div>
    </div>
  );
}
