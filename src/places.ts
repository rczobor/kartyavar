import type { Coords, Place } from './place.ts'

/** A place plus what the UI derives from it once, at load. */
export type IndexedPlace = Place & {
  /** Largest percentage named in the discount text, for sorting and map pins. */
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

/** "10%" → 10, "5-24%" → 24, "10% a napijegyek árából." → 10, no percentage → null. */
export function discountPercent(discount: string | undefined): number | null {
  const percents = [...(discount ?? '').matchAll(/(\d+(?:[.,]\d+)?)\s*%/g)].map(([, number]) =>
    Number(number.replace(',', '.')),
  )
  return percents.length ? Math.max(...percents) : null
}

export function indexPlace(place: Place): IndexedPlace {
  const { name, service, address, description, categories } = place
  return {
    ...place,
    percent: discountPercent(place.discount),
    searchText: fold([name, service, address, description, ...categories].filter(Boolean).join(' ')),
  }
}

/** Every word of the query must appear somewhere in the place; categories are OR-ed. */
export function filterPlaces(
  places: readonly IndexedPlace[],
  { query, categories }: { query: string; categories: ReadonlySet<string> },
): IndexedPlace[] {
  const words = fold(query).split(/\s+/).filter(Boolean)
  return places.filter(
    (place) =>
      words.every((word) => place.searchText.includes(word)) &&
      (categories.size === 0 || place.categories.some((category) => categories.has(category))),
  )
}

export function distanceKm(from: Coords, to: Coords): number {
  const radians = (degrees: number) => (degrees * Math.PI) / 180
  const dLat = radians(to.lat - from.lat)
  const dLng = radians(to.lng - from.lng)
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(radians(from.lat)) * Math.cos(radians(to.lat)) * Math.sin(dLng / 2) ** 2
  return 6371 * 2 * Math.asin(Math.sqrt(a))
}

const collator = new Intl.Collator('hu')

/** Places that can't be ranked (no percentage, no coordinates) go last, then by name. */
export function sortPlaces(places: readonly IndexedPlace[], sort: Sort, origin: Coords | null): IndexedPlace[] {
  const byName = (a: IndexedPlace, b: IndexedPlace) => collator.compare(a.name, b.name)
  switch (sort) {
    case 'name':
      return places.toSorted(byName)
    case 'discount':
      return places.toSorted((a, b) => (b.percent ?? -1) - (a.percent ?? -1) || byName(a, b))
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
