import type { Coords, Place } from '../src/place.ts'
import { slug } from '../src/places.ts'

/** Hand corrections to one place's listed facts. Only the fields given are replaced. */
export type PlaceFix = {
  coords?: Coords
  address?: string
  categories?: string[]
  discount?: string
  /** The discount covers only some things. Needs `discount`, to say which. */
  partialDiscount?: true
  /** null drops a dead link without offering another. */
  web?: string | null
  /** We looked and doubt the listing still holds, but can't tell. */
  unsure?: true
}

export type PlaceFixes = {
  /** Corrections by place id. */
  fixes: Map<string, PlaceFix>
  /** Ids of places the source still lists but that should not be shown, such as closed ones. */
  removed: Set<string>
}

const FIELDS = ['why', 'remove', 'unsure', 'coords', 'address', 'categories', 'discount', 'partialDiscount', 'web']

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null

/**
 * Reads data/place-fixes.json: place id → corrections or a removal, each with a `why`.
 * Everything malformed throws, because a typo here would otherwise quietly leave the
 * wrong fact on the site. That includes a category the source site doesn't have.
 */
export function toPlaceFixes(json: unknown, knownCategories: readonly string[]): PlaceFixes {
  const fixes = new Map<string, PlaceFix>()
  const removed = new Set<string>()
  // A missing file must not pass for "no fixes": every correction would silently vanish.
  if (!isRecord(json)) throw new Error('data/place-fixes.json is missing or is not an object')

  for (const [id, value] of Object.entries(json)) {
    const fail = (problem: string) => new Error(`data/place-fixes.json: "${id}" ${problem}`)
    if (!isRecord(value)) throw fail('must be an object')
    const unknownField = Object.keys(value).find((key) => !FIELDS.includes(key))
    if (unknownField) throw fail(`has an unknown field "${unknownField}"`)

    const { why, remove, unsure, coords, address, categories, discount, partialDiscount, web } = value
    if (typeof why !== 'string' || !why.trim()) throw fail('needs a "why"')

    if (remove !== undefined) {
      if (remove !== true) throw fail('needs "remove" as true, or no "remove" at all')
      if (Object.keys(value).length > 2) throw fail('cannot both remove and correct a place')
      removed.add(id)
      continue
    }

    const fix: PlaceFix = {}
    if (unsure !== undefined) {
      if (unsure !== true) throw fail('needs "unsure" as true, or no "unsure" at all')
      fix.unsure = true
    }
    if (coords !== undefined) {
      if (!isRecord(coords) || typeof coords.lat !== 'number' || typeof coords.lng !== 'number')
        throw fail('needs "coords" as {"lat": number, "lng": number}')
      fix.coords = { lat: coords.lat, lng: coords.lng }
    }
    if (address !== undefined) {
      if (typeof address !== 'string') throw fail('needs "address" as text')
      fix.address = address
    }
    if (discount !== undefined) {
      if (typeof discount !== 'string' || !discount.trim()) throw fail('needs "discount" as text')
      fix.discount = discount
    }
    if (partialDiscount !== undefined) {
      if (partialDiscount !== true || !fix.discount)
        throw fail('needs "partialDiscount" as true, with a "discount" saying what it covers')
      fix.partialDiscount = true
    }
    if (web !== undefined) {
      if (typeof web !== 'string' && web !== null) throw fail('needs "web" as text, or null to drop the link')
      fix.web = web
    }
    if (categories !== undefined) {
      if (!Array.isArray(categories)) throw fail('needs "categories" as a list')
      const labels = categories.filter((category): category is string => typeof category === 'string')
      const unknownCategory = categories.find((category) => !knownCategories.includes(category))
      if (unknownCategory !== undefined || labels.length !== categories.length)
        throw fail(`names a category the source site doesn't have: ${JSON.stringify(unknownCategory)}`)
      fix.categories = labels
    }
    if (Object.keys(fix).length === 0) throw fail('corrects nothing')
    fixes.set(id, fix)
  }
  return { fixes, removed }
}

/**
 * Ids in data/place-fixes.json that no longer match although their place's name is still
 * listed. This happens when another place takes the same name, because assignIds then
 * changes both ids. Publishing would undo the correction or bring the removed place back.
 */
export function displacedFixes(
  { fixes, removed }: PlaceFixes,
  ids: ReadonlySet<string>,
  places: readonly Pick<Place, 'name'>[],
): string[] {
  const names = new Set(places.map(({ name }) => slug(name)))
  return [...fixes.keys(), ...removed].filter((id) => !ids.has(id) && names.has(id))
}

/** Reads data/checked.json: the ids of places someone has looked at and found in order. */
export function toChecked(json: unknown): Set<string> {
  // A missing file must not pass for "nothing checked": every place would be flagged new.
  if (!Array.isArray(json) || !json.every((id): id is string => typeof id === 'string'))
    throw new Error('data/checked.json is missing or is not a list of place ids')
  return new Set(json)
}

/**
 * A place is "new" until someone has looked at it, which means listing it in
 * data/checked.json or giving it a fix. The source adds places without telling anyone,
 * and they show up flagged rather than silently trusted.
 */
export function placeStatus(id: string, fix: PlaceFix | undefined, checked: ReadonlySet<string>): Place['status'] {
  if (fix?.unsure) return 'unsure'
  if (!fix && !checked.has(id)) return 'new'
  return undefined
}
