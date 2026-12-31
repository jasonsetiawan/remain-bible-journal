import { readFileSync } from 'node:fs'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { defineConfig } from 'vitest/config'

// The version in package.json, shown in Settings and on the privacy pages.
process.env.VITE_VERSION = (JSON.parse(readFileSync('package.json', 'utf8')) as { version: string }).version

export default defineConfig({
  // Relative paths let the same build work locally and under a sub-folder online.
  base: './',
  build: { rollupOptions: { input: ['index.html', 'about.html', 'tentang.html'] } },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg'],
      // Signing in goes through /api, which must reach the server and not the offline copy of the app.
      workbox: { navigateFallbackDenylist: [/^\/api\//], globPatterns: ['**/*.{js,css,html,png,svg}', '**/inter-latin-wght-normal*.woff2'] },
      manifest: {
        name: 'Remain',
        short_name: 'Remain',
        description: 'A simple journal for your Bible reading.',
        display: 'standalone',
        background_color: '#050505',
        theme_color: '#050505',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
  test: { include: ['tests/unit/**/*.test.ts'] },
})
