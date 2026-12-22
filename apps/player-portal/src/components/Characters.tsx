'use client';
import { useState, type FormEvent } from 'react';
import { Check, Plus, Trash2, UserRound } from 'lucide-react';
import { api, money } from '@thamburaan/shared/web';
import type { Character, Me } from './types';

const hours = (s: number) => `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`;

export function Characters({ me, refresh }: { me: Me; refresh: () => Promise<void> }) {
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ firstName: '', lastName: '', backstory: '' });
  const [error, setError] = useState('');
  const [deleting, setDeleting] = useState<string | null>(null);
  const showForm = creating || me.characters.length === 0;

  const run = async (fn: () => Promise<unknown>) => {
    setError('');
    try {
      await fn();
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const create = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      await api('/api/characters', { body: form });
      setForm({ firstName: '', lastName: '', backstory: '' });
      setCreating(false);
    });
  };

  return (
    <div className="card">
      <div className="card-head">
        <h2>Characters</h2>
        <span className="muted small">{me.characters.length}/{me.maxCharacters} slots</span>
      </div>
      {error && <div className="alert error" role="alert">{error}</div>}
      <div className="characters">
        {me.characters.map((c: Character) => (
          <article key={c.id} className={`character ${c.active ? 'active' : ''}`}>
            <div className="portrait"><UserRound size={34} /></div>
            <div className="grow">
              <h3>{c.name}</h3>
              <p className="muted small">Level {c.level} · {c.job ?? 'Unemployed'} · {hours(c.playtimeSeconds)} played</p>
              <p className="small">{money(c.cash)} cash · {money(c.bank)} bank · {c.reputation} reputation</p>
              {c.backstory && <p className="muted small backstory">{c.backstory}</p>}
            </div>
            <div className="character-actions">
              {c.active ? <span className="badge ok"><Check size={12} /> Playing as</span> : <button type="button" className="btn small primary" onClick={() => void run(() => api(`/api/characters/${c.id}/select`, { method: 'POST' }))}>Select</button>}
              {deleting === c.id ? (
                <button type="button" className="btn small danger" onClick={() => void run(async () => { await api(`/api/characters/${c.id}`, { method: 'DELETE' }); setDeleting(null); })} onBlur={() => setDeleting(null)}>Delete forever?</button>
              ) : (
                <button type="button" className="btn small ghost" aria-label={`Delete ${c.name}`} onClick={() => setDeleting(c.id)}><Trash2 size={14} /></button>
              )}
            </div>
          </article>
        ))}
        {!showForm && me.characters.length < me.maxCharacters && (
          <button type="button" className="character new" onClick={() => setCreating(true)}><Plus size={20} /> New character</button>
        )}
      </div>
      {showForm && me.characters.length < me.maxCharacters && (
        <form className="stack create-form" onSubmit={create}>
          <h3>Create your character</h3>
          <div className="row">
            <label className="label grow">First name<input value={form.firstName} onChange={(e) => setForm({ ...form, firstName: e.target.value })} required minLength={2} maxLength={16} /></label>
            <label className="label grow">Last name<input value={form.lastName} onChange={(e) => setForm({ ...form, lastName: e.target.value })} required minLength={2} maxLength={16} /></label>
          </div>
          <label className="label">Backstory (optional)<textarea value={form.backstory} onChange={(e) => setForm({ ...form, backstory: e.target.value })} maxLength={400} /></label>
          <div className="row">
            <button type="submit" className="btn primary">Create character</button>
            {me.characters.length > 0 && <button type="button" className="btn ghost" onClick={() => setCreating(false)}>Cancel</button>}
          </div>
        </form>
      )}
    </div>
  );
}
