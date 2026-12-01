import { CATEGORY_FAMILY, FAMILIES, type Family, slug, type Sort } from './places.ts'

/** The part of the app's state that a shared link carries. */
export type LinkState = {
  query: string
  families: ReadonlySet<Family>
  /** Null is the app's own order: nearest first once the position is known, by name before. */
  sort: Sort | null
  selectedId: string | null
}

/** What exists right now; a link may be older than the data and name places that are gone. */
type Known = { placeIds: ReadonlySet<string> }

// Parameter names and values are Hungarian because the people passing these links around are.
const FAMILY_PARAM: Record<Family, string> = {
  food: 'etel',
  shop: 'bolt',
  health: 'egeszseg',
  culture: 'kultura',
  service: 'szolgaltatas',
}

// Links made before the categories were grouped name single ones ("etterem"); those open
// the family the category went into.
const familyOfParam = new Map<string, Family>([
  ...[...CATEGORY_FAMILY].map(([category, family]) => [slug(category), family] as const),
  ...FAMILIES.map((family) => [FAMILY_PARAM[family], family] as const),
])

export function readLink(search: string, known: Known): LinkState {
  const params = new URLSearchParams(search)
  const sort = params.get('rendezes')
  const place = params.get('hely')
  return {
    query: params.get('q') ?? '',
    families: new Set(params.getAll('kategoria').flatMap((value) => familyOfParam.get(value) ?? [])),
    sort: sort === 'nev' ? 'name' : sort === 'kedvezmeny' ? 'discount' : null,
    selectedId: place !== null && known.placeIds.has(place) ? place : null,
  }
}

/** The query string for a state, without the "?"; empty for the default view. */
export function writeLink({ query, families, sort, selectedId }: LinkState): string {
  const params = new URLSearchParams()
  if (query.trim()) params.set('q', query.trim())
  for (const family of FAMILIES) if (families.has(family)) params.append('kategoria', FAMILY_PARAM[family])
  // Distance order depends on where the reader stands, so it is never shared.
  if (sort === 'name') params.set('rendezes', 'nev')
  if (sort === 'discount') params.set('rendezes', 'kedvezmeny')
  if (selectedId) params.set('hely', selectedId)
  return params.toString()
}
