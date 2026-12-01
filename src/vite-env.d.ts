import 'react'

declare global {
  interface ImportMetaEnv {
    /** Public Mapbox token (starts with "pk."). Set it in .env.local. */
    readonly VITE_MAPBOX_TOKEN?: string
  }
}

declare module 'react' {
  // Custom properties the map's stylesheet overrides read (see index.css).
  interface CSSProperties {
    '--map-top-inset'?: string
    '--map-bottom-inset'?: string
  }
}
