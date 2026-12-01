import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { assignIds, parseCategories, parsePlaces } from './parse.ts'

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

test('a place with a unique name gets a short id; places sharing a name get longer ones', () => {
  assert.deepEqual(
    assignIds([
      { name: 'Rudas Gyógyfürdő', address: '1013 Budapest Döbrentei tér 9.' },
      { name: 'Csészényi Kávézó', address: '1011 Budapest Fő utca 1.' },
      { name: 'Csészényi Kávézó', address: '1013 Budapest Krisztina krt. 31.' },
    ]),
    ['rudas-gyogyfurdo', 'cseszenyi-kavezo-1011-budapest-fo-utca-1', 'cseszenyi-kavezo-1013-budapest-krisztina-krt-31'],
  )
})

test('a newcomer with an existing name cannot take over the older place id', () => {
  const before = assignIds([{ name: 'Csészényi Kávézó', address: '1013 Budapest Krisztina krt. 31.' }])
  const after = assignIds([
    { name: 'Csészényi Kávézó', address: '1011 Budapest Fő utca 1.' },
    { name: 'Csészényi Kávézó', address: '1013 Budapest Krisztina krt. 31.' },
  ])
  assert.deepEqual(before, ['cseszenyi-kavezo'])
  // Fixes keyed on the old id now match nothing, which the scraper reports.
  assert.ok(!after.includes('cseszenyi-kavezo'))
})

test('exact duplicates are numbered', () => {
  assert.deepEqual(
    assignIds([
      { name: 'Művészi képek Galériája', address: '1014 Budapest Hajadon u. 2' },
      { name: 'Művészi Képek Galériája', address: '1014 Budapest Hajadon u. 2.' },
    ]),
    ['muveszi-kepek-galeriaja-1014-budapest-hajadon-u-2', 'muveszi-kepek-galeriaja-1014-budapest-hajadon-u-2-2'],
  )
})
