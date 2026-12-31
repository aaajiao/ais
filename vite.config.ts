import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA, type ManifestOptions } from 'vite-plugin-pwa'
import path from 'path'

const manifest: Partial<ManifestOptions> = {
  name: 'aaajiao Inventory',
  short_name: 'aaajiao',
  description: 'Artwork inventory management system for artist aaajiao',
  theme_color: '#caced6',
  background_color: '#caced6',
  display: 'standalone',
  scope: '/',
  start_url: '/',
  icons: [
    {
      src: 'icons/pwa-192x192.png',
      sizes: '192x192',
      type: 'image/png'
    },
    {
      src: 'icons/pwa-512x512.png',
      sizes: '512x512',
      type: 'image/png'
    },
    {
      src: 'icons/pwa-512x512.png',
      sizes: '512x512',
      type: 'image/png',
      purpose: 'any'
    },
    {
      src: 'icons/maskable-icon-512x512.png',
      sizes: '512x512',
      type: 'image/png',
      purpose: 'maskable'
    }
  ]
}

/** iPhone Duo 用的 manifest：同一份，只是全屏打开。谁会用到它见 public/duo-fullscreen.js */
const duoManifest: Plugin = {
  name: 'duo-manifest',
  apply: 'build',
  generateBundle() {
    this.emitFile({
      type: 'asset',
      fileName: 'manifest-duo.webmanifest',
      source: JSON.stringify({ ...manifest, display: 'fullscreen', lang: 'en' }),
    })
  },
}

// https://vite.dev/config/
export default defineConfig({
  // 临时预览：假数据，不连真实数据库
  define: {
    'import.meta.env.VITE_SUPABASE_URL': JSON.stringify('https://demo.supabase.co'),
    'import.meta.env.VITE_SUPABASE_ANON_KEY': JSON.stringify('demo'),
    'import.meta.env.VITE_ALLOWED_EMAILS': JSON.stringify('demo@example.com'),
  },
  plugins: [
    react(),
    tailwindcss(),
    duoManifest,
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icons/favicon.png', 'icons/apple-touch-icon-180x180.png'],
      manifest,
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
        // 部署后白屏防护：清掉旧 precache（防止新旧 hash 错位的半更新态残留），
        // 并让新 SW 立即接管已打开的页面。配合 registerType:'autoUpdate'（skipWaiting）
        // 与 index.html 内联的自愈看门狗，三层兜底。
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        runtimeCaching: [
          // Google Fonts
          {
            urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'google-fonts-stylesheets',
              expiration: {
                maxEntries: 10,
                maxAgeSeconds: 60 * 60 * 24 * 365
              },
              cacheableResponse: { statuses: [0, 200] }
            }
          },
          {
            urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'google-fonts-webfonts',
              expiration: {
                maxEntries: 30,
                maxAgeSeconds: 60 * 60 * 24 * 365
              },
              cacheableResponse: { statuses: [0, 200] }
            }
          },
          // Supabase Storage (images)
          {
            urlPattern: /^https:\/\/.*\.supabase\.co\/storage\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'supabase-images',
              expiration: {
                maxEntries: 200,
                maxAgeSeconds: 60 * 60 * 24 * 30
              },
              cacheableResponse: { statuses: [0, 200] }
            }
          }
        ]
      }
    })
  ],
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
    },
  },
})
