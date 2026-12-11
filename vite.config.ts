import fs from 'node:fs'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'
import { VitePWA } from 'vite-plugin-pwa'

function readAppVersion(): string {
  for (const file of ['updates/version.json', 'package.json']) {
    try {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as { version?: string }
      if (parsed.version) return parsed.version
    } catch {
      // try next
    }
  }
  return '1.4.4'
}

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(readAppVersion()),
  },
  test: {
    env: {
      TZ: 'America/Chicago',
    },
  },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'favicon-32.png', 'apple-touch-icon.png'],
      manifest: {
        name: 'Hearth',
        short_name: 'Hearth',
        description: "Hearth keeps a family's chores, dinners, week, and inbox in one little house.",
        theme_color: '#fff4e4',
        background_color: '#fff6ec',
        display: 'standalone',
        start_url: '/',
        scope: '/',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        shortcuts: [
          { name: 'Today', short_name: 'Today', description: 'Chores, dinner, and plans for today', url: '/#today', icons: [{ src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' }] },
          { name: 'Add reminder', short_name: 'Reminder', description: 'Write a reminder', url: '/?compose=reminder#today', icons: [{ src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' }] },
          { name: 'Inbox', short_name: 'Inbox', description: 'Notes and House Pip', url: '/#inbox', icons: [{ src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' }] },
        ],
      },
      workbox: {
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        globPatterns: ['**/*.{js,css,html,svg,png,webp,ico,woff,woff2}'],
        globIgnores: ['banner/**'],
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.pathname.startsWith('/banner/'),
            handler: 'CacheFirst',
            options: {
              cacheName: 'hearth-banners',
              expiration: { maxEntries: 6, maxAgeSeconds: 60 * 60 * 24 * 30 },
            },
          },
        ],
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/privacy/, /^\/support/],
        importScripts: ['push-sw.js'],
      },
    }),
  ],
  server: { host: '0.0.0.0', port: 3000, allowedHosts: true },
  preview: { host: '0.0.0.0', port: 3000, allowedHosts: true },
})
