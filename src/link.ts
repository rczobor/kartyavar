import { slug, type Sort } from './places.ts'

/** The part of the app's state that a shared link carries. */
export type LinkState = {
  query: string
  categories: ReadonlySet<string>
  sort: Sort
  selectedId: string | null
}

/** What exists right now; a link may be older than the data and name things that are gone. */
type Known = { categories: readonly string[]; placeIds: ReadonlySet<string> }

// Parameter names are Hungarian because the people passing these links around are.
export function readLink(search: string, known: Known): LinkState {
  const params = new URLSearchParams(search)
  const wanted = new Set(params.getAll('kategoria'))
  const place = params.get('hely')
  return {
    query: params.get('q') ?? '',
    categories: new Set(known.categories.filter((label) => wanted.has(slug(label)))),
    sort: params.get('rendezes') === 'nev' ? 'name' : 'discount',
    selectedId: place !== null && known.placeIds.has(place) ? place : null,
  }
}

/** The query string for a state, without the "?"; empty for the default view. */
export function writeLink({ query, categories, sort, selectedId }: LinkState): string {
  const params = new URLSearchParams()
  if (query.trim()) params.set('q', query.trim())
  for (const label of [...categories].sort()) params.append('kategoria', slug(label))
  // Distance order depends on where the reader stands, so it is never shared.
  if (sort === 'name') params.set('rendezes', 'nev')
  if (selectedId) params.set('hely', selectedId)
  return params.toString()
}
