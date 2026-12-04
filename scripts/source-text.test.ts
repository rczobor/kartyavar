import { expect, test } from 'vitest'
import { placesWrittenIn, stringLiterals } from './source-text.ts'

const places = [{ name: 'Le Pierrot' }, { name: 'Page' }, { name: 'Bor' }]

test('a place named in a string literal is caught', () => {
  expect(placesWrittenIn(`await search(page).fill('Le Pierrot')`, places).names).toEqual(['Le Pierrot'])
  expect(placesWrittenIn('const label = `Nyitva: ${x} Le Pierrot`', places).names).toEqual(['Le Pierrot'])
})

test('code words, comments and parts of longer words are not', () => {
  const source = `import { type Page } from '@playwright/test'
// The Le Pierrot row, say. Don't name places here.
const rows = (page: Page) => page.getByRole('listitem', { name: 'Pagery' })
const title = \`\${Page}\``
  expect(placesWrittenIn(source, places)).toEqual({ names: [], count: false })
})

test('the number of places is caught only in strings, as a whole number', () => {
  const three = places.length
  expect(placesWrittenIn(`count(page, '${three} elfogadóhely')`, places).count).toBe(true)
  expect(placesWrittenIn(`page.setViewportSize({ width: ${three}3 }); await leaveFor('0${three}:00')`, places).count).toBe(false)
  expect(placesWrittenIn(`test.setTimeout(${three})`, places).count).toBe(false)
})

test('escapes and quotes inside other quotes keep the strings apart', () => {
  expect(stringLiterals(`a('it\\'s', "say \\"hi\\"", \`x \${'y'} z\`)`)).toEqual(["it's", 'say "hi"', 'x   z'])
})
