import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url))

// One script and one stylesheet that src/main.ts inlines into the page together with the editions.
// Build this bundle once before running the app.
export default defineConfig({
  plugins: [react()],
  define: { 'process.env.NODE_ENV': JSON.stringify('production') },
  build: {
    outDir: here('dist'),
    emptyOutDir: false,
    target: 'es2022',
    lib: {
      entry: here('src/main.tsx'),
      formats: ['iife'],
      name: 'TrendAtlas',
      fileName: () => 'app.js',
      cssFileName: 'app',
    },
  },
})
