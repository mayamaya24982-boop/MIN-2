import '@fontsource-variable/inter';
import '@fontsource-variable/cinzel';
import '@fontsource-variable/jetbrains-mono';
import '@fontsource/barlow-condensed/600.css';
import '@fontsource/barlow-condensed/800.css';
import '@fontsource/pixelify-sans';
import '@thamburaan/shared/theme.css';
import './admin.css';
import type { Metadata, Viewport } from 'next';
import { Shell } from '../components/Shell';

export const metadata: Metadata = {
  title: 'Thamburaan Admin',
  description: 'Run the Thamburaan SMP server: players, economy and the UI Studio.',
  icons: { icon: '/icon.svg' },
};
export const viewport: Viewport = { themeColor: '#07060c', width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body><Shell>{children}</Shell></body>
    </html>
  );
}
