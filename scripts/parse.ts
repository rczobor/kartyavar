import type { Place } from '../src/place.ts'
import { slug } from '../src/places.ts'

/** What one list entry on the source site carries: no id, category or coordinates. */
export type ScrapedPlace = Omit<Place, 'id' | 'categories' | 'coords'>
export type Category = { id: string; label: string }

const FIELDS = [
  ['Cím', 'address'],
  ['Szolgáltatás megnevezése', 'service'],
  ['Honlap', 'web'],
  ['Email', 'email'],
  ['Telefon', 'phone'],
  ['Kedvezmény', 'discount'],
] as const satisfies readonly (readonly [string, keyof ScrapedPlace])[]

const ENTITIES: Record<string, string> = { nbsp: ' ', amp: '&', quot: '"', lt: '<', gt: '>' }

function text(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number(code)))
    .replace(/&([a-z]+);/g, (entity, name: string) => ENTITIES[name] ?? entity)
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Every entry is its own small table: a bold name, "Label: value" rows, then free-text
 * description rows. The surrounding markup is unbalanced, so this matches the entry
 * tables directly instead of parsing the document.
 */
export function parsePlaces(html: string): ScrapedPlace[] {
  const places: ScrapedPlace[] = []
  for (const [, table] of html.matchAll(/<table[^>]*margin-bottom[^>]*>([\s\S]*?)<\/table>/gi)) {
    if (!/<b>/i.test(table)) continue
    const [name, ...cells] = [...table.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map(([, cell]) => text(cell))
    if (!name) continue

    const place: ScrapedPlace = { name }
    const description: string[] = []
    for (const cell of cells) {
      const field = FIELDS.find(([label]) => cell.startsWith(`${label}:`))
      if (!field) {
        if (cell) description.push(cell)
        continue
      }
      const [label, key] = field
      const value = cell.slice(label.length + 1).trim()
      if (value) place[key] = value
    }
    if (description.length) place.description = description.join(' ')
    // The site appends "%" to whatever was typed, giving "10%%" or "…árából.%".
    if (place.discount) place.discount = place.discount.replace(/\.%$/, '.').replace(/%+$/, '%')
    places.push(place)
  }
  return places
}

/** The category checkboxes above the list; entries themselves don't say their category. */
export function parseCategories(html: string): Category[] {
  return [...html.matchAll(/value='(\d+)'><font class="csop"\s*>([^<]*)</g)].map(([, id, label]) => ({
    id,
    label: label.trim(),
  }))
}

/**
 * One id per place, in the order given. A name nobody else has gives a short id. Places
 * that share a name all get name-plus-address ids: hand fixes are keyed by id, so a
 * newcomer with an existing name must never take over the older place's id. It changes
 * both ids instead, which leaves the old fix matching nothing and stops the scrape.
 * Exact duplicates, same name and address, are numbered in order.
 */
export function assignIds(places: readonly Pick<ScrapedPlace, 'name' | 'address'>[]): string[] {
  const sameName = new Map<string, number>()
  for (const { name } of places) sameName.set(slug(name), (sameName.get(slug(name)) ?? 0) + 1)

  const used = new Map<string, number>()
  return places.map(({ name, address }) => {
    // Without the filler, a place with no address, or just "-", would take the short id.
    const base =
      sameName.get(slug(name)) === 1 ? slug(name) : slug(`${name} ${slug(address ?? '') || 'no address'}`)
    const count = (used.get(base) ?? 0) + 1
    used.set(base, count)
    return count === 1 ? base : `${base}-${count}`
  })
}

/** The postcode and street to geocode, or null for an address without a usable house number. */
export function cleanAddress(address: string): { postalcode: string; street: string } | null {
  // Keep the first of several addresses and drop notes such as "(udvarban)" or a doorbell number.
  const cleaned = address
    .replace(/\(.*?\)/g, ' ')
    .replace(/[–-]\s*\d+-es kapucsengő.*/, '')
    .split('/')[0]
    .split(/\s+és\s+/)[0]
    .replace(/(^|\s)krt\.?(?=\s|$)/gi, '$1körút')
    .replace(/(^|\s)rkp\.?(?=\s|$)/gi, '$1rakpart')
    .replace(/(^|\s)u\.(?=\s|\d)/g, '$1utca ')
    .replace(/(^|\s)őt(?=\s)/, '$1út')
  const match = cleaned.match(/^(\d{4})\.?\s+Budapest,?\s+(.*?\d+(?:\/?[a-zA-Z])?)(?:\D|$)/)
  const [, postalcode, street] = match ?? []
  if (!postalcode || !street) return null
  return { postalcode, street: street.replace(/\.$/, '').replace(/\s+/g, ' ').trim() }
}
