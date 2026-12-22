import { BadgeCheck, Bell, Feather, MessageSquarePlus, Send, Settings as SettingsIcon } from 'lucide-react';
import { PHONE_APP_LABELS, type PhoneAppId } from '../../ui.ts';
import { money, timeAgo } from '../api.ts';
import { CastleArt, Wordmark } from '../brand.tsx';
import { AppIcon } from '../icons.tsx';
import { AppHeader, Avatar, Body, Row } from './common.tsx';
import { usePhone, useView } from './context.tsx';

type HomeData = {
  brand: { name: string; sub: string; welcomeTitle: string; welcomeBody: string };
  profile: { name: string; level: number; role: string; cash: number; bank: number; job: string | null };
  apps: { id: PhoneAppId; label: string }[];
  unreadMessages: number; unreadNotifications: number;
  recent: { id: string; title: string; unread: number; lastMessage: { body: string; at: number; mine: boolean } | null }[];
  announcements: { id: string; title: string; body: string }[];
};

function AppGrid({ apps, badges }: { apps: { id: PhoneAppId; label: string }[]; badges: Partial<Record<PhoneAppId, number>> }) {
  const { push } = usePhone();
  return (
    <div className="p-grid">
      {apps.map((app) => (
        <button type="button" key={app.id} className="p-app" onClick={() => push(app.id)} data-app={app.id}>
          <span className="p-app-wrap">
            <AppIcon id={app.id} />
            {!!badges[app.id] && <em className="p-badge">{badges[app.id]}</em>}
          </span>
          <span>{app.label}</span>
        </button>
      ))}
    </div>
  );
}

export function Home() {
  const { push, toast } = usePhone();
  const { data, error } = useView<HomeData>('home');
  return (
    <Body loading={!data} error={error} className="p-home">
      {data && (
        <>
          <Wordmark brand={data.brand.name} sub={data.brand.sub} size={34} />
          <div className="p-card p-profile">
            <Avatar name={data.profile.name} size={46} />
            <div className="p-row-text">
              <strong>{data.profile.name} <BadgeCheck size={14} className="p-verified" /></strong>
              <small>Level {data.profile.level} · {data.profile.role}{data.profile.job ? ` · ${data.profile.job}` : ''}</small>
              <small className="p-money">{money(data.profile.cash)} cash · {money(data.profile.bank)} bank</small>
            </div>
            <button type="button" className="p-icon-btn" onClick={() => push('notifications')} aria-label="Notifications">
              <Bell size={18} />{data.unreadNotifications > 0 && <em className="p-badge">{data.unreadNotifications}</em>}
            </button>
            <button type="button" className="p-icon-btn" onClick={() => push('settings')} aria-label="Settings"><SettingsIcon size={18} /></button>
          </div>
          <button type="button" className="p-banner" onClick={() => (data.announcements[0] ? push('info') : toast(data.brand.welcomeBody))}>
            <CastleArt className="p-banner-art" />
            <span><strong>{data.brand.welcomeTitle}</strong><small>{data.announcements[0]?.title ?? data.brand.welcomeBody}</small></span>
          </button>
          <div className="p-section"><strong>Quick Apps</strong><button type="button" onClick={() => push('drawer')}>See all</button></div>
          <AppGrid apps={data.apps.slice(0, 8)} badges={{ messages: data.unreadMessages }} />
          <div className="p-section"><strong>Messages</strong><button type="button" onClick={() => push('messages')}>Open</button></div>
          <div className="p-card p-list">
            {data.recent.length === 0 && <div className="p-empty small">No messages yet. Say hello!</div>}
            {data.recent.map((c) => (
              <Row
                key={c.id}
                icon={<Avatar name={c.title} size={34} />}
                title={c.title}
                subtitle={c.lastMessage ? `${c.lastMessage.mine ? 'You: ' : ''}${c.lastMessage.body}` : 'No messages yet'}
                right={<>{c.lastMessage && <small>{timeAgo(c.lastMessage.at)}</small>}{c.unread > 0 && <em className="p-badge static">{c.unread}</em>}</>}
                onClick={() => push('chat', { id: c.id })}
              />
            ))}
          </div>
        </>
      )}
    </Body>
  );
}

export function Drawer() {
  const { data, error } = useView<HomeData>('home');
  return (
    <>
      <AppHeader title="All apps" />
      <Body loading={!data} error={error}>{data && <AppGrid apps={data.apps} badges={{ messages: data.unreadMessages }} />}</Body>
    </>
  );
}

export function Compose() {
  const { push } = usePhone();
  return (
    <>
      <AppHeader title="New" />
      <Body>
        <div className="p-card p-list">
          <Row icon={<span className="p-circle"><MessageSquarePlus size={18} /></span>} title="New message" subtitle={`Start a ${PHONE_APP_LABELS.messages} chat or group`} onClick={() => push('newchat')} />
          <Row icon={<span className="p-circle"><Feather size={18} /></span>} title="New post" subtitle={`Share something on ${PHONE_APP_LABELS.social}`} onClick={() => push('social', { compose: '1' })} />
          <Row icon={<span className="p-circle"><Send size={18} /></span>} title="Send money" subtitle="Transfer from your bank account" onClick={() => push('bank', { tab: 'send' })} />
        </div>
      </Body>
    </>
  );
}
