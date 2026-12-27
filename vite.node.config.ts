import { cpSync } from 'node:fs'
import { defineConfig } from 'vite'

/** The server for ordinary Node.js hosting. Everything is in one file, and dist-node/ is complete, so the host needs no packages at run time. */
export default defineConfig({
  publicDir: false,
  plugins: [{ name: 'files', closeBundle() { for (const f of ['public', 'migrations']) cpSync(f, `dist-node/${f}`, { recursive: true }) } }],
  ssr: { noExternal: true },
  build: { ssr: 'src/server/main.ts', outDir: 'dist-node', target: 'node22', minify: false, rollupOptions: { output: { entryFileNames: 'server.js' } } },
})
