'use client';
import { useEffect, useState, type FormEvent } from 'react';
import { Copy, Link2, Play, Unlink } from 'lucide-react';
import { api, CastleArt } from '@thamburaan/shared/web';
import type { Me } from './types';

export function PlayCard({ me, refresh }: { me: Me; refresh: () => Promise<void> }) {
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [ticket, setTicket] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [copied, setCopied] = useState(false);
  const [unlinking, setUnlinking] = useState(false);
  useEffect(() => {
    if (!ticket) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [ticket]);
  const remaining = ticket ? Math.max(0, Math.round((ticket - now) / 1000)) : 0;

  const run = async (fn: () => Promise<unknown>) => {
    setError('');
    try { await fn(); } catch (e) { setError((e as Error).message); }
  };
  const link = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => { await api('/api/me/link', { body: { code } }); setCode(''); await refresh(); });
  };
  const play = () => run(async () => {
    const res = await api<{ expiresAt: number }>('/api/me/play', { method: 'POST' });
    setNow(Date.now());
    setTicket(res.expiresAt);
  });
  const copy = () => navigator.clipboard?.writeText(me.minecraftAddress).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); });

  return (
    <div className="card play-card">
      <CastleArt className="play-art" span={600} />
      <div className="play-body">
        <h2>Play</h2>
        {error && <div className="alert error" role="alert">{error}</div>}
        {!me.link ? (
          <>
            <ol className="steps">
              <li>Start Minecraft Java 26.3 and join <code>{me.minecraftAddress}</code> <button type="button" className="icon-toggle" onClick={copy} aria-label="Copy server address"><Copy size={14} /></button></li>
              <li>The server shows you a 6-character code.</li>
              <li>Enter it here to link your Minecraft account.</li>
            </ol>
            <form className="row" onSubmit={link}>
              <input className="code-input" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="ABC123" maxLength={8} aria-label="Link code" required />
              <button type="submit" className="btn primary"><Link2 size={15} /> Link account</button>
            </form>
          </>
        ) : (
          <>
            <p className="small">Linked to <strong>{me.link.name}</strong></p>
            <div className="row">
              <button type="button" className="btn big primary" onClick={() => void play()} disabled={!me.characters.length}><Play size={20} /> Play</button>
              <button type="button" className="btn ghost" onClick={copy}><Copy size={15} /> {copied ? 'Copied!' : me.minecraftAddress}</button>
            </div>
            {!me.characters.length && <p className="muted small">Create a character first.</p>}
            {ticket && (
              <div className={`alert ${remaining ? 'ok' : 'info'}`} role="status">
                {remaining ? <>You're cleared to join. Connect within <strong>{Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, '0')}</strong> (single use). No password needed in game.</> : 'That play ticket expired. Press Play again.'}
              </div>
            )}
            <button
              type="button"
              className={`btn small ${unlinking ? 'danger' : 'ghost'} unlink`}
              onBlur={() => setUnlinking(false)}
              onClick={() => (unlinking ? void run(async () => { await api('/api/me/link', { method: 'DELETE' }); await refresh(); }) : setUnlinking(true))}
            >
              <Unlink size={13} /> {unlinking ? 'Confirm unlink' : 'Unlink Minecraft'}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
