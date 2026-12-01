import { expect, test } from 'vitest'
import type { Place } from './place.ts'
import {
  discountPercent,
  distanceKm,
  type Family,
  filterPlaces,
  indexPlace,
  nameMatchesFirst,
  sortPlaces,
  toStatus,
} from './places.ts'

const place = (fields: Partial<Place> & Pick<Place, 'name'>) =>
  indexPlace({ id: fields.name, categories: [], ...fields })

const names = (places: { name: string }[]) => places.map(({ name }) => name)

test('search ignores accents and case, and needs every word', () => {
  const places = [
    place({ name: 'Vagon Étterem', address: '1013 Budapest Vérmező' }),
    place({ name: 'Ruszwurm Cukrászda', service: 'Kávéház', address: '1014 Budapest Szentháromság u. 7.' }),
  ]
  const search = (query: string) => names(filterPlaces(places, { query, families: new Set() }))

  expect(search('etterem')).toStrictEqual(['Vagon Étterem'])
  expect(search('KAVE')).toStrictEqual(['Ruszwurm Cukrászda'])
  expect(search('vagon vermezo')).toStrictEqual(['Vagon Étterem'])
  expect(search('vagon szentharomsag')).toStrictEqual([])
  expect(search('  ').length).toBe(2)
})

test('a place takes the family of its first specific category', () => {
  const optician = place({ name: 'A', categories: ['Szolgáltatás', 'Optika'] })
  expect(optician.category).toBe('Optika')
  expect(optician.family).toBe('health')
  expect(place({ name: 'B', categories: ['Szolgáltatás'] }).family).toBe('service')
  expect(place({ name: 'C', categories: ['Új kategória'] }).family).toBe('service')
  expect(place({ name: 'D' }).family).toBe('service')
})

test('family filter keeps places whose main family is one of the chosen', () => {
  const places = [
    place({ name: 'A', categories: ['Étterem', 'Vendéglátás'] }),
    place({ name: 'B', categories: ['Könyv'] }),
    place({ name: 'C', categories: ['Fürdő'] }),
    place({ name: 'D', categories: ['Optika', 'Szolgáltatás'] }),
  ]
  const filter = (...families: Family[]) => names(filterPlaces(places, { query: '', families: new Set(families) }))
  expect(filter('shop', 'food')).toStrictEqual(['A', 'B'])
  expect(filter('health')).toStrictEqual(['C', 'D'])
  // The optician also carries the catch-all category, but shows the health icon, so the
  // service chip leaves it out.
  expect(filter('service')).toStrictEqual([])
})

test('reads the largest percentage out of free-text discounts', () => {
  expect(discountPercent('10%')).toBe(10)
  expect(discountPercent('5-24%')).toBe(24)
  expect(discountPercent('10% a napijegyek árából.')).toBe(10)
  expect(discountPercent('egyedi kedvezmény')).toBeNull()
  expect(discountPercent(undefined)).toBeNull()
})

test('a discount on only some things ranks below any general one', () => {
  const places = [
    place({ name: 'Nincs' }),
    place({ name: 'Kávé', discount: '35% a kávéra.', partialDiscount: true }),
    place({ name: 'Minden', discount: '5%' }),
  ]
  expect(names(sortPlaces(places, 'discount', null))).toStrictEqual(['Minden', 'Kávé', 'Nincs'])
})

test('sorting puts places that cannot be ranked last', () => {
  const places = [
    place({ name: 'Nincs', discount: 'egyedi' }),
    place({ name: 'Kicsi', discount: '5%', coords: { lat: 47.5, lng: 19.03 } }),
    place({ name: 'Nagy', discount: '30%', coords: { lat: 47.6, lng: 19.03 } }),
  ]
  expect(names(sortPlaces(places, 'discount', null))).toStrictEqual(['Nagy', 'Kicsi', 'Nincs'])
  expect(names(sortPlaces(places, 'distance', { lat: 47.59, lng: 19.03 }))).toStrictEqual(['Nagy', 'Kicsi', 'Nincs'])
  expect(names(sortPlaces(places, 'name', null))).toStrictEqual(['Kicsi', 'Nagy', 'Nincs'])
})

test('a search lists name matches before places found only through other text', () => {
  const places = [
    place({ name: 'Déli Optika', discount: '25%', description: 'Keretes és keret nélküli szemüvegek' }),
    place({ name: 'Budavári Rétesvár', discount: '10%' }),
    place({ name: 'Rétes Ház', discount: '5%' }),
  ]
  const byDiscount = sortPlaces(filterPlaces(places, { query: 'retes', families: new Set() }), 'discount', null)
  // The chosen order alone puts the optician first, because "keretes" contains "retes".
  expect(names(byDiscount)).toStrictEqual(['Déli Optika', 'Budavári Rétesvár', 'Rétes Ház'])
  expect(names(nameMatchesFirst(byDiscount, 'retes'))).toStrictEqual(['Budavári Rétesvár', 'Rétes Ház', 'Déli Optika'])
  expect(names(nameMatchesFirst(byDiscount, '  '))).toStrictEqual(names(byDiscount))
})

test('distance is in kilometres', () => {
  // Clark Ádám tér to Szentháromság tér is roughly 600 m.
  const km = distanceKm({ lat: 47.4979, lng: 19.0402 }, { lat: 47.5017, lng: 19.0343 })
  expect(km).toBeGreaterThan(0.5)
  expect(km).toBeLessThan(0.7)
})

test('the status read from the data file is narrowed, and an unknown one is refused', () => {
  expect(toStatus(undefined)).toBeUndefined()
  expect(toStatus('new')).toBe('new')
  expect(toStatus('unsure')).toBe('unsure')
  expect(() => toStatus('closed')).toThrow(/Unknown place status: "closed"/)
})
