// Refreshes src/data/places.json from the official acceptance-place list.
// Usage: pnpm scrape [--force]
//
// How the source site works (as of 2026-11):
//  - Plain PHP page; every action is a form POST to the same URL; responses are ISO-8859-2.
//  - Paging:   lapozkeres=&lapozcsopok=<category id>&lapozoldal=<offset>&lapozas=1  (5 per page)
//  - Category: elfogadohely_csop[<id>]=<id>&csopok=<id>                             (first page)
//  - Entries print no category, so each category's list is fetched and entries are tagged by membership.
//  - Entries have no coordinates, so addresses are geocoded with OpenStreetMap Nominatim.

import { createHash } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import { setTimeout as sleep } from 'node:timers/promises'
import type { Coords, Place } from '../src/place.ts'
import { slug } from '../src/places.ts'
import { displacedFixes, placeStatus, toChecked, toPlaceFixes } from './fixes.ts'
import { assignIds, cleanAddress, parseCategories, parsePlaces, type ScrapedPlace } from './parse.ts'

const SOURCE_URL = 'https://keruletkartya.budavar.hu/elfogadohelyek/elfogadohelyek-listaja'
const USER_AGENT = 'keruletkartya-kereso/1.0 (personal project)'
const PAGE_SIZE = 5
const PLACES_FILE = new URL('../src/data/places.json', import.meta.url)
const META_FILE = new URL('../src/data/meta.json', import.meta.url)
// Address → coordinates as the geocoder found them, so only new addresses are looked up.
const GEOCACHE_FILE = new URL('../data/geocache.json', import.meta.url)
// Place id → hand corrections to what the source lists (pin, address, categories, discount,
// website), each with its reason. They win over the source and the geocoder, and living in their own
// file means clearing the cache can't lose them.
const PLACE_FIXES_FILE = new URL('../data/place-fixes.json', import.meta.url)
// Ids of places someone has looked at and found in order. A place the source adds later is
// in neither file, so it is published marked "new" until it has been checked.
const CHECKED_FILE = new URL('../data/checked.json', import.meta.url)
// A run that finds far fewer places than last time is more likely a broken or changed
// source page than a real purge, so it must not replace good data.
const MIN_KEPT_SHARE = 0.8

const decoder = new TextDecoder('iso-8859-2')
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null
const sha256 = (text: string) => createHash('sha256').update(text).digest('hex')
const placeKey = (place: ScrapedPlace) => `${place.name}|${place.address ?? ''}`

async function fetchList(form?: Record<string, string>): Promise<string> {
  const response = await fetch(SOURCE_URL, {
    method: form ? 'POST' : 'GET',
    headers: { 'User-Agent': USER_AGENT },
    body: form && new URLSearchParams(form),
    signal: AbortSignal.timeout(30_000),
  })
  if (!response.ok) throw new Error(`Source site answered HTTP ${response.status}`)
  return decoder.decode(await response.arrayBuffer())
}

async function fetchPlaces(categoryId = ''): Promise<ScrapedPlace[]> {
  const places = new Map<string, ScrapedPlace>()
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const form: Record<string, string> =
      offset === 0 && categoryId
        ? { [`elfogadohely_csop[${categoryId}]`]: categoryId, csopok: categoryId }
        : { lapozkeres: '', lapozcsopok: categoryId, lapozoldal: String(offset), lapozas: '1' }
    const page = parsePlaces(await fetchList(form))
    const sizeBefore = places.size
    for (const place of page) places.set(placeKey(place), place)
    // Stop on the last page, and also if the site starts repeating itself.
    if (page.length < PAGE_SIZE || places.size === sizeBefore) break
    await sleep(250)
  }
  return [...places.values()]
}

// --- geocoding ---------------------------------------------------------------

async function nominatim(query: Record<string, string>): Promise<Coords | null> {
  const params = new URLSearchParams({ format: 'jsonv2', limit: '1', countrycodes: 'hu', ...query })
  const response = await fetch(`https://nominatim.openstreetmap.org/search?${params}`, {
    headers: { 'User-Agent': USER_AGENT },
    signal: AbortSignal.timeout(30_000),
  })
  await sleep(1100) // Nominatim's usage policy allows one request per second.
  if (!response.ok) throw new Error(`Nominatim answered HTTP ${response.status}`)
  const hits: unknown = await response.json()
  const hit: unknown = Array.isArray(hits) ? hits[0] : undefined
  if (!isRecord(hit)) return null
  const lat = Number(hit.lat)
  const lng = Number(hit.lon)
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null
  return { lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) }
}

/** Tries the structured address first, then looser forms. */
async function geocode(address: string): Promise<Coords | null> {
  const clean = cleanAddress(address)
  return (
    (clean && (await nominatim({ city: 'Budapest', ...clean }))) ||
    (clean && (await nominatim({ city: 'Budapest', street: clean.street }))) ||
    (await nominatim({ q: `${address.replace(/^\d{4}\.?\s*/, '')}, Budapest` }))
  )
}

async function readJson(file: URL): Promise<unknown> {
  try {
    return JSON.parse(await readFile(file, 'utf8'))
  } catch (error) {
    // Only a missing file means "start empty"; a corrupt one must not be silently replaced.
    if (isRecord(error) && error.code === 'ENOENT') return undefined
    throw error
  }
}

function toCoords(value: unknown): Coords | undefined {
  if (isRecord(value) && typeof value.lat === 'number' && typeof value.lng === 'number')
    return { lat: value.lat, lng: value.lng }
}

/** null marks an address Nominatim couldn't find, so it isn't asked again every run. */
function toGeocache(json: unknown): Map<string, Coords | null> {
  const cache = new Map<string, Coords | null>()
  if (json === undefined) return cache
  if (!isRecord(json)) throw new Error('data/geocache.json must be an object')
  for (const [address, value] of Object.entries(json)) {
    const coords = value === null ? null : toCoords(value)
    if (coords === undefined)
      throw new Error(`data/geocache.json: "${address}" must be null or {"lat": number, "lng": number}`)
    cache.set(address, coords)
  }
  return cache
}

// --- main --------------------------------------------------------------------

const force = process.argv.includes('--force')
const previous = await readJson(PLACES_FILE)
const previousCount = Array.isArray(previous) ? previous.length : 0
const geocache = toGeocache(await readJson(GEOCACHE_FILE))

const categories = parseCategories(await fetchList())
if (!categories.length) throw new Error('No categories found: the source page layout has probably changed')
const { fixes, removed } = toPlaceFixes(
  await readJson(PLACE_FIXES_FILE),
  categories.map(({ label }) => label),
)
const checked = toChecked(await readJson(CHECKED_FILE))

console.log('Fetching the full list…')
const collator = new Intl.Collator('hu')
const scraped = (await fetchPlaces()).sort(
  (a, b) => collator.compare(a.name, b.name) || collator.compare(a.address ?? '', b.address ?? ''),
)
const idList = assignIds(scraped)
const ids = new Set(idList)
const repeated = idList.find((id, index) => idList.indexOf(id) !== index)
if (repeated) throw new Error(`Two places ended up with the id "${repeated}"`)

// Not even --force may publish past this: the fix has to move to the place's new id first.
const displaced = displacedFixes({ fixes, removed }, ids, scraped)
if (displaced.length) {
  const now = scraped.flatMap(({ name }, index) => (displaced.includes(slug(name)) ? [idList[index]] : []))
  throw new Error(
    `Several places now share a name, so these ids in data/place-fixes.json match nothing: ${displaced.join(', ')}. Nothing was written; move each entry to the right one of the new ids: ${now.join(', ')}`,
  )
}

// Compared like with like: the previous file holds only the places that were published,
// so places removed by hand must not count towards this run either.
const publishCount = idList.filter((id) => !removed.has(id)).length
if (!force && (publishCount === 0 || publishCount < previousCount * MIN_KEPT_SHARE)) {
  throw new Error(
    `Found ${publishCount} places to publish, down from ${previousCount}. Nothing was written; rerun with --force if this is real.`,
  )
}

const categoriesByPlace = new Map<string, string[]>(scraped.map((place) => [placeKey(place), []]))
for (const { id, label } of categories) {
  const members = await fetchPlaces(id)
  for (const member of members) categoriesByPlace.get(placeKey(member))?.push(label)
  console.log(`  ${label}: ${members.length}`)
}

const places: Place[] = []
for (const [index, place] of scraped.entries()) {
  const { name, service, discount, phone, email, web, description } = place
  const id = idList[index]
  if (removed.has(id)) continue

  const fix = fixes.get(id)
  // A corrected address also decides where the pin goes, unless the fix gives the pin itself.
  const address = fix?.address ?? place.address
  if (address && !fix?.coords && !geocache.has(address)) {
    try {
      const coords = await geocode(address)
      geocache.set(address, coords)
      console.log(`  geocode ${coords ? 'ok  ' : 'MISS'} ${address}`)
    } catch (error) {
      // Left out of the cache so the next run tries again.
      console.warn(`  geocode failed for ${address}:`, error)
    }
  }
  const coords = fix?.coords ?? ((address && geocache.get(address)) || undefined)

  // Fixed key order keeps the JSON diff readable.
  places.push({
    id,
    name,
    status: placeStatus(id, fix, checked),
    categories: fix?.categories ?? categoriesByPlace.get(placeKey(place)) ?? [],
    address,
    service,
    discount: fix?.discount ?? discount,
    partialDiscount: fix?.partialDiscount,
    phone,
    email,
    // A fix may replace the link or, with null, drop it.
    web: fix?.web === undefined ? web : (fix.web ?? undefined),
    description,
    coords,
  })
}

await writeFile(GEOCACHE_FILE, `${JSON.stringify(Object.fromEntries(geocache), null, 2)}\n`)
const placesJson = `${JSON.stringify(places, null, 2)}\n`
await writeFile(PLACES_FILE, placesJson)
// checkedAt is shown in the app's footer. It changes on every successful run, even when the
// places don't, so the weekly job always has something to commit. The hash lets a test catch
// a hand edit of places.json, which the next refresh would silently undo.
const meta = { checkedAt: new Date().toISOString().slice(0, 10), placesSha256: sha256(placesJson) }
await writeFile(META_FILE, `${JSON.stringify(meta, null, 2)}\n`)

const unmapped = places.filter((place) => place.address && !place.coords)
console.log(`Wrote ${places.length} places, ${places.filter((place) => place.coords).length} with coordinates.`)
if (unmapped.length) {
  console.log('Not on the map (give the place "coords" in data/place-fixes.json and rerun):')
  for (const place of unmapped) console.log(`  ${place.id}: ${place.address}`)
}
const added = places.filter((place) => place.status === 'new')
if (added.length) {
  console.log('New on the official list and not checked yet (add the id to data/checked.json once checked):')
  for (const place of added) console.log(`  ${place.id}: ${place.name}`)
}
// Ids come from names, and the source renames places now and then. A fix keyed on the old
// name silently stops applying, and a stale checked id would vouch for whatever place takes
// that name next.
const unused = [...fixes.keys(), ...removed, ...checked].filter((id) => !ids.has(id))
if (unused.length) {
  console.warn('Ids in data/place-fixes.json or data/checked.json that match no listed place any more:')
  for (const id of unused) console.warn(`  ${id}`)
}
