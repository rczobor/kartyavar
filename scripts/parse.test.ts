import { readFile } from 'node:fs/promises'
import { expect, test } from 'vitest'
import { assignIds, cleanAddress, parseCategories, parsePlaces } from './parse.ts'

// A real first page of the source list, saved as UTF-8.
const page = await readFile(new URL('./fixtures/list-page.html', import.meta.url), 'utf8')

test('reads every entry on a page with its labelled fields', () => {
  const places = parsePlaces(page)
  expect(places.length).toBe(5)
  expect(places[0]).toStrictEqual({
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
  expect(places[4]?.name).toBe('Budavári Rétesvár')
  expect(places[4]?.email).toBeUndefined()
})

test('reads the category checkboxes', () => {
  const categories = parseCategories(page)
  expect(categories.length).toBe(20)
  expect(categories[0]).toStrictEqual({ id: '4', label: 'Étterem' })
})

test('drops the percent sign the site appends to free-text discounts', () => {
  const entry = (discount: string) =>
    `<table style='margin-bottom: 15px;'><tr><td><b>Teszt</b></td></tr><tr><td>Kedvezmény: ${discount}</td></tr></table>`
  expect(parsePlaces(entry('10% a napijegyek árából.%'))[0]?.discount).toBe('10% a napijegyek árából.')
  expect(parsePlaces(entry('10%%'))[0]?.discount).toBe('10%')
  expect(parsePlaces(entry('5-24%'))[0]?.discount).toBe('5-24%')
})

test('a place with a unique name gets a short id; places sharing a name get longer ones', () => {
  expect(
    assignIds([
      { name: 'Rudas Gyógyfürdő', address: '1013 Budapest Döbrentei tér 9.' },
      { name: 'Csészényi Kávézó', address: '1011 Budapest Fő utca 1.' },
      { name: 'Csészényi Kávézó', address: '1013 Budapest Krisztina krt. 31.' },
    ]),
  ).toStrictEqual([
    'rudas-gyogyfurdo',
    'cseszenyi-kavezo-1011-budapest-fo-utca-1',
    'cseszenyi-kavezo-1013-budapest-krisztina-krt-31',
  ])
})

test('a newcomer with an existing name cannot take over the older place id', () => {
  const before = assignIds([{ name: 'Csészényi Kávézó', address: '1013 Budapest Krisztina krt. 31.' }])
  const after = assignIds([
    { name: 'Csészényi Kávézó', address: '1011 Budapest Fő utca 1.' },
    { name: 'Csészényi Kávézó', address: '1013 Budapest Krisztina krt. 31.' },
  ])
  expect(before).toStrictEqual(['cseszenyi-kavezo'])
  // Fixes keyed on the old id now match nothing, which stops the scrape (displacedFixes).
  expect(after).not.toContain('cseszenyi-kavezo')
  // Not even one without a usable address.
  for (const address of [undefined, '-']) {
    const ids = assignIds([
      { name: 'Csészényi Kávézó', address },
      { name: 'Csészényi Kávézó', address: '1013 Budapest Krisztina krt. 31.' },
    ])
    expect(ids).not.toContain('cseszenyi-kavezo')
  }
})

test('exact duplicates are numbered', () => {
  expect(
    assignIds([
      { name: 'Művészi képek Galériája', address: '1014 Budapest Hajadon u. 2' },
      { name: 'Művészi Képek Galériája', address: '1014 Budapest Hajadon u. 2.' },
    ]),
  ).toStrictEqual([
    'muveszi-kepek-galeriaja-1014-budapest-hajadon-u-2',
    'muveszi-kepek-galeriaja-1014-budapest-hajadon-u-2-2',
  ])
})

test('reduces a listed address to the postcode and street the geocoder understands', () => {
  // Addresses as the source site lists them.
  const cases = [
    ['1113 Budapest Fehérvári út 12.', '1113', 'Fehérvári út 12'],
    ['1012. Budapest Tábor u.5', '1012', 'Tábor utca 5'],
    ['1013 Budapest Krisztina krt. 51. Fszt 1.', '1013', 'Krisztina körút 51'],
    ['1011 Budapest Bem rkp. 6.', '1011', 'Bem rakpart 6'],
    ['1013 Budapest Attila őt 19', '1013', 'Attila út 19'],
    // Of several numbers or addresses, the first one counts.
    ['1014 Budapest Szentháromság u. 9-11', '1014', 'Szentháromság utca 9'],
    ['1014 Budapest Országház utca 17. és 25.', '1014', 'Országház utca 17'],
    ['1015 Budapest Ostrom utca 33./Széna tér 1/a', '1015', 'Ostrom utca 33'],
    ['1015 Budapest Batthyány utca 23. I. em. 6. (Mária tér) – 14-es kapucsengő', '1015', 'Batthyány utca 23'],
  ] as const
  for (const [address, postalcode, street] of cases) expect(cleanAddress(address)).toStrictEqual({ postalcode, street })
})

test('an address without a house number or with a bad postcode is left for the looser search', () => {
  expect(cleanAddress('1013 Budapest Vérmező')).toBeNull()
  expect(cleanAddress('10133 Budapest Alagut utca 4')).toBeNull()
})
