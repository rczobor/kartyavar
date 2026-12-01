import assert from 'node:assert/strict'
import { test } from 'node:test'
import { type LinkState, readLink, writeLink } from './link.ts'

const known = {
  categories: ['Étterem', 'Könyv', 'Óra, ékszer, antik'],
  placeIds: new Set(['budavari-retesvar', 'rudas-gyogyfurdo']),
}

test('a link restores the view it was made from', () => {
  const state: LinkState = {
    query: 'rétes',
    categories: new Set(['Óra, ékszer, antik', 'Étterem']),
    sort: 'name',
    selectedId: 'budavari-retesvar',
  }
  const link = writeLink(state)
  assert.equal(link, 'q=r%C3%A9tes&kategoria=etterem&kategoria=ora-ekszer-antik&rendezes=nev&hely=budavari-retesvar')
  assert.deepEqual(readLink(`?${link}`, known), state)
})

test('the default view needs no parameters', () => {
  const state: LinkState = { query: '', categories: new Set(), sort: 'discount', selectedId: null }
  assert.equal(writeLink(state), '')
  assert.deepEqual(readLink('', known), state)
})

test('an old link ignores categories and places that no longer exist', () => {
  const state = readLink('?kategoria=parkolas&kategoria=konyv&hely=megszunt-bolt&rendezes=ismeretlen', known)
  assert.deepEqual([...state.categories], ['Könyv'])
  assert.equal(state.selectedId, null)
  assert.equal(state.sort, 'discount')
})

test('distance order is not shared, since it depends on where the reader is', () => {
  assert.equal(writeLink({ query: '', categories: new Set(), sort: 'distance', selectedId: null }), '')
})
