import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { tsconfigPaths: true },
  build: {
    // mapbox-gl is about 1.9 MB and already its own lazy chunk.
    chunkSizeWarningLimit: 2000,
  },
})
