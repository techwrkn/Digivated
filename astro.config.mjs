import sentry from '@sentry/astro';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'astro/config';

export default defineConfig({
  output: 'static',
  integrations: [sentry({
    clientInitPath: './src/scripts/monitoring.js',
    enabled: { server: false },
    sourcemaps: { disable: true },
  })],
  // Vercel serves these redirects through the public router.
  redirects: process.env.VERCEL === '1' ? {} : {
    '/creators': '/community',
    '/inbox': '/dashboard',
  },
  vite: {
    plugins: [tailwindcss()],
    server: { allowedHosts: ['terminal.local'] },
    // Keep bundled scripts external so the existing self-only CSP can run them.
    build: { assetsInlineLimit: 0 },
    define: {
      'import.meta.env.PUBLIC_SENTRY_ENVIRONMENT': JSON.stringify(process.env.VERCEL_ENV || 'development'),
      'import.meta.env.PUBLIC_SENTRY_RELEASE': JSON.stringify(process.env.VERCEL_GIT_COMMIT_SHA || ''),
    },
  },
});

