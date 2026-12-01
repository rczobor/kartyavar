import type { Place } from '../src/place.ts'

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
