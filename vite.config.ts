import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import pkg from './package.json' with { type: 'json' };

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __APP_BUILD__: JSON.stringify(`${pkg.version}+${Date.now().toString(36)}`)
  },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      registerType: 'autoUpdate',
      injectRegister: 'script',
      includeAssets: ['favicon.svg', 'apple-touch-icon-180x180.png'],
      injectManifest: { globPatterns: ['**/*.{js,css,html}'] },
      manifest: {
        name: 'Taskgram',
        short_name: 'Taskgram',
        description: 'A Things-style task app for Postgram',
        lang: 'nl',
        theme_color: '#1b6ef3',
        background_color: '#ffffff',
        display: 'standalone',
        start_url: '/',
        // Delen vanuit andere apps (Android); zie src/lib/share.ts.
        share_target: { action: '/', method: 'GET', params: { title: 'title', text: 'text', url: 'url' } },
        icons: [
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
        ]
      }
    })
  ],
  server: {
    port: 5187,
    proxy: { '/api': 'http://localhost:3017' }
  },
  test: {
    environment: 'node',
    exclude: ['tests/e2e/**', 'node_modules/**', 'dist/**', 'dist-server/**']
  }
});
