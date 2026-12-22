import { Globe, MessagesSquare } from 'lucide-react';
import type { CSSProperties, ReactNode } from 'react';
import type { LoginDoc } from '../ui.ts';

export type LoginStatus = { online: boolean; players: number; maxPlayers?: number | null } | null;

/** The sign-in screen, shared by the player portal and the admin UI Studio preview. */
export function LoginScreen({ doc, status, announcements = [], action, brand, children, preview = false }: {
  doc: LoginDoc; status: LoginStatus; announcements?: { id: string; title: string; body: string }[];
  action: ReactNode; brand?: ReactNode; children: ReactNode; preview?: boolean;
}) {
  const link = (url: string, label: string, icon: ReactNode) =>
    url ? (
      <a className="login-link" href={preview ? undefined : url} target="_blank" rel="noreferrer">{icon}{label}</a>
    ) : (
      <span className="login-link muted" title="Not configured yet">{icon}{label}</span>
    );
  return (
    <div className="login-screen" data-bg={doc.background} style={{ '--accent': doc.accent, '--accent-2': doc.accent2 } as CSSProperties}>
      <div className="login-deco" aria-hidden="true">
        <i className="chevron tl" /><i className="chevron tr" /><i className="chevron bl" /><i className="chevron br" />
        <i className="vline v1" /><i className="vline v2" /><i className="vline v3" />
      </div>
      <header className="login-top">
        <div>{brand}</div>
        {doc.showServerStatus && (
          <span className={`status-pill ${status?.online ? 'on' : 'off'}`}>
            <i />{status === null ? 'Connecting…' : status.online ? `Server online · ${status.players}${status.maxPlayers ? `/${status.maxPlayers}` : ''} players` : 'Server offline'}
          </span>
        )}
      </header>
      <main className="login-main">
        <h1 className="login-title">{doc.title}</h1>
        <p className="login-subtitle">{doc.subtitle}</p>
        <p className="login-desc">{doc.description}</p>
        {children}
        {announcements.length > 0 && (
          <ul className="login-news">
            {announcements.map((a) => <li key={a.id}><strong>{a.title}</strong><span>{a.body}</span></li>)}
          </ul>
        )}
      </main>
      <footer className="login-bar">
        {link(doc.discordUrl, 'Discord', <MessagesSquare size={20} />)}
        <div className="login-action">{action}</div>
        {link(doc.websiteUrl, 'Website', <Globe size={20} />)}
      </footer>
    </div>
  );
}

export function Field({ icon, ...props }: React.InputHTMLAttributes<HTMLInputElement> & { icon: ReactNode; trailing?: ReactNode }) {
  const { trailing, ...input } = props;
  return (
    <label className="field">
      <span className="field-icon">{icon}</span>
      <input {...input} />
      {trailing}
      <span className="field-ticks" aria-hidden="true"><i /><i /><i /></span>
    </label>
  );
}
