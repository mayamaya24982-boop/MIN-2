'use client';
import { AlertTriangle, Banknote, Cpu, Gauge, Link2, Server, UserRound, Users, ArrowLeftRight, Briefcase } from 'lucide-react';
import { api, money, timeAgo, useLoad } from '@thamburaan/shared/web';
import { Loading, PageHeader, Stat, Table } from '../components/common';

type ServerRow = { serverId: string; version: string; tps: number; mspt: number; memoryUsedMb: number; memoryMaxMb: number; maxPlayers: number; playerCount: number; online: boolean; updatedAt: number };
type Overview = {
  status: {
    online: boolean; servers: ServerRow[]; samples: { at: number; tps: number; players: number; memoryMb: number }[];
    players: { uuid: string; name: string; characterName: string | null; authenticated: boolean; client: string; ping: number; world: string; x: number; y: number; z: number }[];
  };
  stats: { accounts: number; characters: number; linked: number; moneySupply: number; transactionsToday: number; pendingApplications: number };
  events: { id: string; kind: string; message: string; created_at: number }[];
  alerts: { id: string; message: string; created_at: number }[];
  memory: number;
};

function Spark({ values, max, color, label }: { values: number[]; max: number; color: string; label: string }) {
  const points = values.map((v, i) => `${(i / Math.max(1, values.length - 1)) * 300},${58 - (Math.min(v, max) / max) * 54}`).join(' ');
  return (
    <figure className="spark">
      <figcaption className="muted small">{label}</figcaption>
      <svg viewBox="0 0 300 60" preserveAspectRatio="none" role="img" aria-label={label}>
        {values.length > 1 ? <polyline points={points} fill="none" stroke={color} strokeWidth="2" vectorEffect="non-scaling-stroke" /> : <text x="150" y="34" textAnchor="middle" fill="currentColor" fontSize="11" opacity=".5">collecting…</text>}
      </svg>
    </figure>
  );
}

export default function OverviewPage() {
  const { data, error } = useLoad(() => api<Overview>('/api/admin/overview'), [], 5000);
  if (!data) return <Loading error={error} />;
  const { status, stats } = data;
  return (
    <>
      <PageHeader title="Overview" subtitle="Live data, refreshed every 5 seconds." />
      {data.alerts.map((a) => <div key={a.id} className="alert error"><AlertTriangle size={15} /> {a.message} · {timeAgo(a.created_at)}</div>)}
      <div className="stats">
        <Stat label="Players online" value={status.players.length} icon={<Users />} tone={status.online ? 'ok' : 'danger'} />
        <Stat label="Accounts" value={stats.accounts} icon={<UserRound />} />
        <Stat label="Characters" value={stats.characters} icon={<UserRound />} />
        <Stat label="Linked Minecraft" value={stats.linked} icon={<Link2 />} />
        <Stat label="Money supply" value={money(stats.moneySupply)} icon={<Banknote />} />
        <Stat label="Transactions (24h)" value={stats.transactionsToday} icon={<ArrowLeftRight />} />
        <Stat label="Pending applications" value={stats.pendingApplications} icon={<Briefcase />} tone={stats.pendingApplications ? 'warn' : undefined} />
        <Stat label="API memory" value={`${Math.round(data.memory / 1048576)} MB`} icon={<Cpu />} />
      </div>
      <div className="two-col">
        <section className="card">
          <div className="card-head"><h2><Server size={17} /> Minecraft server</h2></div>
          {status.servers.length === 0 && <p className="muted">No server has connected yet. Install the Paper plugin and set the same <code>SERVER_API_KEY</code>.</p>}
          {status.servers.map((s) => (
            <div key={s.serverId} className="server">
              <div className="row spread">
                <strong>{s.serverId}</strong>
                <span className={`badge ${s.online ? 'ok' : 'danger'}`}>{s.online ? 'Online' : `Offline · seen ${timeAgo(s.updatedAt)} ago`}</span>
              </div>
              <p className="muted small">{s.version}</p>
              <div className="metrics">
                <span><Gauge size={13} /> TPS <strong className={s.tps < 18 ? 'danger-text' : 'ok-text'}>{s.tps.toFixed(1)}</strong></span>
                <span>MSPT <strong>{s.mspt.toFixed(1)}</strong></span>
                <span>Players <strong>{s.playerCount}/{s.maxPlayers}</strong></span>
                <span>Memory <strong>{Math.round(s.memoryUsedMb)}/{Math.round(s.memoryMaxMb)} MB</strong></span>
              </div>
              <div className="meter"><i style={{ width: `${Math.min(100, (s.memoryUsedMb / Math.max(1, s.memoryMaxMb)) * 100)}%` }} /></div>
            </div>
          ))}
          {status.servers.length > 0 && (
            <div className="sparks">
              <Spark label="TPS" values={status.samples.map((s) => s.tps)} max={20} color="#34d399" />
              <Spark label="Players" values={status.samples.map((s) => s.players)} max={Math.max(5, ...status.samples.map((s) => s.players))} color="#c084fc" />
            </div>
          )}
        </section>
        <section className="card">
          <div className="card-head"><h2>Activity</h2></div>
          <ul className="events">
            {data.events.map((e) => <li key={e.id}><span className={`dot ${e.kind}`} /><span className="grow">{e.message}</span><time className="muted small">{timeAgo(e.created_at)}</time></li>)}
            {data.events.length === 0 && <li className="muted">No events yet.</li>}
          </ul>
        </section>
      </div>
      <section className="card">
        <div className="card-head"><h2>Online now</h2></div>
        <Table
          head={['Player', 'Character', 'Client', 'Ping', 'Location', 'Signed in']}
          empty="Nobody is online."
          rows={status.players.map((p) => ({
            key: p.uuid,
            cells: [p.name, p.characterName ?? '—', p.client === 'enhanced' ? <span className="badge">Enhanced</span> : 'Vanilla', `${p.ping} ms`, `${p.world} ${Math.round(p.x)}, ${Math.round(p.y)}, ${Math.round(p.z)}`, p.authenticated ? <span className="badge ok">Yes</span> : <span className="badge danger">No</span>],
          }))}
        />
      </section>
    </>
  );
}
