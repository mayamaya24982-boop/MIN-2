'use client';
import { useEffect, useRef, useState } from 'react';
import { Lock, RotateCcw, Save } from 'lucide-react';
import { api, effectiveHud, HudCanvas, HUD_COMPONENTS, HUD_LABELS, type HudComponent, type HudComponentId, type HudDoc, type HudOverrides } from '@thamburaan/shared/web';

export function HudSettings() {
  const [published, setPublished] = useState<HudDoc | null>(null);
  const [overrides, setOverrides] = useState<HudOverrides>({});
  const [selected, setSelected] = useState<HudComponentId | null>('hunger');
  const [status, setStatus] = useState('');
  const [width, setWidth] = useState(640);
  const stage = useRef<HTMLDivElement>(null);

  useEffect(() => {
    void api<{ published: HudDoc; overrides: HudOverrides }>('/api/me/hud').then((r) => { setPublished(r.published); setOverrides(r.overrides); });
  }, []);
  useEffect(() => {
    if (!stage.current) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(stage.current);
    return () => observer.disconnect();
  }, [published]);

  if (!published) return <div className="card">Loading your HUD…</div>;
  const doc = effectiveHud(published, overrides);
  const patch = (id: HudComponentId, change: Partial<HudComponent>) => {
    if (published.components[id].locked) return setStatus(`${HUD_LABELS[id]} is locked by the server.`);
    const allowed = ['enabled', 'anchor', 'x', 'y', 'scale', 'opacity', 'color', 'width'] as const;
    const clean = Object.fromEntries(Object.entries(change).filter(([k]) => (allowed as readonly string[]).includes(k)));
    setOverrides((o) => ({ ...o, [id]: { ...o[id], ...clean } }));
    setStatus('Unsaved changes');
  };
  const save = async (next: HudOverrides) => {
    const res = await api<{ overrides: HudOverrides }>('/api/me/hud', { method: 'PUT', body: { overrides: next } });
    setOverrides(res.overrides);
    setStatus('Saved. Applies in game within a few seconds.');
  };
  const current = selected ? doc.components[selected] : null;

  return (
    <div className="card">
      <div className="card-head">
        <h2>My HUD</h2>
        <span className="muted small" role="status">{status}</span>
      </div>
      <p className="muted small">Drag elements to move them. The enhanced client uses the full layout; vanilla players see the same values on the action bar, boss bar and sidebar.</p>
      <div className="stage" ref={stage} style={{ height: (width * 9) / 16 }}>
        <HudCanvas doc={doc} width={width} height={(width * 9) / 16} selected={selected} onSelect={(id) => id && setSelected(id)} onChange={patch} />
      </div>
      <div className="row hud-controls">
        <label className="label">Element
          <select value={selected ?? ''} onChange={(e) => setSelected(e.target.value as HudComponentId)}>
            {HUD_COMPONENTS.map((id) => <option key={id} value={id}>{HUD_LABELS[id]}{published.components[id].locked ? ' (locked)' : ''}</option>)}
          </select>
        </label>
        {current && selected && (published.components[selected].locked ? (
          <span className="badge"><Lock size={12} /> Locked by the server</span>
        ) : (
          <>
            <label className="row small"><input type="checkbox" checked={current.enabled} onChange={(e) => patch(selected, { enabled: e.target.checked })} /> Visible</label>
            <label className="label">Scale {current.scale.toFixed(2)}<input type="range" min={0.5} max={2} step={0.05} value={current.scale} onChange={(e) => patch(selected, { scale: Number(e.target.value) })} /></label>
            <label className="label">Opacity<input type="range" min={0.2} max={1} step={0.02} value={current.opacity} onChange={(e) => patch(selected, { opacity: Number(e.target.value) })} /></label>
            <label className="label">Colour<input type="color" value={current.color} onChange={(e) => patch(selected, { color: e.target.value })} /></label>
          </>
        ))}
      </div>
      <div className="row">
        <button type="button" className="btn primary" onClick={() => void save(overrides).catch((e) => setStatus((e as Error).message))}><Save size={15} /> Save my layout</button>
        <button type="button" className="btn" onClick={() => void save({})}><RotateCcw size={15} /> Reset to server default</button>
      </div>
    </div>
  );
}
