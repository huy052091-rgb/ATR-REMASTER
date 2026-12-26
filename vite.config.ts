import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { serviceWorker } from './pwa/plugin'

export default defineConfig({
  // Relative, so the site works under any path: the GitHub Pages address
  // changes whenever the repository is renamed.
  base: './',
  plugins: [react(), tailwindcss(), serviceWorker()],
})
