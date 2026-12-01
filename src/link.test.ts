import assert from 'node:assert/strict'
import { test } from 'node:test'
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
  assert.equal(link, 'q=r%C3%A9tes&kategoria=etel&kategoria=bolt&rendezes=nev&hely=budavari-retesvar')
  assert.deepEqual(readLink(`?${link}`, known), state)
})

test('the default view needs no parameters', () => {
  const state: LinkState = { query: '', families: new Set(), sort: null, selectedId: null }
  assert.equal(writeLink(state), '')
  assert.deepEqual(readLink('', known), state)
})

test('a link ignores families, places and orders that do not exist', () => {
  const state = readLink('?kategoria=parkolas&kategoria=bolt&hely=megszunt-bolt&rendezes=ismeretlen', known)
  assert.deepEqual([...state.families], ['shop'])
  assert.equal(state.selectedId, null)
  assert.equal(state.sort, null)
})

test('a link from before the categories were grouped opens the families they went into', () => {
  const state = readLink('?kategoria=etterem&kategoria=ora-ekszer-antik', known)
  assert.deepEqual([...state.families], ['food', 'shop'])
})

test('a chosen order is shared, except distance, which depends on where the reader is', () => {
  const withSort = (sort: LinkState['sort']) => writeLink({ query: '', families: new Set(), sort, selectedId: null })
  assert.equal(withSort('discount'), 'rendezes=kedvezmeny')
  assert.equal(readLink('?rendezes=kedvezmeny', known).sort, 'discount')
  assert.equal(withSort('distance'), '')
})
