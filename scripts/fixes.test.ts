import { readFile } from 'node:fs/promises'
import { expect, test } from 'vitest'
import { displacedFixes, placeStatus, toChecked, toPlaceFixes } from './fixes.ts'
import { assignIds, parseCategories } from './parse.ts'

const known = ['Étterem', 'Szolgáltatás', 'Élelmiszer']

test('reads each kind of correction and leaves the rest of the place alone', () => {
  const { fixes, removed } = toPlaceFixes(
    {
      'vagon-etterem': { why: 'listed only as Vérmező', coords: { lat: 47.5011, lng: 19.025279 } },
      'egy-coach': { why: 'not a food shop', categories: ['Szolgáltatás'], web: 'https://example.hu' },
      'egy-kavezo': { why: 'wrong house number', address: '1013 Budapest Krisztina krt. 34.' },
      'egy-etterem': { why: 'only in the description', discount: '10% az üveges borokra.', partialDiscount: true },
    },
    known,
  )
  expect(fixes.get('vagon-etterem')).toStrictEqual({ coords: { lat: 47.5011, lng: 19.025279 } })
  expect(fixes.get('egy-coach')).toStrictEqual({ categories: ['Szolgáltatás'], web: 'https://example.hu' })
  expect(fixes.get('egy-kavezo')).toStrictEqual({ address: '1013 Budapest Krisztina krt. 34.' })
  expect(fixes.get('egy-etterem')).toStrictEqual({ discount: '10% az üveges borokra.', partialDiscount: true })
  expect(removed.size).toBe(0)
})

test('a removal is kept apart from corrections', () => {
  const { fixes, removed } = toPlaceFixes({ 'bezart-kavezo': { why: 'closed for good', remove: true } }, known)
  expect([...removed]).toStrictEqual(['bezart-kavezo'])
  expect(fixes.size).toBe(0)
})

test('a dead link can be dropped, and a doubtful place flagged', () => {
  const { fixes } = toPlaceFixes(
    { 'halott-link': { why: 'domain gone', web: null }, 'talan-megszunt': { why: 'probably gone', unsure: true } },
    known,
  )
  expect(fixes.get('halott-link')).toStrictEqual({ web: null })
  expect(fixes.get('talan-megszunt')).toStrictEqual({ unsure: true })
})

test('reports a fix or removal that a place with the same name would undo', () => {
  const handFixes = toPlaceFixes(
    {
      'egy-kavezo': { why: 'wrong website', web: null },
      'bezart-bolt': { why: 'closed for good', remove: true },
      'nincs-a-listan': { why: 'no longer listed', remove: true },
    },
    known,
  )
  const listed = [
    { name: 'Egy Kávézó', address: 'Fő utca 1.' },
    { name: 'Bezárt Bolt', address: 'Fő utca 2.' },
  ]
  const displaced = (places: typeof listed) => displacedFixes(handFixes, new Set(assignIds(places)), places)
  // A place the list has dropped has nothing left to undo.
  expect(displaced(listed)).toStrictEqual([])
  const newcomers = listed.map(({ name }) => ({ name, address: 'Úri utca 3.' }))
  expect(displaced([...listed, ...newcomers])).toStrictEqual(['egy-kavezo', 'bezart-bolt'])
})

test('a place is new until it is checked or fixed', () => {
  const checked = toChecked(['regi-hely'])
  expect(placeStatus('regi-hely', undefined, checked)).toBeUndefined()
  expect(placeStatus('most-jott', undefined, checked)).toBe('new')
  // Giving a place a fix means someone looked at it.
  expect(placeStatus('javitott', { web: null }, checked)).toBeUndefined()
  expect(placeStatus('talan-megszunt', { unsure: true }, checked)).toBe('unsure')
  expect(() => toChecked({ 'regi-hely': true })).toThrow(/not a list of place ids/)
})

test('a missing file is an error, not an empty set of fixes', () => {
  expect(() => toPlaceFixes(undefined, known)).toThrow(/place-fixes\.json is missing/)
  expect(() => toChecked(undefined)).toThrow(/checked\.json is missing/)
})

test('refuses mistakes that would silently leave a wrong fact on the site', () => {
  const read = (entry: unknown) => () => toPlaceFixes({ hely: entry }, known)
  // A misspelt category would otherwise create a filter chip of its own.
  expect(read({ why: 'x', categories: ['Elelmiszer'] })).toThrow(/"hely" names a category.*"Elelmiszer"/)
  // A misspelt field would otherwise be ignored.
  expect(read({ why: 'x', category: ['Élelmiszer'] })).toThrow(/unknown field "category"/)
  expect(read({ categories: ['Élelmiszer'] })).toThrow(/needs a "why"/)
  expect(read({ why: 'x', coords: { lat: '47.5', lng: 19 } })).toThrow(/needs "coords"/)
  expect(read({ why: 'x', discount: 10 })).toThrow(/needs "discount"/)
  expect(read({ why: 'x', partialDiscount: true })).toThrow(/needs "partialDiscount"/)
  expect(read({ why: 'x' })).toThrow(/corrects nothing/)
  expect(read({ why: 'x', remove: false })).toThrow(/needs "remove" as true/)
  expect(read({ why: 'x', unsure: 'yes' })).toThrow(/needs "unsure" as true/)
  expect(read({ why: 'x', remove: true, web: 'example.hu' })).toThrow(/cannot both remove and correct/)
})

// Otherwise a typo in either file would first show up as a failed weekly refresh. Ids are
// deliberately not matched against the listed places: the source renames and drops places,
// and the refresh runs these tests first, so a stale id would stop it. The scraper warns
// about those instead.
test('the hand-kept data files are valid', async () => {
  const read = (path: string) => readFile(new URL(path, import.meta.url), 'utf8')
  // The saved page has the site's real categories. If a fix needs a newer one, save the page again.
  const categories = parseCategories(await read('./fixtures/list-page.html')).map(({ label }) => label)
  toPlaceFixes(JSON.parse(await read('../data/place-fixes.json')), categories)
  toChecked(JSON.parse(await read('../data/checked.json')))
})
