import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
import { defineConfig, loadEnv } from 'vite'

// Only VITE_ values in the repo's .env reach the page. VITE_API_URL turns on accounts (T-122): login replaces the unlock code.
const envDir = fileURLToPath(new URL('.', import.meta.url))

export default defineConfig(({ mode }) => {
  const api = loadEnv(mode, envDir, 'VITE_').VITE_API_URL
  const origin = api ? new URL(api).origin : null
  return {
    root: 'src/web',
    base: '/PCPartScraper/',
    envDir,
    plugins: [react(), {
      name: 'api-csp',
      // The page may call the accounts API and nothing else outside the site.
      transformIndexHtml: (html: string) => (origin ? html.replace("default-src 'self';", `default-src 'self'; connect-src 'self' ${origin};`) : html),
    }],
    build: { outDir: '../../dist', emptyOutDir: true, assetsInlineLimit: 0, modulePreload: { polyfill: false } },
    preview: { port: 4179, strictPort: true },
  }
})
