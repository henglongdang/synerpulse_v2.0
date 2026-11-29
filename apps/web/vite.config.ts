import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

const API = process.env.API_URL ?? 'http://localhost:4000';

export default defineConfig({
  plugins: [
    react(),
    // In production the API fills in the public origin (apps/api/src/app.ts); the dev server uses its own.
    {
      name: 'synerpulse-origin-placeholder',
      apply: 'serve',
      transformIndexHtml: (html) => html.replaceAll('__SYNERPULSE_ORIGIN__', 'http://localhost:5173'),
    },
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'auto',
      includeAssets: ['icons/favicon-32.png', 'icons/apple-touch-icon.png', 'brand/synerpulse-logo.svg', 'brand/synerpulse-mark.svg'],
      manifest: {
        name: 'SynerPulse',
        short_name: 'SynerPulse',
        description: 'Shared household budgets, a collaborative ledger and cash-flow forecasts in one place.',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'portrait-primary',
        background_color: '#F4FAF5',
        theme_color: '#EFFBF1',
        categories: ['finance', 'productivity'],
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Only the static app shell is cached. API responses (financial data) are never cached
        // by the service worker; they are always fetched from the network.
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        globIgnores: ['og-image.png'], // only link-preview crawlers need it
        navigateFallback: '/index.html',
        // Files (robots.txt, favicon.ico, …) are never answered with the app shell.
        navigateFallbackDenylist: [/^\/api\//, /\.[a-z0-9]+$/i],
        runtimeCaching: [],
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  server: { port: 5173, proxy: { '/api': { target: API, changeOrigin: false } } },
  preview: { port: 4173, proxy: { '/api': { target: API, changeOrigin: false } } },
  build: {
    sourcemap: false,
    target: 'es2022',
    rollupOptions: {
      output: {
        // Long-lived vendor chunks: unchanged libraries stay cached across app releases.
        manualChunks: (id) => {
          if (!id.includes('node_modules')) return undefined;
          if (/[\\/]node_modules[\\/](react|react-dom|scheduler|react-router)[\\/]/.test(id)) return 'vendor-react';
          if (id.includes('@tanstack')) return 'vendor-query';
          if (/[\\/]node_modules[\\/](d3-|internmap)/.test(id)) return 'vendor-d3';
          return undefined;
        },
      },
    },
  },
});
