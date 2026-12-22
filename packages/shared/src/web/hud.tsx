import { useRef, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react';
import { offsetsFromRect, resolveRect, type Rect } from '../layout.ts';
import { BAR_COMPONENTS, HUD_COMPONENTS, HUD_LABELS, type HudComponent, type HudComponentId, type HudDoc } from '../ui.ts';
import { HUD_ICON_COMPONENTS } from './icons.tsx';

export const HUD_FONT_STACKS: Record<HudComponent['font'], string> = {
  sans: "'Inter Variable', Inter, system-ui, sans-serif",
  condensed: "'Barlow Condensed', 'Arial Narrow', sans-serif",
  display: "'Cinzel Variable', Cinzel, Georgia, serif",
  mono: "'JetBrains Mono Variable', ui-monospace, monospace",
  minecraft: "'Pixelify Sans', ui-monospace, monospace",
};

export type HudValue = { text: string; percent?: number };
export const SAMPLE_HUD_VALUES: Record<HudComponentId, HudValue> = {
  health: { text: '76/100', percent: 76 }, hunger: { text: '32/100', percent: 32 }, thirst: { text: '41/100', percent: 41 },
  stamina: { text: '58/100', percent: 58 }, armor: { text: '12/20', percent: 60 }, experience: { text: 'LVL 7', percent: 40 },
  temperature: { text: 'Comfortable', percent: 50 }, compass: { text: 'W · NW · N · NE · E' }, coordinates: { text: 'X 128  Y 64  Z -40' },
  playerId: { text: '#00042' }, cash: { text: '$500' }, bank: { text: '$2,500' }, time: { text: '21:41' }, date: { text: '22 Dec' },
  notifications: { text: 'Maya: Hello bro!' }, status: { text: 'On duty · Miner' },
};

const rgba = (hex: string, alpha: number) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
};

export function HudItem({ id, component: c, rect, value }: { id: HudComponentId; component: HudComponent; rect: Rect; value: HudValue }) {
  const k = rect.scale;
  const Icon = HUD_ICON_COMPONENTS[c.icon];
  const isBar = BAR_COMPONENTS.includes(id);
  const percent = Math.max(0, Math.min(100, value.percent ?? 100));
  const low = isBar && id !== 'temperature' && c.lowThreshold > 0 && percent <= c.lowThreshold;
  const style: CSSProperties = {
    position: 'absolute', left: 0, top: 0, width: rect.width, height: rect.height, boxSizing: 'border-box', display: 'flex', alignItems: 'center',
    gap: c.spacing * k, padding: `${3 * k}px ${8 * k}px`, borderRadius: c.radius * k, color: c.textColor, fontFamily: HUD_FONT_STACKS[c.font],
    fontSize: c.fontSize * k, fontWeight: 600, letterSpacing: '.02em', background: rgba(c.background, c.opacity),
    border: `${c.borderWidth * k}px solid ${rgba(c.borderColor, Math.min(1, c.opacity + 0.1))}`, overflow: 'hidden', whiteSpace: 'nowrap',
    justifyContent: c.align === 'center' ? 'center' : c.align === 'right' ? 'flex-end' : 'flex-start',
  };
  const iconSize = Math.min(rect.height * 0.62, 26 * k);
  return (
    <div className={`hud-item anim-${c.animation}${low ? ' low' : ''}`} style={{ ...style, '--hud-color': c.color } as CSSProperties}>
      {c.showIcon && Icon && (
        <span className="hud-icon" style={{ color: c.color, display: 'inline-flex', flex: 'none' }}><Icon size={iconSize} strokeWidth={2.4} /></span>
      )}
      {isBar ? (
        <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 * k }}>
          {(c.showLabel || c.showValue) && (
            <span style={{ display: 'flex', justifyContent: 'space-between', gap: 6 * k, lineHeight: 1, textTransform: 'uppercase' }}>
              {c.showLabel && <span>{HUD_LABELS[id]}</span>}
              {c.showValue && <span style={{ marginLeft: 'auto', color: low ? c.color : undefined }}>{value.text}</span>}
            </span>
          )}
          {id === 'temperature' ? (
            <span style={{ position: 'relative', height: 5 * k, borderRadius: 3 * k, background: 'linear-gradient(90deg,#38bdf8,#4ade80 50%,#ef4444)' }}>
              <span style={{ position: 'absolute', left: `calc(${percent}% - ${2 * k}px)`, top: -3 * k, width: 4 * k, height: 11 * k, background: '#fff', borderRadius: 2 * k }} />
            </span>
          ) : (
            <span style={{ height: 6 * k, borderRadius: 3 * k, background: 'rgba(255,255,255,.1)', overflow: 'hidden' }}>
              <span className="hud-fill" style={{ display: 'block', height: '100%', width: `${percent}%`, background: c.color }} />
            </span>
          )}
        </span>
      ) : (
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {c.showLabel && <span style={{ opacity: 0.6, marginRight: 6 * k }}>{HUD_LABELS[id]}</span>}
          {c.showValue && value.text}
        </span>
      )}
    </div>
  );
}

type Drag = { id: HudComponentId; mode: 'move' | 'resize'; startX: number; startY: number; rect: Rect; gesture: string };

/**
 * Renders a HUD document on a canvas of the given size. With onChange it becomes the Studio editor:
 * drag to move, corner handle to resize, arrow keys to nudge.
 */
export function HudCanvas({ doc, width, height, values = SAMPLE_HUD_VALUES, selected, onSelect, onChange }: {
  doc: HudDoc; width: number; height: number; values?: Record<HudComponentId, HudValue>;
  selected?: HudComponentId | null; onSelect?: (id: HudComponentId | null) => void;
  /** `gesture` identifies one pointer drag (`drag:N`) or a run of arrow-key nudges, so editors can group undo steps. */
  onChange?: (id: HudComponentId, patch: Partial<HudComponent>, gesture: string) => void;
}) {
  const drag = useRef<Drag | null>(null);
  const gestures = useRef(0);
  const editable = !!onChange;

  const start = (e: ReactPointerEvent, id: HudComponentId, mode: Drag['mode'], rect: Rect) => {
    if (!editable) return;
    e.preventDefault();
    e.stopPropagation();
    onSelect?.(id);
    drag.current = { id, mode, startX: e.clientX, startY: e.clientY, rect, gesture: `drag:${++gestures.current}` };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };
  const move = (e: ReactPointerEvent) => {
    const d = drag.current;
    if (!d || !onChange) return;
    const c = doc.components[d.id];
    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    if (d.mode === 'move') {
      onChange(d.id, offsetsFromRect(c, d.rect.left + dx, d.rect.top + dy, width, height), d.gesture);
    } else {
      const w = Math.round(Math.max(40, Math.min(800, (d.rect.width + dx) / d.rect.scale)));
      const h = Math.round(Math.max(12, Math.min(400, (d.rect.height + dy) / d.rect.scale)));
      // Keep the top-left corner fixed while resizing, whatever the anchor is.
      onChange(d.id, { width: w, height: h, ...offsetsFromRect({ ...c, width: w, height: h }, d.rect.left, d.rect.top, width, height) }, d.gesture);
    }
  };

  return (
    <div className="hud-layer" style={{ position: 'absolute', inset: 0 }} onPointerDown={() => onSelect?.(null)}>
      {HUD_COMPONENTS.map((id) => {
        const c = doc.components[id];
        if (!c.enabled) return null;
        const rect = resolveRect(c, width, height);
        const isSelected = selected === id;
        return (
          <div
            key={id}
            role={editable ? 'button' : undefined}
            tabIndex={editable ? 0 : undefined}
            aria-label={editable ? `HUD ${HUD_LABELS[id]}` : undefined}
            className={`hud-slot${editable ? ' editable' : ''}${isSelected ? ' selected' : ''}`}
            style={{ position: 'absolute', left: rect.left, top: rect.top, width: rect.width, height: rect.height, transform: c.rotation ? `rotate(${c.rotation}deg)` : undefined, touchAction: 'none' }}
            onPointerDown={(e) => start(e, id, 'move', rect)}
            onPointerMove={move}
            onPointerUp={() => (drag.current = null)}
            onPointerCancel={() => (drag.current = null)}
            onKeyDown={(e) => {
              const step = e.shiftKey ? 10 : 1;
              const delta: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
              if (!delta[e.key] || !onChange) return;
              e.preventDefault();
              onSelect?.(id);
              onChange(id, { x: c.x + delta[e.key][0], y: c.y + delta[e.key][1] }, 'nudge');
            }}
          >
            <HudItem id={id} component={c} rect={rect} value={values[id]} />
            {editable && isSelected && (
              <span className="hud-handle" onPointerDown={(e) => start(e, id, 'resize', rect)} onPointerMove={move} onPointerUp={() => (drag.current = null)} onPointerCancel={() => (drag.current = null)} />
            )}
          </div>
        );
      })}
    </div>
  );
}
