import '@fontsource-variable/inter';
import '@fontsource-variable/cinzel';
import '@fontsource-variable/jetbrains-mono';
import '@fontsource/barlow-condensed/600.css';
import '@fontsource/barlow-condensed/800.css';
import '@fontsource/pixelify-sans';
import '@thamburaan/shared/theme.css';
import './portal.css';
import type { Metadata, Viewport } from 'next';

export const metadata: Metadata = {
  title: 'Thamburaan SMP',
  description: 'Sign in, pick your character and play Thamburaan SMP.',
  icons: { icon: '/icon.svg' },
};
export const viewport: Viewport = { themeColor: '#07060c', width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
