/// <reference types="vitest/config" />
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { defineConfig, type Plugin } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'
import pkg from './package.json' with { type: 'json' }
import ortPkg from './node_modules/onnxruntime-web/package.json' with { type: 'json' }

// Content Security Policy for production builds (NIST 800-53 SC-18, SI-10).
// GitHub Pages cannot set HTTP headers, so the policy is injected as a <meta> tag.
// Only this site's own files may run; the only outside connections are the Supabase project and the
// speech model download from Hugging Face (on-device listening, src/lib/localListening.ts).
// 'wasm-unsafe-eval' lets that listening's WebAssembly run; it does not allow JavaScript eval.
const csp = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self'",
  "font-src 'self'",
  "img-src 'self' data:",
  "connect-src 'self' https://*.supabase.co wss://*.supabase.co https://huggingface.co https://*.huggingface.co https://*.hf.co",
  "worker-src 'self'",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ')

// On-device listening (src/lib/localListening.ts): the WebAssembly runtime that runs Whisper is
// served from this site, under ort/<version>/, so nothing runs from other servers. Not precached (about 14 MB):
// the service worker saves it on first use.
const ORT_DIR = 'node_modules/onnxruntime-web/dist'
// The plain CPU build: it's what Safari before 26 needs anyway, and Whisper runs on the CPU everywhere.
const ORT_FILES = ['ort-wasm-simd-threaded.mjs', 'ort-wasm-simd-threaded.wasm']
function ortPlugin(): Plugin {
  return {
    name: 'ort-runtime',
    generateBundle() {
      for (const f of ORT_FILES) this.emitFile({ type: 'asset', fileName: `ort/${ortPkg.version}/${f}`, source: readFileSync(join(ORT_DIR, f)) })
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const f = ORT_FILES.find((x) => req.url?.split('?')[0].endsWith(`/ort/${ortPkg.version}/${x}`))
        if (!f) return next()
        res.setHeader('Content-Type', f.endsWith('.wasm') ? 'application/wasm' : 'text/javascript')
        res.end(readFileSync(join(ORT_DIR, f)))
      })
    },
  }
}

function cspPlugin(): Plugin {
  return {
    name: 'inject-csp',
    apply: 'build',
    transformIndexHtml(html) {
      return html.replace('<head>', `<head>\n    <meta http-equiv="Content-Security-Policy" content="${csp}" />`)
    },
  }
}

export default defineConfig({
  // App version: the release number from package.json (bump it for each release, as the App Store
  // will need), plus the build number and commit from GitHub. Shown in Account and Help, and sent
  // with problem reports, so it's easy to confirm which version a device is running.
  define: {
    __ORT_VERSION__: JSON.stringify(ortPkg.version),
    __APP_VERSION__: JSON.stringify(
      `${pkg.version} (build ${process.env.GITHUB_RUN_NUMBER ?? 'local'} · ${(process.env.GITHUB_SHA ?? 'dev').slice(0, 7)} · ${new Date().toISOString().slice(0, 10)})`,
    ),
  },
  // For a GitHub Pages project site this is "/<repo-name>/" (set by the deploy workflow).
  base: process.env.VITE_BASE ?? '/',
  plugins: [
    react(),
    tailwindcss(),
    cspPlugin(),
    ortPlugin(),
    VitePWA({
      registerType: 'autoUpdate',
      // Our own service worker (src/sw.ts): offline files plus the headers on-device listening needs.
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Language Stars',
        short_name: 'Language Stars',
        description: 'Read-aloud practice for kids and adults: Reading, Spanish and Spelling Bee, with stars and stickers.',
        theme_color: '#4f46e5',
        background_color: '#e0e7ff',
        display: 'standalone',
        start_url: '.',
        scope: '.',
        icons: [
          { src: 'pwa-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'pwa-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      injectManifest: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        // The listening runtime is saved on first use instead (src/sw.ts).
        globIgnores: ['ort/**'],
      },
    }),
  ],
  // Unit tests live next to the code (src/**/*.test.ts); browser tests (tests/e2e) run with Playwright.
  test: { include: ['src/**/*.test.ts'] },
})
