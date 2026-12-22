'use client';
import { useEffect, useState } from 'react';
import { Eye, EyeOff, Lock, LockOpen, Redo2, RotateCcw, Undo2 } from 'lucide-react';
import {
  applyPreset, BAR_COMPONENTS, defaultDoc, FONTS, HUD_ANIMATIONS, HUD_COMPONENTS, HUD_ICONS, HUD_LABELS, HudCanvas, REFERENCE, SAMPLE_HUD_VALUES,
  type HudComponent, type HudComponentId,
} from '@thamburaan/shared/web';
import { AnchorPicker, ColorField, NumberField, RangeField, Stage } from './fields';
import type { Editor, ServerDoc } from './useUiDoc';

const ASPECTS: [string, number][] = [['16:9', 16 / 9], ['16:10', 16 / 10], ['4:3', 4 / 3], ['21:9', 21 / 9]];

/** A rough stand-in for the vanilla hotbar so the HUD can be laid out around it. */
function VanillaGhost({ width, height, bars }: { width: number; height: number; bars: boolean }) {
  const s = Math.min(width / REFERENCE.width, height / REFERENCE.height);
  return (
    <div aria-hidden="true">
      <div className="ghost-hotbar" style={{ width: 546 * s, height: 66 * s, bottom: 0 }}>{Array.from({ length: 9 }, (_, i) => <i key={i} />)}</div>
      {bars && (
        <>
          <div className="ghost-row hearts" style={{ width: 243 * s, height: 27 * s, left: width / 2 - 273 * s, bottom: 90 * s }} />
          <div className="ghost-row food" style={{ width: 243 * s, height: 27 * s, left: width / 2 + 30 * s, bottom: 90 * s }} />
        </>
      )}
      <div className="ghost-cross" />
    </div>
  );
}

export function HudEditor({ doc, setDoc, presets, history }: Editor<'hud'> & { presets?: ServerDoc<'hud'>['presets']; history: { canUndo: boolean; canRedo: boolean; undo: () => void; redo: () => void } }) {
  const [selected, setSelected] = useState<HudComponentId>('hunger');
  const [aspect, setAspect] = useState(16 / 9);
  const [snap, setSnap] = useState(true);
  const [grid, setGrid] = useState(false);
  const [preview, setPreview] = useState(100);
  const c = doc.components[selected];

  const patch = (id: HudComponentId, change: Partial<HudComponent>, tag = `${id}:${Object.keys(change).join()}`) =>
    setDoc((d) => ({ ...d, components: { ...d.components, [id]: { ...d.components[id], ...change } } }), tag);
  const set = <K extends keyof HudComponent>(key: K, value: HudComponent[K]) => patch(selected, { [key]: value } as Partial<HudComponent>);
  const drag = (id: HudComponentId, change: Partial<HudComponent>, gesture: string) => {
    const snapped = { ...change };
    if (snap) for (const key of ['x', 'y', 'width', 'height'] as const) if (snapped[key] !== undefined) snapped[key] = Math.round(snapped[key]! / 4) * 4;
    patch(id, snapped, `${gesture}:${id}`);
  };

  // Vitals preview lets the designer check low-value colours and pulse animations.
  const values = preview === 100 ? SAMPLE_HUD_VALUES : Object.fromEntries(HUD_COMPONENTS.map((id) => [id, BAR_COMPONENTS.includes(id) && id !== 'temperature' && id !== 'experience' ? { text: `${preview}/100`, percent: preview } : SAMPLE_HUD_VALUES[id]])) as typeof SAMPLE_HUD_VALUES;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || (e.target as HTMLElement).tagName === 'INPUT') return;
      const key = e.key.toLowerCase();
      if (key === 'z' && !e.shiftKey) { e.preventDefault(); history.undo(); }
      if ((key === 'z' && e.shiftKey) || key === 'y') { e.preventDefault(); history.redo(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [history]);

  return (
    <div className="hud-editor">
      <div className="toolbar card">
        <label className="row small">Preset
          <select value="" onChange={(e) => { if (e.target.value) setDoc((d) => ({ ...applyPreset(e.target.value), hideVanillaBars: d.hideVanillaBars })); }} aria-label="Apply preset">
            <option value="">{presets?.[doc.preset]?.label ?? 'Custom'} — apply…</option>
            {Object.entries(presets ?? {}).map(([id, p]) => <option key={id} value={id}>{p.label}</option>)}
          </select>
        </label>
        <label className="row small">Screen<select value={aspect} onChange={(e) => setAspect(Number(e.target.value))} aria-label="Aspect ratio">{ASPECTS.map(([label, v]) => <option key={label} value={v}>{label}</option>)}</select></label>
        <label className="row small"><input type="checkbox" checked={snap} onChange={(e) => setSnap(e.target.checked)} /> Snap</label>
        <label className="row small"><input type="checkbox" checked={grid} onChange={(e) => setGrid(e.target.checked)} /> Grid</label>
        <label className="row small"><input type="checkbox" checked={doc.hideVanillaBars} onChange={(e) => setDoc((d) => ({ ...d, hideVanillaBars: e.target.checked }))} /> Hide vanilla bars</label>
        <label className="row small">Vitals {preview}%<input type="range" min={0} max={100} value={preview} onChange={(e) => setPreview(Number(e.target.value))} aria-label="Preview vitals" /></label>
        <span className="row">
          <button type="button" className="btn small" onClick={history.undo} disabled={!history.canUndo} aria-label="Undo" title="Undo (Ctrl+Z)"><Undo2 size={14} /></button>
          <button type="button" className="btn small" onClick={history.redo} disabled={!history.canRedo} aria-label="Redo" title="Redo (Ctrl+Shift+Z)"><Redo2 size={14} /></button>
        </span>
      </div>

      <div className="hud-columns">
        <ul className="component-list card" aria-label="HUD components">
          {HUD_COMPONENTS.map((id) => {
            const item = doc.components[id];
            return (
              <li key={id} className={selected === id ? 'active' : ''}>
                <button type="button" className="name" onClick={() => setSelected(id)}><i style={{ background: item.color }} />{HUD_LABELS[id]}</button>
                <button type="button" className="mini" aria-label={`${item.enabled ? 'Hide' : 'Show'} ${HUD_LABELS[id]}`} onClick={() => patch(id, { enabled: !item.enabled }, '')}>{item.enabled ? <Eye size={14} /> : <EyeOff size={14} />}</button>
                <button type="button" className="mini" aria-label={`${item.locked ? 'Unlock' : 'Lock'} ${HUD_LABELS[id]} for players`} title={item.locked ? 'Players cannot change this' : 'Players may move or restyle this'} onClick={() => patch(id, { locked: !item.locked }, '')}>{item.locked ? <Lock size={14} /> : <LockOpen size={14} />}</button>
              </li>
            );
          })}
        </ul>

        <div>
          <Stage aspect={aspect} className={`game-scene${grid ? ' grid' : ''}`}>
            {(width, height) => (
              <>
                <VanillaGhost width={width} height={height} bars={!doc.hideVanillaBars} />
                <HudCanvas doc={doc} width={width} height={height} values={values} selected={selected} onSelect={(id) => id && setSelected(id)} onChange={drag} />
              </>
            )}
          </Stage>
          <p className="muted small">Drag to move, pull the corner handle to resize, arrow keys nudge (Shift = 10). Positions are stored relative to the anchor on a 1920×1080 canvas.</p>
        </div>

        <aside className="inspector card" aria-label="Properties">
          <div className="row spread">
            <h3>{HUD_LABELS[selected]}</h3>
            <button type="button" className="btn small ghost" onClick={() => patch(selected, defaultDoc('hud').components[selected], '')}><RotateCcw size={13} /> Default</button>
          </div>
          <div className="row">
            <label className="row small"><input type="checkbox" checked={c.enabled} onChange={(e) => set('enabled', e.target.checked)} /> Enabled</label>
            <label className="row small"><input type="checkbox" checked={c.locked} onChange={(e) => set('locked', e.target.checked)} /> Locked for players</label>
          </div>
          <details open>
            <summary>Position & size</summary>
            <div className="grid2">
              <AnchorPicker value={c.anchor} onChange={(anchor) => patch(selected, { anchor, x: 0, y: 0 }, '')} />
              <div className="stack">
                <NumberField label="X" value={c.x} min={-1920} max={1920} onChange={(v) => set('x', v)} />
                <NumberField label="Y" value={c.y} min={-1080} max={1080} onChange={(v) => set('y', v)} />
              </div>
              <NumberField label="Width" value={c.width} min={40} max={800} onChange={(v) => set('width', v)} />
              <NumberField label="Height" value={c.height} min={12} max={400} onChange={(v) => set('height', v)} />
            </div>
            <RangeField label="Scale" value={c.scale} min={0.5} max={3} step={0.05} onChange={(v) => set('scale', v)} format={(v) => `${v.toFixed(2)}×`} />
            <RangeField label="Rotation" value={c.rotation} min={-180} max={180} step={1} onChange={(v) => set('rotation', v)} format={(v) => `${v}°`} />
          </details>
          <details open>
            <summary>Colour & style</summary>
            <div className="grid2">
              <ColorField label="Accent" value={c.color} onChange={(v) => set('color', v)} />
              <ColorField label="Text" value={c.textColor} onChange={(v) => set('textColor', v)} />
              <ColorField label="Background" value={c.background} onChange={(v) => set('background', v)} />
              <ColorField label="Border" value={c.borderColor} onChange={(v) => set('borderColor', v)} />
              <NumberField label="Border width" value={c.borderWidth} min={0} max={8} onChange={(v) => set('borderWidth', v)} />
              <NumberField label="Corner radius" value={c.radius} min={0} max={40} onChange={(v) => set('radius', v)} />
            </div>
            <RangeField label="Background opacity" value={c.opacity} min={0} max={1} step={0.02} onChange={(v) => set('opacity', v)} format={(v) => `${Math.round(v * 100)}%`} />
          </details>
          <details>
            <summary>Icon & text</summary>
            <div className="grid2">
              <label className="label">Icon<select value={c.icon} onChange={(e) => set('icon', e.target.value as HudComponent['icon'])}>{HUD_ICONS.map((i) => <option key={i} value={i}>{i}</option>)}</select></label>
              <label className="label">Font<select value={c.font} onChange={(e) => set('font', e.target.value as HudComponent['font'])}>{FONTS.map((f) => <option key={f} value={f}>{f}</option>)}</select></label>
              <NumberField label="Font size" value={c.fontSize} min={8} max={48} onChange={(v) => set('fontSize', v)} />
              <NumberField label="Spacing" value={c.spacing} min={0} max={32} onChange={(v) => set('spacing', v)} />
              <label className="label">Align<select value={c.align} onChange={(e) => set('align', e.target.value as HudComponent['align'])}><option value="left">left</option><option value="center">center</option><option value="right">right</option></select></label>
              <label className="label">Animation<select value={c.animation} onChange={(e) => set('animation', e.target.value as HudComponent['animation'])}>{HUD_ANIMATIONS.map((a) => <option key={a} value={a}>{a}</option>)}</select></label>
              {BAR_COMPONENTS.includes(selected) && <NumberField label="Low warning at %" value={c.lowThreshold} min={0} max={100} onChange={(v) => set('lowThreshold', v)} />}
            </div>
            <div className="row">
              <label className="row small"><input type="checkbox" checked={c.showIcon} onChange={(e) => set('showIcon', e.target.checked)} /> Icon</label>
              <label className="row small"><input type="checkbox" checked={c.showLabel} onChange={(e) => set('showLabel', e.target.checked)} /> Label</label>
              <label className="row small"><input type="checkbox" checked={c.showValue} onChange={(e) => set('showValue', e.target.checked)} /> Value</label>
            </div>
          </details>
        </aside>
      </div>
    </div>
  );
}
