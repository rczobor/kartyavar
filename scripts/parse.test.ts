import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { parseCategories, parsePlaces } from './parse.ts'

// A real first page of the source list, saved as UTF-8.
const page = await readFile(new URL('./fixtures/list-page.html', import.meta.url), 'utf8')

test('reads every entry on a page with its labelled fields', () => {
  const places = parsePlaces(page)
  assert.equal(places.length, 5)
  assert.deepEqual(places[0], {
    name: 'Spring Med Könyvsarok',
    address: '1113 Budapest Fehérvári út 12.',
    service: 'könyvkiadás, ismeretterjesztés',
    web: 'www.springmed.hu',
    email: 'info@springmed.hu',
    phone: '+36 1 2792100/2232 mellék',
    discount: '30%',
    description:
      'Egészségügyi ismeretterjesztő és orvosi könyvek kiadása és terjesztése a lakosság számára és külön orvosok, egészségügyi szakdolgozók számára.',
  })
  // An entry without an email row simply has no email.
  assert.equal(places[4]?.name, 'Budavári Rétesvár')
  assert.equal(places[4]?.email, undefined)
})

test('reads the category checkboxes', () => {
  const categories = parseCategories(page)
  assert.equal(categories.length, 20)
  assert.deepEqual(categories[0], { id: '4', label: 'Étterem' })
})

test('drops the percent sign the site appends to free-text discounts', () => {
  const entry = (discount: string) =>
    `<table style='margin-bottom: 15px;'><tr><td><b>Teszt</b></td></tr><tr><td>Kedvezmény: ${discount}</td></tr></table>`
  assert.equal(parsePlaces(entry('10% a napijegyek árából.%'))[0]?.discount, '10% a napijegyek árából.')
  assert.equal(parsePlaces(entry('10%%'))[0]?.discount, '10%')
  assert.equal(parsePlaces(entry('5-24%'))[0]?.discount, '5-24%')
})
