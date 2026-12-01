import type { Coords, Place } from './place.ts'

export const FAMILIES = ['food', 'shop', 'health', 'culture', 'service'] as const

/** The source's categories folded into five groups, each with one colour and icon. */
export type Family = (typeof FAMILIES)[number]

export const CATEGORY_FAMILY: ReadonlyMap<string, Family> = new Map([
  ['Étterem', 'food'],
  ['Vendéglátás', 'food'],
  ['Élelmiszer', 'food'],
  ['Ajándék', 'shop'],
  ['Könyv', 'shop'],
  ['Virág', 'shop'],
  ['Óra, ékszer, antik', 'shop'],
  ['Fotó', 'shop'],
  ['Egészség', 'health'],
  ['Optika', 'health'],
  ['Fogászat', 'health'],
  ['Szépségápolás', 'health'],
  ['Fürdő', 'health'],
  ['Kultúra', 'culture'],
  ['Turizmus', 'culture'],
  ['Utazás', 'culture'],
  ['Szolgáltatás', 'service'],
  ['Informatika', 'service'],
])

/** A category the source adds later lands in 'service', the catch-all. */
const familyOf = (category: string): Family => CATEGORY_FAMILY.get(category) ?? 'service'

/** A place plus what the UI derives from it once, at load. */
export type IndexedPlace = Place & {
  /** The category shown for the place: its first specific one, because many places also
      carry the catch-all "Szolgáltatás". */
  category: string | undefined
  /** Family of that category; decides the place's icon and colour, and which chip lists it. */
  family: Family
  /** Largest percentage named in the discount text, for sorting. */
  percent: number | null
  /** Lower-cased, accent-free text that search runs against. */
  searchText: string
}

export type Sort = 'discount' | 'name' | 'distance'

/** Lower-cases and strips accents, so "etterem" finds "Étterem". */
export function fold(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
}

/** "Óra, ékszer, antik" → "ora-ekszer-antik". Place ids and link parameters are slugs. */
export function slug(text: string): string {
  return fold(text)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}

/**
 * Narrows the status read from places.json, where TypeScript only sees a string.
 * An unknown value means the scraper and the app have drifted apart.
 */
export function toStatus(value: unknown): Place['status'] {
  if (value === undefined || value === 'new' || value === 'unsure') return value
  throw new Error(`Unknown place status: ${JSON.stringify(value)}`)
}

/** "10%" → 10, "5-24%" → 24, "10% a napijegyek árából." → 10, no percentage → null. */
export function discountPercent(discount: string | undefined): number | null {
  const percents = [...(discount ?? '').matchAll(/(\d+(?:[.,]\d+)?)\s*%/g)].map(([, number]) =>
    Number(number.replace(',', '.')),
  )
  return percents.length ? Math.max(...percents) : null
}

export function indexPlace(place: Place): IndexedPlace {
  const { name, service, address, description, categories } = place
  const category = categories.find((category) => familyOf(category) !== 'service') ?? categories.at(0)
  return {
    ...place,
    category,
    family: category ? familyOf(category) : 'service',
    percent: discountPercent(place.discount),
    searchText: fold([name, service, address, description, ...categories].filter(Boolean).join(' ')),
  }
}

/**
 * Every word of the query must appear somewhere in the place; families are OR-ed. A place
 * is only in its main family, so a chip lists exactly the places that show its colour.
 */
export function filterPlaces(
  places: readonly IndexedPlace[],
  { query, families }: { query: string; families: ReadonlySet<Family> },
): IndexedPlace[] {
  const words = queryWords(query)
  return places.filter(
    (place) =>
      words.every((word) => place.searchText.includes(word)) &&
      (families.size === 0 || families.has(place.family)),
  )
}

const queryWords = (query: string) => fold(query).split(/\s+/).filter(Boolean)

/**
 * Moves places whose name contains the whole search ahead of those found only through
 * their description or address, keeping the order within each group. Search matches
 * inside words, so "retes" also finds a description saying "keretes"; without this such
 * a hit could outrank Rétesvár itself.
 */
export function nameMatchesFirst(places: readonly IndexedPlace[], query: string): IndexedPlace[] {
  const words = queryWords(query)
  if (words.length === 0) return [...places]
  const inName = (place: IndexedPlace) => {
    const name = fold(place.name)
    return words.every((word) => name.includes(word))
  }
  return [...places.filter(inName), ...places.filter((place) => !inName(place))]
}

export function distanceKm(from: Coords, to: Coords): number {
  const radians = (degrees: number) => (degrees * Math.PI) / 180
  const dLat = radians(to.lat - from.lat)
  const dLng = radians(to.lng - from.lng)
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(radians(from.lat)) * Math.cos(radians(to.lat)) * Math.sin(dLng / 2) ** 2
  return 6371 * 2 * Math.asin(Math.sqrt(a))
}

const collator = new Intl.Collator('hu')

/** A big cut on one item must not outrank a smaller one on everything. */
const discountRank = ({ partialDiscount, percent }: IndexedPlace) => (partialDiscount ? 0 : (percent ?? -1))

/** Places that can't be ranked (no percentage, no coordinates) go last, then by name. */
export function sortPlaces(places: readonly IndexedPlace[], sort: Sort, origin: Coords | null): IndexedPlace[] {
  const byName = (a: IndexedPlace, b: IndexedPlace) => collator.compare(a.name, b.name)
  switch (sort) {
    case 'name':
      return places.toSorted(byName)
    case 'discount':
      return places.toSorted((a, b) => discountRank(b) - discountRank(a) || byName(a, b))
    case 'distance': {
      if (!origin) return places.toSorted(byName)
      const distance = (place: IndexedPlace) => (place.coords ? distanceKm(origin, place.coords) : Infinity)
      return places.toSorted((a, b) => distance(a) - distance(b) || byName(a, b))
    }
    default: {
      const _exhaustive: never = sort
      return _exhaustive
    }
  }
}
