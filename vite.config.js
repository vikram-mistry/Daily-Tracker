import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import tailwindcss from '@tailwindcss/vite'

// https://vitejs.dev/config/
export default defineConfig({
  base: '/Daily-Tracker/',
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.ico', 'apple-touch-icon.png', 'apple-touch-icon-v2.png', 'masked-icon.svg'],
      manifest: {
        name: 'Trackit Pro',
        short_name: 'Trackit',
        description: 'Personal Daily Expense & Utility Tracker',
        theme_color: '#000000',
        background_color: '#000000',
        display: 'standalone',
        orientation: 'portrait',
        start_url: '/Daily-Tracker/',
        scope: '/Daily-Tracker/',
        shortcuts: [
          {
            name: "Log Today's Milk",
            short_name: 'Log Milk',
            description: "Quickly open Trackit Pro to log today's milk delivery",
            url: '/Daily-Tracker/?action=log-milk',
            icons: [{ src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' }]
          },
          {
            name: 'Check Gas Status',
            short_name: 'Gas Status',
            description: 'Open gas cylinder status and history',
            url: '/Daily-Tracker/?action=gas',
            icons: [{ src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' }]
          }
        ],
        icons: [
          {
            src: 'pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png'
          },
          {
            src: 'pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png'
          },
          {
            src: 'pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any maskable'
          }
        ]
      }
    })
  ],
})
