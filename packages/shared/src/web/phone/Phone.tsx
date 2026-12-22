import { Home as HomeIcon, LayoutGrid, MessageCircle, Plus, Users } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { PhoneContext, type PhoneApi, type PhoneBackend, type Screen } from './context.tsx';
import { Bank } from './Bank.tsx';
import { Contacts } from './Contacts.tsx';
import { Guilds } from './Guilds.tsx';
import { Home, Drawer, Compose } from './Home.tsx';
import { Homes, Shop } from './Market.tsx';
import { Chat, Messages, NewChat } from './Messages.tsx';
import { Jobs, Missions } from './Work.tsx';
import { Info, Notifications, Settings } from './System.tsx';
import { Social } from './Social.tsx';

const SCREENS: Record<string, (props: { params: Record<string, string> }) => ReactNode> = {
  home: Home, drawer: Drawer, compose: Compose, messages: Messages, chat: Chat, newchat: NewChat, contacts: Contacts, social: Social,
  bank: Bank, jobs: Jobs, missions: Missions, properties: Homes, shop: Shop, orgs: Guilds, info: Info, settings: Settings, notifications: Notifications,
};

export function PhoneFrame({ children, frameColor = '#2a2733', className = '' }: { children: ReactNode; frameColor?: string; className?: string }) {
  return (
    <div className={`phone ${className}`} style={{ '--frame': frameColor } as CSSProperties}>
      <i className="phone-btn mute" /><i className="phone-btn up" /><i className="phone-btn down" /><i className="phone-btn power" />
      <div className="phone-screen">
        <div className="phone-island" aria-hidden="true"><i /></div>
        {children}
        <div className="phone-glass" aria-hidden="true" />
      </div>
    </div>
  );
}

export function StatusBar() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 15_000); return () => clearInterval(t); }, []);
  return (
    <div className="p-status">
      <span suppressHydrationWarning>{now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', hour12: false })}</span>
      <span className="p-status-icons" aria-hidden="true">
        <svg width="17" height="11" viewBox="0 0 17 11"><rect x="0" y="7" width="3" height="4" rx="1" /><rect x="4.5" y="5" width="3" height="6" rx="1" /><rect x="9" y="2.5" width="3" height="8.5" rx="1" /><rect x="13.5" y="0" width="3" height="11" rx="1" /></svg>
        <svg width="15" height="11" viewBox="0 0 15 11"><path d="M7.5 2.2c2 0 3.9.8 5.3 2.1l1.2-1.2A9.2 9.2 0 0 0 7.5.5 9.2 9.2 0 0 0 1 3.1l1.2 1.2A7.5 7.5 0 0 1 7.5 2.2Zm0 3.3c1.2 0 2.2.4 3 1.2l1.2-1.2a6 6 0 0 0-8.4 0l1.2 1.2c.8-.8 1.8-1.2 3-1.2Zm0 3.2-1.6 1.6 1.6 1.6 1.6-1.6-1.6-1.6Z" /></svg>
        <svg width="25" height="11" viewBox="0 0 25 11"><rect x="0.5" y="0.5" width="21" height="10" rx="3" fill="none" stroke="currentColor" opacity=".5" /><rect x="2" y="2" width="16" height="7" rx="1.6" /><rect x="23" y="3.5" width="2" height="4" rx="1" opacity=".5" /></svg>
      </span>
    </div>
  );
}

/** The interactive phone: navigation stack, live updates, toasts and the bottom dock. */
export function Phone({ backend, onClose, frameColor, theme = 'dark' }: { backend: PhoneBackend; onClose?: () => void; frameColor?: string; theme?: 'dark' | 'light' }) {
  const [stack, setStack] = useState<Screen[]>([{ name: 'home' }]);
  const [version, setVersion] = useState(0);
  const [toasts, setToasts] = useState<{ id: number; message: string; kind: 'ok' | 'error' | 'push'; title?: string }[]>([]);
  const [look, setLook] = useState<{ accent?: string; wallpaper?: string; theme?: string; frameColor?: string; sound?: boolean }>({ theme });
  const nextToast = useRef(0);
  const screen = stack[stack.length - 1];

  const pushToast = useCallback((message: string, kind: 'ok' | 'error' | 'push' = 'ok', title?: string) => {
    const id = ++nextToast.current;
    setToasts((list) => [...list.slice(-2), { id, message, kind, title }]);
    setTimeout(() => setToasts((list) => list.filter((t) => t.id !== id)), 3800);
  }, []);

  useEffect(() => {
    backend.view('home').then((h: any) => setLook({ accent: h.brand.accent, wallpaper: h.wallpaper, theme: h.theme, frameColor: h.brand.frameColor, sound: h.sound }), () => {});
  }, [backend, version]);

  useEffect(() => backend.subscribe?.((event, data) => {
    if (event === 'notification') pushToast(data.body, 'push', data.title);
    if (event === 'message.new') pushToast(data.body, 'push', data.from);
    setVersion((v) => v + 1);
  }), [backend, pushToast]);

  const api = useMemo<PhoneApi>(() => ({
    backend,
    version,
    push: (name, params) => setStack((s) => [...s, { name, params }]),
    pop: () => setStack((s) => (s.length > 1 ? s.slice(0, -1) : s)),
    home: () => setStack([{ name: 'home' }]),
    replace: (name, params) => setStack((s) => [...s.slice(0, -1), { name, params }]),
    toast: (message, kind) => pushToast(message, kind),
    run: async (action, body, success) => {
      try {
        const result = await backend.action(action, body);
        if (success) pushToast(success);
        setVersion((v) => v + 1);
        return result;
      } catch (e) {
        pushToast((e as Error).message, 'error');
        return undefined;
      }
    },
  }), [backend, version, pushToast]);

  const View = SCREENS[screen.name] ?? Home;
  const dock: [string, ReactNode, string][] = [
    ['home', <HomeIcon key="h" size={21} />, 'Home'],
    ['messages', <MessageCircle key="m" size={21} />, 'Chat'],
    ['compose', <Plus key="p" size={24} />, 'New'],
    ['contacts', <Users key="c" size={21} />, 'People'],
    ['drawer', <LayoutGrid key="d" size={21} />, 'More'],
  ];

  return (
    <PhoneContext.Provider value={api}>
      <PhoneFrame frameColor={frameColor ?? look.frameColor} className={`theme-${look.theme ?? theme}`}>
        <div className={`p-wallpaper wall-${look.wallpaper ?? 'aurora'}`} style={{ '--accent': look.accent } as CSSProperties}>
          <StatusBar />
          <div className="p-screen" key={`${screen.name}:${JSON.stringify(screen.params ?? {})}`}>
            <View params={screen.params ?? {}} />
          </div>
          {screen.name !== 'chat' && (
            <nav className="p-dock" aria-label="Phone navigation">
              {dock.map(([name, icon, label]) => (
                <button
                  key={name}
                  type="button"
                  className={`${screen.name === name ? 'active' : ''}${name === 'compose' ? ' plus' : ''}`}
                  onClick={() => (name === 'home' ? api.home() : setStack([{ name: 'home' }, { name }]))}
                >
                  {icon}<span>{label}</span>
                </button>
              ))}
            </nav>
          )}
          <button type="button" className="p-homebar" onClick={() => (stack.length > 1 ? api.home() : onClose?.())} aria-label={stack.length > 1 ? 'Go home' : 'Close phone'} />
        </div>
        <div className="p-toasts" aria-live="polite">
          {toasts.map((t) => (
            <div key={t.id} className={`p-toast ${t.kind}`}>{t.title && <strong>{t.title}</strong>}<span>{t.message}</span></div>
          ))}
        </div>
      </PhoneFrame>
    </PhoneContext.Provider>
  );
}
