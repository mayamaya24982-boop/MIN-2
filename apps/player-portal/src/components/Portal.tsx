'use client';
import { useCallback, useEffect, useState } from 'react';
import { api, ApiError, CrownLogo } from '@thamburaan/shared/web';
import { AuthScreen } from './AuthScreen';
import { Dashboard } from './Dashboard';
import type { Me } from './types';

export function Splash({ label }: { label: string }) {
  return (
    <div className="splash" role="status">
      <CrownLogo size={72} />
      <div className="splash-bar"><i /></div>
      <span className="muted small">{label}</span>
    </div>
  );
}

export function Portal() {
  const [me, setMe] = useState<Me | null | undefined>(undefined);
  const [offline, setOffline] = useState(false);
  const refresh = useCallback(async () => {
    try {
      setMe(await api<Me>('/api/me'));
      setOffline(false);
    } catch (e) {
      if ((e as ApiError).status === 401) setMe(null);
      else setOffline(true);
    }
  }, []);
  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => {
    if (!offline) return;
    const t = setTimeout(() => void refresh(), 3000);
    return () => clearTimeout(t);
  }, [offline, refresh, me]);

  if (me === undefined) return <Splash label={offline ? 'Waiting for the server…' : 'Loading your account…'} />;
  if (me === null) return <AuthScreen onSignedIn={refresh} />;
  return <Dashboard me={me} refresh={refresh} onSignedOut={() => setMe(null)} />;
}
