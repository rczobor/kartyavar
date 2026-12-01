import { expect, test } from 'vitest'
import { type LinkState, readLink, writeLink } from './link.ts'

const known = { placeIds: new Set(['budavari-retesvar', 'rudas-gyogyfurdo']) }

test('a link restores the view it was made from', () => {
  const state: LinkState = {
    query: 'rétes',
    families: new Set(['shop', 'food']),
    sort: 'name',
    selectedId: 'budavari-retesvar',
  }
  const link = writeLink(state)
  expect(link).toBe('q=r%C3%A9tes&kategoria=etel&kategoria=bolt&rendezes=nev&hely=budavari-retesvar')
  expect(readLink(`?${link}`, known)).toStrictEqual(state)
})

test('the default view needs no parameters', () => {
  const state: LinkState = { query: '', families: new Set(), sort: null, selectedId: null }
  expect(writeLink(state)).toBe('')
  expect(readLink('', known)).toStrictEqual(state)
})

test('a link ignores families, places and orders that do not exist', () => {
  const state = readLink('?kategoria=parkolas&kategoria=bolt&hely=megszunt-bolt&rendezes=ismeretlen', known)
  expect([...state.families]).toStrictEqual(['shop'])
  expect(state.selectedId).toBeNull()
  expect(state.sort).toBeNull()
})

test('a link from before the categories were grouped opens the families they went into', () => {
  const state = readLink('?kategoria=etterem&kategoria=ora-ekszer-antik', known)
  expect([...state.families]).toStrictEqual(['food', 'shop'])
})

test('a chosen order is shared, except distance, which depends on where the reader is', () => {
  const withSort = (sort: LinkState['sort']) => writeLink({ query: '', families: new Set(), sort, selectedId: null })
  expect(withSort('discount')).toBe('rendezes=kedvezmeny')
  expect(readLink('?rendezes=kedvezmeny', known).sort).toBe('discount')
  expect(withSort('distance')).toBe('')
})
