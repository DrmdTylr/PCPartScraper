import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  root: 'src/web',
  base: '/PCPartScraper/',
  plugins: [react()],
  build: { outDir: '../../dist', emptyOutDir: true, assetsInlineLimit: 0, modulePreload: { polyfill: false } },
  preview: { port: 4179, strictPort: true },
})
