import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Place } from './place.ts'
import { discountPercent, distanceKm, filterPlaces, indexPlace, sortPlaces } from './places.ts'

const place = (fields: Partial<Place> & Pick<Place, 'name'>) =>
  indexPlace({ id: fields.name, categories: [], ...fields })

const names = (places: { name: string }[]) => places.map(({ name }) => name)

test('search ignores accents and case, and needs every word', () => {
  const places = [
    place({ name: 'Vagon Étterem', address: '1013 Budapest Vérmező' }),
    place({ name: 'Ruszwurm Cukrászda', service: 'Kávéház', address: '1014 Budapest Szentháromság u. 7.' }),
  ]
  const search = (query: string) => names(filterPlaces(places, { query, categories: new Set() }))

  assert.deepEqual(search('etterem'), ['Vagon Étterem'])
  assert.deepEqual(search('KAVE'), ['Ruszwurm Cukrászda'])
  assert.deepEqual(search('vagon vermezo'), ['Vagon Étterem'])
  assert.deepEqual(search('vagon szentharomsag'), [])
  assert.equal(search('  ').length, 2)
})

test('category filter keeps places in any of the chosen categories', () => {
  const places = [
    place({ name: 'A', categories: ['Étterem', 'Vendéglátás'] }),
    place({ name: 'B', categories: ['Könyv'] }),
    place({ name: 'C', categories: ['Fürdő'] }),
  ]
  assert.deepEqual(names(filterPlaces(places, { query: '', categories: new Set(['Könyv', 'Étterem']) })), ['A', 'B'])
})

test('reads the largest percentage out of free-text discounts', () => {
  assert.equal(discountPercent('10%'), 10)
  assert.equal(discountPercent('5-24%'), 24)
  assert.equal(discountPercent('10% a napijegyek árából.'), 10)
  assert.equal(discountPercent('egyedi kedvezmény'), null)
  assert.equal(discountPercent(undefined), null)
})

test('sorting puts places that cannot be ranked last', () => {
  const places = [
    place({ name: 'Nincs', discount: 'egyedi' }),
    place({ name: 'Kicsi', discount: '5%', coords: { lat: 47.5, lng: 19.03 } }),
    place({ name: 'Nagy', discount: '30%', coords: { lat: 47.6, lng: 19.03 } }),
  ]
  assert.deepEqual(names(sortPlaces(places, 'discount', null)), ['Nagy', 'Kicsi', 'Nincs'])
  assert.deepEqual(names(sortPlaces(places, 'distance', { lat: 47.59, lng: 19.03 })), ['Nagy', 'Kicsi', 'Nincs'])
  assert.deepEqual(names(sortPlaces(places, 'name', null)), ['Kicsi', 'Nagy', 'Nincs'])
})

test('distance is in kilometres', () => {
  // Clark Ádám tér to Szentháromság tér is roughly 600 m.
  const km = distanceKm({ lat: 47.4979, lng: 19.0402 }, { lat: 47.5017, lng: 19.0343 })
  assert.ok(km > 0.5 && km < 0.7, `got ${km}`)
})
