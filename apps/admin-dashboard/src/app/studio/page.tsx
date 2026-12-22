'use client';
import { useEffect, useState } from 'react';
import { History, Rocket, Save, Undo } from 'lucide-react';
import { dateTime, UI_SURFACES, type UiSurface } from '@thamburaan/shared/web';
import { Confirm, Loading, Modal, PageHeader, useMe } from '../../components/common';
import { HudEditor } from '../../components/studio/HudEditor';
import { LoginEditor } from '../../components/studio/LoginEditor';
import { ChatEditor, NotificationsEditor } from '../../components/studio/OverlayEditor';
import { PhoneEditor } from '../../components/studio/PhoneEditor';
import { useUiDoc } from '../../components/studio/useUiDoc';

const TITLES: Record<UiSurface, string> = { hud: 'HUD', login: 'Sign-in screen', phone: 'Phone', chat: 'Chat', notifications: 'Notifications' };

function Surface({ surface }: { surface: UiSurface }) {
  const me = useMe();
  const studio = useUiDoc(surface);
  const [note, setNote] = useState('');
  const [history, setHistory] = useState(false);
  const { server, doc } = studio;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void studio.save();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (!server || !doc) return <Loading />;
  const changed = studio.unsaved || studio.unpublished;
  return (
    <>
      <div className="publish-bar card">
        <div className="grow">
          <strong>Live: version {server.publishedVersion}</strong>
          <span className={`badge ${changed ? '' : 'ok'}`}>{studio.unsaved ? 'Unsaved changes' : studio.unpublished ? 'Draft not published' : 'Up to date'}</span>
          <span className="muted small">Last saved by {server.updatedBy} · {dateTime(server.updatedAt)}</span>
        </div>
        <button type="button" className="btn small ghost" onClick={() => setHistory(true)}><History size={14} /> Versions</button>
        <Confirm className="btn small ghost" disabled={!changed} label="Discard draft?" onConfirm={studio.discard}><Undo size={14} /> Revert to live</Confirm>
        <button type="button" className="btn small" disabled={!studio.unsaved || studio.busy} onClick={() => void studio.save()}><Save size={14} /> Save draft</button>
        {me.can('ui.publish') ? (
          <>
            <input className="note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Version note" maxLength={120} aria-label="Version note" />
            <button type="button" className="btn small primary" disabled={!changed || studio.busy} onClick={() => void studio.publish(note).then((ok) => ok && setNote(''))}><Rocket size={14} /> Publish</button>
          </>
        ) : <span className="muted small">A senior administrator publishes drafts.</span>}
      </div>

      {surface === 'hud' && <HudEditor doc={doc as never} setDoc={studio.setDoc as never} presets={server.presets} history={studio} />}
      {surface === 'login' && <LoginEditor doc={doc as never} setDoc={studio.setDoc as never} />}
      {surface === 'phone' && <PhoneEditor doc={doc as never} setDoc={studio.setDoc as never} />}
      {surface === 'chat' && <ChatEditor doc={doc as never} setDoc={studio.setDoc as never} />}
      {surface === 'notifications' && <NotificationsEditor doc={doc as never} setDoc={studio.setDoc as never} />}

      {history && (
        <Modal title="Version history" onClose={() => setHistory(false)}>
          <ul className="events">
            {server.versions.map((v) => (
              <li key={v.version}>
                <span className="grow"><strong>v{v.version}</strong> {v.note || <span className="muted">no note</span>}<br /><span className="muted small">{v.created_by} · {dateTime(v.created_at)}</span></span>
                {v.version === server.publishedVersion ? <span className="badge ok">Live</span>
                  : me.can('ui.publish') && <Confirm label="Publish this?" onConfirm={() => void studio.rollback(v.version).then((ok) => ok && setHistory(false))}>Restore</Confirm>}
              </li>
            ))}
          </ul>
        </Modal>
      )}
    </>
  );
}

export default function StudioPage() {
  const [surface, setSurface] = useState<UiSurface>('hud');
  useEffect(() => {
    const fromHash = window.location.hash.slice(1) as UiSurface;
    if (UI_SURFACES.includes(fromHash)) setSurface(fromHash);
  }, []);
  const choose = (s: UiSurface) => {
    setSurface(s);
    window.history.replaceState(null, '', `#${s}`);
  };
  return (
    <>
      <PageHeader title="UI Studio" subtitle="Design what players see. Changes go live only when published.">
        <div className="tabs" role="tablist">
          {UI_SURFACES.map((s) => <button key={s} type="button" role="tab" aria-selected={surface === s} className={surface === s ? 'active' : ''} onClick={() => choose(s)}>{TITLES[s]}</button>)}
        </div>
      </PageHeader>
      <Surface key={surface} surface={surface} />
    </>
  );
}
