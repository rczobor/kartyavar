import type { Family } from './places.ts'

// Map layers can't read CSS variables, so these repeat the colours in index.css.
// theme.test.ts fails when the two drift apart.
export const THEMES = {
  light: {
    ink: '#1b231e',
    ring: '#fdfdfc',
    onBadge: '#ffffff',
    families: { food: '#c2552d', shop: '#b07a14', health: '#2c7a57', culture: '#5a55a3', service: '#7a4a35' },
  },
  dark: {
    ink: '#e8eee8',
    ring: '#161d19',
    onBadge: '#141b17',
    families: { food: '#ea7a52', shop: '#e6b03c', health: '#57bd8c', culture: '#a39ff0', service: '#c39378' },
  },
} satisfies Record<string, { ink: string; ring: string; onBadge: string; families: Record<Family, string> }>
export type ThemeName = keyof typeof THEMES
export const THEME_NAMES: ThemeName[] = ['light', 'dark']
