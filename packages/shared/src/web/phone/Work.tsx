import { Briefcase, CheckCircle2, Trophy } from 'lucide-react';
import { useState } from 'react';
import { money } from '../api.ts';
import { AppHeader, Body, ConfirmButton } from './common.tsx';
import { usePhone, useView } from './context.tsx';

type Jobs = {
  payIntervalMinutes: number; currentJob: string | null; nextPayInMinutes: number | null;
  jobs: { id: string; name: string; description: string; salary: number; filled: number; maxSlots: number; requiresApproval: boolean; pending: boolean }[];
};

export function Jobs() {
  const { run } = usePhone();
  const { data, error } = useView<Jobs>('jobs');
  const [applying, setApplying] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  return (
    <>
      <AppHeader title="Jobs" subtitle={data ? `Paid every ${data.payIntervalMinutes} min online` : undefined} />
      <Body loading={!data} error={error}>
        {data?.jobs.map((job) => {
          const current = data.currentJob === job.id;
          return (
            <article key={job.id} className={`p-card p-item ${current ? 'highlight' : ''}`}>
              <header><span className="p-circle"><Briefcase size={16} /></span><span className="p-row-text"><strong>{job.name}</strong><small>{money(job.salary)} per pay · {job.filled}/{job.maxSlots} filled</small></span></header>
              <p>{job.description}</p>
              {current ? (
                <div className="p-inline spread">
                  <small><CheckCircle2 size={13} /> Your job · next pay in {data.nextPayInMinutes} min</small>
                  <ConfirmButton onConfirm={() => run('job.quit', {}, 'You quit your job')} confirmLabel="Really quit?">Quit</ConfirmButton>
                </div>
              ) : job.pending ? (
                <small className="p-muted">Application pending review</small>
              ) : applying === job.id ? (
                <form className="p-form" onSubmit={async (e) => { e.preventDefault(); if (await run('job.apply', { jobId: job.id, message }, 'Application sent')) setApplying(null); }}>
                  <textarea value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Tell staff why you're a good fit" maxLength={300} aria-label="Application message" />
                  <div className="p-inline"><button type="submit" className="p-btn primary">Submit</button><button type="button" className="p-btn" onClick={() => setApplying(null)}>Cancel</button></div>
                </form>
              ) : (
                <button
                  type="button"
                  className="p-btn primary"
                  disabled={!!data.currentJob || job.filled >= job.maxSlots}
                  onClick={() => (job.requiresApproval ? (setApplying(job.id), setMessage('')) : void run('job.apply', { jobId: job.id }, `Hired as ${job.name}`))}
                >
                  {job.filled >= job.maxSlots ? 'No openings' : data.currentJob ? 'Quit current job first' : job.requiresApproval ? 'Apply' : 'Take job'}
                </button>
              )}
            </article>
          );
        })}
      </Body>
    </>
  );
}

type Mission = { id: string; title: string; description: string; target: number; reward_cash: number; reward_xp: number; progress: number; completed_at: number | null; claimed_at: number | null };

export function Missions() {
  const { run } = usePhone();
  const { data, error } = useView<{ missions: Mission[] }>('missions');
  return (
    <>
      <AppHeader title="Missions" />
      <Body loading={!data} error={error}>
        {data?.missions.map((m) => (
          <article key={m.id} className="p-card p-item">
            <header><span className="p-circle gold"><Trophy size={16} /></span><span className="p-row-text"><strong>{m.title}</strong><small>{m.description}</small></span></header>
            <div className="p-progress" role="progressbar" aria-valuenow={m.progress} aria-valuemin={0} aria-valuemax={m.target}><i style={{ width: `${Math.min(100, (m.progress / m.target) * 100)}%` }} /></div>
            <div className="p-inline spread">
              <small>{Math.min(m.progress, m.target)}/{m.target} · {money(m.reward_cash)} + {m.reward_xp} XP</small>
              {m.claimed_at ? <small className="p-in"><CheckCircle2 size={13} /> Claimed</small>
                : m.completed_at ? <button type="button" className="p-btn primary" onClick={() => void run('mission.claim', { missionId: m.id }, 'Reward claimed')}>Claim</button>
                  : <small className="p-muted">In progress</small>}
            </div>
          </article>
        ))}
      </Body>
    </>
  );
}
