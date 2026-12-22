'use client';
import { useState, type FormEvent } from 'react';
import { KeyRound, LifeBuoy, Lock, User, Eye, EyeOff, Copy } from 'lucide-react';
import { api, ApiError, Field, LoginScreen, useLoad, Wordmark, type LoginDoc, type LoginStatus } from '@thamburaan/shared/web';

type PublicInfo = { name: string; login: LoginDoc; server: NonNullable<LoginStatus>; announcements: { id: string; title: string; body: string }[] };
type Mode = 'login' | 'register' | 'recover' | 'codes';

const DEFAULT_DOC: LoginDoc = {
  title: 'LOGIN', subtitle: 'WELCOME TO THAMBURAAN SMP', description: 'Sign in to manage your characters, phone and bank, then press Play.',
  accent: '#8b5cf6', accent2: '#c084fc', background: 'chevrons', discordUrl: '', websiteUrl: '', showServerStatus: true,
};

export function AuthScreen({ onSignedIn }: { onSignedIn: () => Promise<void> }) {
  const info = useLoad(() => api<PublicInfo>('/api/public'), [], 10_000);
  const [mode, setMode] = useState<Mode>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [code, setCode] = useState('');
  const [remember, setRemember] = useState(true);
  const [reveal, setReveal] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [codes, setCodes] = useState<string[]>([]);

  const switchMode = (next: Mode) => { setMode(next); setError(''); setNotice(''); setPassword(''); setConfirm(''); setCode(''); };

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError('');
    if (mode !== 'login' && password !== confirm) return setError('The passwords do not match.');
    setBusy(true);
    try {
      if (mode === 'login') {
        await api('/api/auth/login', { body: { username, password, remember } });
        await onSignedIn();
      } else if (mode === 'register') {
        const res = await api<{ recoveryCodes: string[] }>('/api/auth/register', { body: { username, password } });
        setCodes(res.recoveryCodes);
        setMode('codes');
      } else if (mode === 'recover') {
        await api('/api/auth/recover', { body: { username, code, newPassword: password } });
        switchMode('login');
        setNotice('Password changed. Sign in with your new password.');
      }
    } catch (err) {
      setError((err as ApiError).message);
    } finally {
      setBusy(false);
    }
  }

  const doc = info.data?.login ?? DEFAULT_DOC;
  const view = {
    login: { title: doc.title, subtitle: doc.subtitle, description: doc.description, action: 'LOGIN' },
    register: { title: 'JOIN', subtitle: 'CREATE YOUR ACCOUNT', description: 'Pick a username and a strong password. Your Minecraft account is linked after sign-up.', action: 'REGISTER' },
    recover: { title: 'RECOVER', subtitle: 'RESET YOUR PASSWORD', description: 'Use one of the recovery codes you saved when you registered. Staff can also issue help through Discord.', action: 'RESET' },
    codes: { title: 'SAVED?', subtitle: 'YOUR RECOVERY CODES', description: 'These are shown only once. Each code resets your password one time if you forget it.', action: 'CONTINUE' },
  }[mode];

  return (
    <LoginScreen
      doc={{ ...doc, title: view.title, subtitle: view.subtitle, description: view.description }}
      status={info.data ? info.data.server : info.error ? { online: false, players: 0 } : null}
      announcements={mode === 'login' ? info.data?.announcements : []}
      brand={<Wordmark size={30} />}
      action={mode === 'codes' ? (
        <button type="button" className="btn big primary login-cta" onClick={() => void onSignedIn()}>I saved my codes</button>
      ) : (
        <button type="submit" form="auth-form" className="btn big primary login-cta" disabled={busy}>{busy ? 'Please wait…' : view.action}</button>
      )}
    >
      {mode === 'codes' ? (
        <div className="login-form">
          <ul className="codes">{codes.map((c) => <li key={c}>{c}</li>)}</ul>
          <button type="button" className="btn ghost" onClick={() => navigator.clipboard?.writeText(codes.join('\n'))}><Copy size={15} /> Copy codes</button>
        </div>
      ) : (
        <form id="auth-form" className="login-form" onSubmit={submit}>
          {notice && <div className="alert ok" role="status">{notice}</div>}
          {error && <div className="alert error" role="alert">{error}</div>}
          <Field icon={<User size={19} />} placeholder="Username" aria-label="Username" autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} required maxLength={16} />
          {mode === 'recover' && <Field icon={<LifeBuoy size={19} />} placeholder="Recovery code (XXXX-XXXX-XXXX)" aria-label="Recovery code" value={code} onChange={(e) => setCode(e.target.value)} required />}
          <Field
            icon={<Lock size={19} />}
            placeholder={mode === 'recover' ? 'New password' : 'Password'}
            aria-label={mode === 'recover' ? 'New password' : 'Password'}
            type={reveal ? 'text' : 'password'}
            autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            trailing={<button type="button" className="icon-toggle" onClick={() => setReveal(!reveal)} aria-label={reveal ? 'Hide password' : 'Show password'} aria-pressed={reveal}>{reveal ? <EyeOff size={18} /> : <Eye size={18} />}</button>}
          />
          {mode !== 'login' && <Field icon={<KeyRound size={19} />} placeholder="Repeat password" aria-label="Repeat password" type={reveal ? 'text' : 'password'} autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required />}
          {mode === 'login' && (
            <label className="row small remember"><input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} /> Remember me on this device</label>
          )}
          <div className="login-links">
            {mode === 'login' ? (
              <>
                <button type="button" className="link-btn" onClick={() => switchMode('register')}>I don't have an account yet</button>
                <button type="button" className="link-btn" onClick={() => switchMode('recover')}>Forgot password?</button>
              </>
            ) : (
              <button type="button" className="link-btn" onClick={() => switchMode('login')}>Back to sign in</button>
            )}
          </div>
        </form>
      )}
    </LoginScreen>
  );
}
