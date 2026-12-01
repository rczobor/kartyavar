import assert from 'node:assert/strict'
import { test } from 'node:test'
import { placeStatus, toChecked, toPlaceFixes } from './fixes.ts'

const known = ['Étterem', 'Szolgáltatás', 'Élelmiszer']

test('reads each kind of correction and leaves the rest of the place alone', () => {
  const { fixes, removed } = toPlaceFixes(
    {
      'vagon-etterem': { why: 'listed only as Vérmező', coords: { lat: 47.5011, lng: 19.025279 } },
      'egy-coach': { why: 'not a food shop', categories: ['Szolgáltatás'], web: 'https://example.hu' },
      'egy-kavezo': { why: 'wrong house number', address: '1013 Budapest Krisztina krt. 34.' },
    },
    known,
  )
  assert.deepEqual(fixes.get('vagon-etterem'), { coords: { lat: 47.5011, lng: 19.025279 } })
  assert.deepEqual(fixes.get('egy-coach'), { categories: ['Szolgáltatás'], web: 'https://example.hu' })
  assert.deepEqual(fixes.get('egy-kavezo'), { address: '1013 Budapest Krisztina krt. 34.' })
  assert.equal(removed.size, 0)
})

test('a removal is kept apart from corrections', () => {
  const { fixes, removed } = toPlaceFixes({ 'bezart-kavezo': { why: 'closed for good', remove: true } }, known)
  assert.deepEqual([...removed], ['bezart-kavezo'])
  assert.equal(fixes.size, 0)
})

test('a dead link can be dropped, and a doubtful place flagged', () => {
  const { fixes } = toPlaceFixes(
    { 'halott-link': { why: 'domain gone', web: null }, 'talan-megszunt': { why: 'probably gone', unsure: true } },
    known,
  )
  assert.deepEqual(fixes.get('halott-link'), { web: null })
  assert.deepEqual(fixes.get('talan-megszunt'), { unsure: true })
})

test('a place is new until it is checked or fixed', () => {
  const checked = toChecked(['regi-hely'])
  assert.equal(placeStatus('regi-hely', undefined, checked), undefined)
  assert.equal(placeStatus('most-jott', undefined, checked), 'new')
  // Giving a place a fix means someone looked at it.
  assert.equal(placeStatus('javitott', { web: null }, checked), undefined)
  assert.equal(placeStatus('talan-megszunt', { unsure: true }, checked), 'unsure')
  assert.throws(() => toChecked({ 'regi-hely': true }), /not a list of place ids/)
})

test('a missing file is an error, not an empty set of fixes', () => {
  assert.throws(() => toPlaceFixes(undefined, known), /place-fixes\.json is missing/)
  assert.throws(() => toChecked(undefined), /checked\.json is missing/)
})

test('refuses mistakes that would silently leave a wrong fact on the site', () => {
  const read = (entry: unknown) => () => toPlaceFixes({ hely: entry }, known)
  // A misspelt category would otherwise create a filter chip of its own.
  assert.throws(read({ why: 'x', categories: ['Elelmiszer'] }), /"hely" names a category.*"Elelmiszer"/)
  // A misspelt field would otherwise be ignored.
  assert.throws(read({ why: 'x', category: ['Élelmiszer'] }), /unknown field "category"/)
  assert.throws(read({ categories: ['Élelmiszer'] }), /needs a "why"/)
  assert.throws(read({ why: 'x', coords: { lat: '47.5', lng: 19 } }), /needs "coords"/)
  assert.throws(read({ why: 'x' }), /corrects nothing/)
  assert.throws(read({ why: 'x', remove: false }), /needs "remove" as true/)
  assert.throws(read({ why: 'x', unsure: 'yes' }), /needs "unsure" as true/)
  assert.throws(read({ why: 'x', remove: true, web: 'example.hu' }), /cannot both remove and correct/)
})
