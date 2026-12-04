// Repository rules that would otherwise live only in AGENTS.md as prose.
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { expect, test } from 'vitest'

const root = new URL('../', import.meta.url)
const read = (path: string) => readFileSync(new URL(path, root), 'utf8')
/** Repository-relative paths of the files under `dir` whose names match `pattern`. */
const files = (dir: string, pattern: RegExp) =>
  readdirSync(new URL(dir, root), { recursive: true, encoding: 'utf8' })
    .filter((name) => pattern.test(name))
    .map((name) => `${dir}/${name}`)

test('src/data/places.json is exactly what the last scrape wrote', () => {
  const { placesSha256 } = JSON.parse(read('src/data/meta.json'))
  const actual = createHash('sha256').update(read('src/data/places.json')).digest('hex')
  expect(
    actual,
    'src/data/ was edited by hand, and the weekly refresh would undo it. Put corrections in ' +
      'data/place-fixes.json (or checked ids in data/checked.json), then run `pnpm scrape`, which calls ' +
      'the live district site and OpenStreetMap geocoder.',
  ).toBe(placesSha256)
})

test('a place is either fixed or checked, never both', () => {
  // A fix already counts as checked (placeStatus in fixes.ts), so the hand-kept files stay disjoint.
  const fixed = new Set(Object.keys(JSON.parse(read('data/place-fixes.json'))))
  const checked: string[] = JSON.parse(read('data/checked.json'))
  expect(
    checked.filter((id) => fixed.has(id)),
    'drop these ids from data/checked.json, since data/place-fixes.json has them',
  ).toEqual([])
})

test('components use the light-dark() colour tokens, not dark: variants', () => {
  for (const file of files('src', /\.tsx$/)) {
    expect(read(file), `${file} uses a dark: variant; add a token to src/index.css instead`).not.toMatch(
      /(?<![\w-])dark:[\w[!-]/,
    )
  }
})

test('logic tests run in Node, without a browser-like environment', () => {
  // Logic worth testing moves out of components into plain .ts files, as src/places.ts does.
  expect(files('src', /\.test\.tsx$/), 'test components through e2e/ or move the logic to a .ts file').toEqual([])
  const { dependencies = {}, devDependencies = {} } = JSON.parse(read('package.json'))
  const browserLike = Object.keys({ ...dependencies, ...devDependencies }).filter((name) =>
    /^(jsdom|happy-dom|@testing-library\/.*)$/.test(name),
  )
  expect(browserLike).toEqual([])
})

test('e2e tests read places from the data, since the weekly refresh changes them', () => {
  const places: { name: string }[] = JSON.parse(read('src/data/places.json'))
  for (const file of files('e2e', /\.ts$/)) {
    const source = read(file)
    const named = places.filter(({ name }) => name.length >= 4 && source.includes(name)).map(({ name }) => name)
    expect(named, `${file} names a place`).toEqual([])
    expect(source, `${file} writes the number of places`).not.toMatch(new RegExp(`\\b${places.length}\\b`))
  }
})

test('interface text addresses people informally', () => {
  const formal = /(?<!\p{L})(Ön|Önt|Önnek|Öné|Önök|Önöket|Önöknek|Kérjük|kérjük|Kérem|kérem)(?!\p{L})/u
  for (const file of [...files('src', /\.tsx$/), 'index.html', 'public/manifest.webmanifest']) {
    expect(read(file), `${file} uses formal Hungarian; write to people with "te"`).not.toMatch(formal)
  }
})
