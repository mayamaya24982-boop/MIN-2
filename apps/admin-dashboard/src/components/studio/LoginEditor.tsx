'use client';
import { User, Lock } from 'lucide-react';
import { Field, LoginScreen, Wordmark, type LoginDoc } from '@thamburaan/shared/web';
import { ColorField, ScaledFrame } from './fields';
import type { Editor } from './useUiDoc';

export function LoginEditor({ doc, setDoc }: Editor<'login'>) {
  const set = <K extends keyof LoginDoc>(key: K, value: LoginDoc[K]) => setDoc((d) => ({ ...d, [key]: value }), key);
  const text = (key: 'title' | 'subtitle' | 'discordUrl' | 'websiteUrl', label: string, max: number, placeholder = '') => (
    <label className="label">{label}<input value={doc[key]} maxLength={max} placeholder={placeholder} onChange={(e) => set(key, e.target.value)} /></label>
  );
  return (
    <div className="split-editor">
      <div className="card stack">
        {text('title', 'Title', 24)}
        {text('subtitle', 'Subtitle', 60)}
        <label className="label">Description<textarea value={doc.description} maxLength={220} onChange={(e) => set('description', e.target.value)} /></label>
        <div className="grid2">
          <ColorField label="Accent" value={doc.accent} onChange={(v) => set('accent', v)} />
          <ColorField label="Accent glow" value={doc.accent2} onChange={(v) => set('accent2', v)} />
        </div>
        <label className="label">Background<select value={doc.background} onChange={(e) => set('background', e.target.value as LoginDoc['background'])}><option value="chevrons">Corner chevrons</option><option value="grid">Grid</option><option value="plain">Plain</option></select></label>
        {text('discordUrl', 'Discord invite URL', 200, 'https://discord.gg/…')}
        {text('websiteUrl', 'Website URL', 200, 'https://…')}
        <label className="row small"><input type="checkbox" checked={doc.showServerStatus} onChange={(e) => set('showServerStatus', e.target.checked)} /> Show server status</label>
      </div>
      <div className="card">
        <ScaledFrame width={1280} height={720}>
          <div className="preview-screen" inert>
            <LoginScreen doc={doc} status={{ online: true, players: 12 }} brand={<Wordmark size={30} />} action={<button type="button" className="btn big primary login-cta">LOGIN</button>}>
              <div className="login-form">
                <Field icon={<User size={19} />} placeholder="Username" aria-label="Username" readOnly />
                <Field icon={<Lock size={19} />} placeholder="Password" aria-label="Password" type="password" readOnly />
                <div className="login-links"><span className="link-btn">I don't have an account yet</span><span className="link-btn">Forgot password?</span></div>
              </div>
            </LoginScreen>
          </div>
        </ScaledFrame>
        <p className="muted small">Preview of the portal sign-in screen at 1280×720.</p>
      </div>
    </div>
  );
}
