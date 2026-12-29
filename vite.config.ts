import babel from '@rolldown/plugin-babel'
import tailwindcss from '@tailwindcss/vite'
import react, { reactCompilerPreset } from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    babel({
      presets: [reactCompilerPreset()],
      exclude: /[\\/](?:node_modules|src[\\/](?:utils|services|lib|types))[\\/]/,
    }),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: false,
      includeAssets: [
        'favicon.svg',
        'pwa-icon.svg',
        'pwa-192x192.png',
        'pwa-512x512.png',
        'pwa-maskable-512x512.png',
        'firebase-messaging-sw.js',
      ],
      manifest: {
        name: 'Allowance Maxxing',
        short_name: 'Allowance',
        description:
          'Personal allowance, expenses, and subscriptions tracker (PHP · Asia/Manila)',
        theme_color: '#040706',
        background_color: '#040706',
        display: 'standalone',
        orientation: 'portrait-primary',
        start_url: '/',
        scope: '/',
        icons: [
          {
            src: '/pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/pwa-maskable-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
          {
            src: '/pwa-icon.svg',
            sizes: 'any',
            type: 'image/svg+xml',
            purpose: 'any',
          },
        ],
        shortcuts: [
          {
            name: 'Quick Deduct',
            short_name: 'Deduct',
            description: 'Log an expense right away',
            url: '/?action=expense',
            icons: [
              {
                src: '/pwa-192x192.png',
                sizes: '192x192',
                type: 'image/png',
              },
            ],
          },
          {
            name: 'Quick Add',
            short_name: 'Add',
            description: 'Log income or allowance',
            url: '/?action=income',
            icons: [
              {
                src: '/pwa-192x192.png',
                sizes: '192x192',
                type: 'image/png',
              },
            ],
          },
          {
            name: 'Scan Cash',
            short_name: 'Scan Cash',
            description: 'Scan Philippine Peso bills and coins with AI camera',
            url: '/?action=scan',
            icons: [
              {
                src: '/pwa-192x192.png',
                sizes: '192x192',
                type: 'image/png',
              },
            ],
          },
        ],
      },
      workbox: {
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        skipWaiting: true,
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        // Use NetworkFirst runtime caching for HTML navigation instead of
        // CacheFirst navigateFallback so a single browser refresh ALWAYS
        // loads the latest deploy immediately when online, while still
        // falling back seamlessly to cached HTML when offline.
        navigateFallback: null,
        globPatterns: ['**/*.{js,css,ico,png,svg,woff2}'],
        // Defer heavy Recharts, ONNX Cash Scanner & Offline AI Worker/WASM assets out of cold-start SW precache
        globIgnores: [
          '**/vendor-charts-*.js',
          '**/vendor-onnx-*.js',
          '**/offlineSpeechWorker-*.js',
          '**/localLlmWorker-*.js',
          '**/ort-wasm-*.wasm',
          'models/**',
          'ort/**',
        ],
        runtimeCaching: [
          {
            urlPattern: ({ request, url }) =>
              request.mode === 'navigate' && !url.pathname.startsWith('/__/'),
            handler: 'NetworkFirst',
            options: {
              cacheName: 'am-html-shell',
              networkTimeoutSeconds: 3,
              expiration: {
                maxEntries: 5,
                maxAgeSeconds: 60 * 60 * 24 * 30,
              },
              cacheableResponse: {
                statuses: [200],
              },
            },
          },
          {
            urlPattern: /\/assets\/.*\.(?:js|css)$/,
            handler: 'CacheFirst',
            options: {
              cacheName: 'am-hashed-assets',
              expiration: {
                maxEntries: 80,
                maxAgeSeconds: 60 * 60 * 24 * 365,
              },
              cacheableResponse: {
                statuses: [200],
              },
            },
          },
          {
            urlPattern: /\/assets\/vendor-charts-.*\.js$/,
            handler: 'CacheFirst',
            options: {
              cacheName: 'am-charts-chunk',
              expiration: {
                maxEntries: 4,
                maxAgeSeconds: 60 * 60 * 24 * 365,
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
          {
            urlPattern:
              /\/(?:models\/.*\.onnx|ort\/.*\.(?:wasm|mjs)|assets\/(?:(?:vendor-onnx|offlineSpeechWorker|localLlmWorker)-.*\.js|ort-wasm-.*\.wasm))$/,
            handler: 'CacheFirst',
            options: {
              cacheName: 'am-peso-ai-model',
              expiration: {
                maxEntries: 20,
                maxAgeSeconds: 60 * 60 * 24 * 365,
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
          {
            urlPattern: /^https:\/\/cdn\.jsdelivr\.net\/npm\/onnxruntime-web/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'am-whisper-ort-wasm',
              expiration: {
                maxEntries: 8,
                maxAgeSeconds: 60 * 60 * 24 * 365,
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
          {
            urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'google-fonts-stylesheets',
            },
          },
          {
            urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'google-fonts-webfonts',
              expiration: {
                maxEntries: 10,
                maxAgeSeconds: 60 * 60 * 24 * 365,
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
        ],
      },
    }),
  ],
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: 'vendor-firebase-firestore',
              test: /node_modules[\\/](?:firebase[\\/]firestore|@firebase[\\/]firestore)/,
              priority: 22,
            },
            {
              name: 'vendor-firebase-auth',
              // Keep @firebase/messaging & @firebase/installations in their own lazy chunk
              test: /node_modules[\\/](?:firebase|@firebase)[\\/](?!firestore|messaging|installations)/,
              priority: 20,
            },
            {
              name: 'vendor-onnx',
              test: /node_modules[\\/]onnxruntime-web/,
              priority: 18,
            },
            {
              name: 'vendor-charts',
              test: /node_modules[\\/](recharts|d3-|victory-vendor)/,
              priority: 15,
            },
            {
              name: 'vendor-react',
              test: /node_modules[\\/](react|react-dom|scheduler)/,
              priority: 10,
            },
          ],
        },
      },
    },
  },
})
