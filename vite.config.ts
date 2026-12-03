import babel from '@rolldown/plugin-babel'
import tailwindcss from '@tailwindcss/vite'
import react, { reactCompilerPreset } from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    // React Compiler memoizes components and hooks, so the code needs no useMemo, useCallback
    // or memo. 'all_errors' fails the build on code it can't compile, instead of quietly
    // leaving it unoptimized. Restructure the code, or opt one function out with 'use no memo'.
    babel({ presets: [reactCompilerPreset({ panicThreshold: 'all_errors' })] }),
    tailwindcss(),
  ],
  resolve: { tsconfigPaths: true },
  build: {
    // mapbox-gl is about 1.9 MB and already its own lazy chunk.
    chunkSizeWarningLimit: 2000,
  },
})
