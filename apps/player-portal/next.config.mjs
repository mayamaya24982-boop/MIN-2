const api = process.env.API_INTERNAL_URL || 'http://127.0.0.1:8080';

/** @type {import('next').NextConfig} */
export default {
  transpilePackages: ['@thamburaan/shared'],
  // The browser only ever talks to this origin; Next forwards /api to the backend.
  async rewrites() {
    return [{ source: '/api/:path*', destination: `${api}/api/:path*` }];
  },
  // Hosts (besides localhost) allowed to load dev assets, e.g. DEV_ORIGINS=192.168.1.20,*.example.dev
  allowedDevOrigins: (process.env.DEV_ORIGINS || '').split(',').filter(Boolean),
  devIndicators: false,
  poweredByHeader: false,
};
