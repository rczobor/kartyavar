import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { FAMILIES } from './places.ts'
import { THEME_NAMES, THEMES } from './theme.ts'

/** The `--name: light-dark(#light, #dark)` tokens in index.css, by name. */
function cssTokens() {
  const css = readFileSync(new URL('index.css', import.meta.url), 'utf8')
  const tokens = new Map<string, { light: string; dark: string }>()
  for (const [, name, light, dark] of css.matchAll(/--([\w-]+):\s*light-dark\(\s*(#\w+)\s*,\s*(#\w+)\s*\)/g)) {
    tokens.set(name, { light: light.toLowerCase(), dark: dark.toLowerCase() })
  }
  return tokens
}

test("the map's colours match the tokens in index.css", () => {
  const tokens = cssTokens()
  const token = (name: string) => {
    const value = tokens.get(name)
    if (!value) throw new Error(`index.css has no light-dark() token --${name}`)
    return value
  }
  for (const theme of THEME_NAMES) {
    const { ink, ring, families } = THEMES[theme]
    expect(ink, `${theme} ink`).toBe(token('ink')[theme])
    expect(ring, `${theme} ring`).toBe(token('surface')[theme])
    for (const family of FAMILIES) expect(families[family], `${theme} ${family}`).toBe(token(family)[theme])
  }
})
