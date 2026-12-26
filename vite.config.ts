import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { serviceWorker } from './pwa/plugin'

export default defineConfig({
  // The deploy workflow sets VITE_BASE from the real repository name, because
  // URL paths can be case sensitive and the repository is spelled in capitals.
  base: process.env.VITE_BASE ?? '/suno-remaster-studio/',
  plugins: [react(), tailwindcss(), serviceWorker()],
})
