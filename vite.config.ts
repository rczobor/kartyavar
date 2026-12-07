import babel from '@rolldown/plugin-babel'
import tailwindcss from '@tailwindcss/vite'
import react, { reactCompilerPreset } from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

/**
 * Has the page ask for the map engine right away. Otherwise the browser only learns it
 * needs it, the largest file by far, once the app has loaded and started.
 */
const preloadMapEngine = (): Plugin => ({
  name: 'preload-map-engine',
  transformIndexHtml: {
    order: 'post',
    handler(_html, { bundle }) {
      // Absent in a build without a map token, which leaves the map out.
      const engine = Object.values(bundle ?? {}).find((file) => file.type === 'chunk' && file.name === 'mapbox-gl')
      if (!engine) return []
      const attrs = { rel: 'modulepreload', crossorigin: true, href: `/${engine.fileName}` }
      return [{ tag: 'link', attrs, injectTo: 'head' }]
    },
  },
})

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    // React Compiler memoizes components and hooks, so the code needs no useMemo, useCallback
    // or memo. 'all_errors' fails the build on code it can't compile, instead of quietly
    // leaving it unoptimized. Restructure the code, or opt one function out with 'use no memo'.
    babel({ presets: [reactCompilerPreset({ panicThreshold: 'all_errors' })] }),
    tailwindcss(),
    preloadMapEngine(),
  ],
  resolve: { tsconfigPaths: true },
  build: {
    // mapbox-gl is about 1.9 MB and already its own lazy chunk.
    chunkSizeWarningLimit: 2000,
  },
})
