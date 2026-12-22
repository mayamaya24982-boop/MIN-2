'use client';
import { useEffect, useState, type FormEvent } from 'react';
import { Save } from 'lucide-react';
import { api, dateTime, useLoad } from '@thamburaan/shared/web';
import { Loading, PageHeader, useAction, useMe } from '../../components/common';

type Field = { key: string; label: string; type: 'int' | 'float' | 'bool' | 'text' | 'lines' | 'words' | 'select'; options?: [string, string][]; help?: string };
const SECTIONS: { key: string; title: string; fields: Field[] }[] = [
  { key: 'server', title: 'Server', fields: [
    { key: 'name', label: 'Server name', type: 'text' },
    { key: 'maxCharacters', label: 'Characters per account', type: 'int' },
    { key: 'rules', label: 'Rules (one per line)', type: 'lines' },
  ] },
  { key: 'auth', title: 'Sign-in & joining', fields: [
    { key: 'mode', label: 'Unauthenticated players', type: 'select', options: [['limbo', 'Wait (limbo)'], ['strict', 'Kick (strict)']], help: 'Limbo: frozen until /login or website Play. Strict: kicked until Play is pressed on the website.' },
    { key: 'rememberIpHours', label: 'Remember the same IP (hours, 0 = off)', type: 'int' },
    { key: 'ticketMinutes', label: 'Play ticket lifetime (minutes)', type: 'int' },
    { key: 'linkCodeMinutes', label: 'Link code lifetime (minutes)', type: 'int' },
  ] },
  { key: 'economy', title: 'Economy', fields: [
    { key: 'startingCash', label: 'Starting cash', type: 'int' },
    { key: 'startingBank', label: 'Starting bank balance', type: 'int' },
    { key: 'maxTransfer', label: 'Maximum transfer', type: 'int' },
    { key: 'payIntervalMinutes', label: 'Salary interval (minutes online)', type: 'int' },
    { key: 'orgCreationCost', label: 'Organization fee', type: 'int' },
    { key: 'propertySellPercent', label: 'Property sell-back %', type: 'int' },
  ] },
  { key: 'gameplay', title: 'Survival & roleplay', fields: [
    { key: 'hungerDrainMultiplier', label: 'Hunger drain multiplier', type: 'float' },
    { key: 'thirstEnabled', label: 'Thirst', type: 'bool' },
    { key: 'thirstPerMinute', label: 'Thirst per minute', type: 'float' },
    { key: 'staminaEnabled', label: 'Stamina', type: 'bool' },
    { key: 'temperatureEnabled', label: 'Temperature', type: 'bool' },
    { key: 'lowHungerWarning', label: 'Low hunger warning', type: 'bool' },
  ] },
  { key: 'chat', title: 'Chat moderation', fields: [
    { key: 'bannedWords', label: 'Blocked words (comma separated)', type: 'words', help: 'Matched after normalising look-alike characters.' },
    { key: 'spamPer10s', label: 'Messages allowed per 10 seconds', type: 'int' },
    { key: 'strikeLimit', label: 'Filter strikes before auto-mute', type: 'int' },
    { key: 'muteMinutes', label: 'Auto-mute length (minutes)', type: 'int' },
    { key: 'adCost', label: 'Price of an /ad', type: 'int' },
  ] },
];

function Section({ section, value, canEdit, onSaved }: { section: (typeof SECTIONS)[number]; value: Record<string, any>; canEdit: boolean; onSaved: () => void }) {
  const run = useAction();
  const toForm = (v: Record<string, any>) => Object.fromEntries(section.fields.map((f) => [f.key, f.type === 'lines' ? v[f.key].join('\n') : f.type === 'words' ? v[f.key].join(', ') : v[f.key]]));
  const [form, setForm] = useState<Record<string, any>>(() => toForm(value));
  const stored = JSON.stringify(value);
  useEffect(() => setForm(toForm(value)), [stored]);
  const save = async (e: FormEvent) => {
    e.preventDefault();
    const body = Object.fromEntries(section.fields.map((f) => {
      const v = form[f.key];
      if (f.type === 'int' || f.type === 'float') return [f.key, Number(v)];
      if (f.type === 'lines') return [f.key, String(v).split('\n').map((s) => s.trim()).filter(Boolean)];
      if (f.type === 'words') return [f.key, String(v).split(',').map((s) => s.trim()).filter(Boolean)];
      return [f.key, v];
    }));
    if (await run(() => api(`/api/admin/config/${section.key}`, { method: 'PUT', body }), `${section.title} saved`)) onSaved();
  };
  return (
    <form className="card stack" onSubmit={save}>
      <div className="card-head"><h2>{section.title}</h2>{canEdit && <button type="submit" className="btn small primary"><Save size={13} /> Save</button>}</div>
      <fieldset disabled={!canEdit} className="fields">
        {section.fields.map((f) => f.type === 'bool' ? (
          <label key={f.key} className="row small"><input type="checkbox" checked={!!form[f.key]} onChange={(e) => setForm({ ...form, [f.key]: e.target.checked })} /> {f.label}</label>
        ) : (
          <label key={f.key} className={`label${f.type === 'lines' || f.type === 'words' ? ' full' : ''}`}>
            {f.label}
            {f.type === 'lines' || f.type === 'words' ? <textarea rows={f.type === 'lines' ? 5 : 2} value={form[f.key]} onChange={(e) => setForm({ ...form, [f.key]: e.target.value })} />
              : f.type === 'select' ? <select value={form[f.key]} onChange={(e) => setForm({ ...form, [f.key]: e.target.value })}>{f.options!.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
                : <input type={f.type === 'text' ? 'text' : 'number'} step={f.type === 'float' ? '0.1' : '1'} value={form[f.key]} onChange={(e) => setForm({ ...form, [f.key]: e.target.value })} required />}
            {f.help && <span className="muted small">{f.help}</span>}
          </label>
        ))}
      </fieldset>
    </form>
  );
}

type Config = {
  config: Record<string, Record<string, any>>;
  system: { database: string; environment: string; minecraftAddress: string; publicApiUrl: string; node: string; resourcePack: { file: string; version: string; sha1: string } | null; migrations: { name: string; applied_at: number }[] };
};

export default function SettingsPage() {
  const me = useMe();
  const { data, error, reload } = useLoad(() => api<Config>('/api/admin/config'), []);
  if (!data) return <Loading error={error} />;
  const s = data.system;
  return (
    <>
      <PageHeader title="Configuration" subtitle={me.can('config.manage') ? 'Changes apply to the running server.' : 'Read only: a senior administrator can edit these.'} />
      <div className="config-grid">
        {SECTIONS.map((section) => <Section key={section.key} section={section} value={data.config[section.key]} canEdit={me.can('config.manage')} onSaved={() => void reload()} />)}
        <section className="card">
          <div className="card-head"><h2>System</h2></div>
          <dl className="kv">
            <dt>Database</dt><dd>{s.database}</dd>
            <dt>Environment</dt><dd>{s.environment}</dd>
            <dt>Node</dt><dd>{s.node}</dd>
            <dt>Minecraft address</dt><dd>{s.minecraftAddress}</dd>
            <dt>Public API</dt><dd>{s.publicApiUrl}</dd>
            <dt>Resource pack</dt><dd>{s.resourcePack ? `${s.resourcePack.file} (v${s.resourcePack.version})` : 'Not built — run npm run pack'}</dd>
            <dt>Migrations</dt><dd>{s.migrations.map((m) => <div key={m.name}>{m.name} <span className="muted small">{dateTime(m.applied_at)}</span></div>)}</dd>
          </dl>
        </section>
      </div>
    </>
  );
}
