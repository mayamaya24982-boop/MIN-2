'use client';
import { api, dateTime, useLoad } from '@thamburaan/shared/web';
import { Loading, PageHeader, useAction } from '../../components/common';

type Application = { id: string; job: string; applicant: string; message: string; created_at: number; status: string };

export default function ApplicationsPage() {
  const run = useAction();
  const { data, error, reload } = useLoad(() => api<{ applications: Application[] }>('/api/admin/applications'), [], 15_000);
  if (!data) return <Loading error={error} />;
  const decide = (id: string, accept: boolean) => run(() => api(`/api/admin/applications/${id}`, { body: { accept } }), accept ? 'Application accepted' : 'Application declined').then(() => reload());
  return (
    <>
      <PageHeader title="Job applications" subtitle="Jobs that require approval." />
      <div className="stack">
        {data.applications.length === 0 && <div className="card muted">No pending applications.</div>}
        {data.applications.map((a) => (
          <div key={a.id} className="card row spread">
            <div className="grow">
              <strong>{a.applicant}</strong> applied for <strong>{a.job}</strong>
              <p className="small">{a.message || <span className="muted">No message.</span>}</p>
              <span className="muted small">{dateTime(a.created_at)}</span>
            </div>
            <div className="row">
              <button type="button" className="btn primary small" onClick={() => void decide(a.id, true)}>Accept</button>
              <button type="button" className="btn small" onClick={() => void decide(a.id, false)}>Decline</button>
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
