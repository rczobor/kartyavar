import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import meta from './data/meta.json'
import placesJson from './data/places.json'
import { readLink, writeLink } from './link.ts'
import { MapView } from './MapView.tsx'
import type { Coords, Place } from './place.ts'
import { PlaceList } from './PlaceList.tsx'
import { filterPlaces, indexPlace, nameMatchesFirst, type Sort, sortPlaces, toStatus } from './places.ts'
import { PEEK_HEIGHT, Sheet, type SheetState } from './Sheet.tsx'

const SOURCE_URL = 'https://keruletkartya.budavar.hu/elfogadohelyek/elfogadohelyek-listaja'
const checkedAt = new Intl.DateTimeFormat('hu', { dateStyle: 'long', timeZone: 'UTC' }).format(
  new Date(meta.checkedAt),
)

// Annotated so the build fails if the scraper's output drifts from the Place type. The
// status is narrowed by hand, because a JSON import types it as any text.
const scraped: Place[] = placesJson.map((place) => ({
  ...place,
  status: toStatus('status' in place ? place.status : undefined),
}))
const allPlaces = scraped.map(indexPlace)

/** Categories that have at least one place, most common first. */
const categoryCounts = new Map<string, number>()
for (const place of allPlaces) {
  for (const category of place.categories) categoryCounts.set(category, (categoryCounts.get(category) ?? 0) + 1)
}
const categories = [...categoryCounts]
  .sort(([a, countA], [b, countB]) => countB - countA || a.localeCompare(b, 'hu'))
  .map(([label]) => label)

const DESKTOP_CATEGORY_COUNT = 7

/** The view the page was opened with, when someone followed a shared link. */
const opened = readLink(location.search, { categories, placeIds: new Set(allPlaces.map((place) => place.id)) })

const SORTS: { value: Sort; label: string }[] = [
  { value: 'discount', label: 'Legnagyobb kedvezmény' },
  { value: 'distance', label: 'Legközelebbi' },
  { value: 'name', label: 'Név szerint' },
]
const isSort = (value: string): value is Sort => SORTS.some((sort) => sort.value === value)

function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const media = matchMedia(query)
      media.addEventListener('change', onChange)
      return () => media.removeEventListener('change', onChange)
    },
    () => matchMedia(query).matches,
  )
}

export default function App() {
  const desktop = useMediaQuery('(width >= 48rem)')
  const dark = useMediaQuery('(prefers-color-scheme: dark)')

  const [query, setQuery] = useState(opened.query)
  const [activeCategories, setActiveCategories] = useState(opened.categories)
  const [sort, setSort] = useState(opened.sort)
  const [selectedId, setSelectedId] = useState(opened.selectedId)
  const [origin, setOrigin] = useState<Coords | null>(null)
  const [locationDenied, setLocationDenied] = useState(false)
  const [sheet, setSheet] = useState<SheetState>('half')
  const [allCategories, setAllCategories] = useState(false)

  const places = useMemo(
    () =>
      nameMatchesFirst(
        sortPlaces(filterPlaces(allPlaces, { query, categories: activeCategories }), sort, origin),
        query,
      ),
    [query, activeCategories, sort, origin],
  )
  // A place hidden by the filters is no longer selected.
  const selected = places.find((place) => place.id === selectedId)

  // Keep the address in step with the view, so copying it shares exactly what is on screen.
  // Delayed because typing would otherwise rewrite it on every key, and Safari limits how
  // often a page may do that.
  const link = writeLink({ query, categories: activeCategories, sort, selectedId: selected?.id ?? null })
  useEffect(() => {
    const timer = setTimeout(() => history.replaceState(null, '', link ? `?${link}` : location.pathname), 300)
    return () => clearTimeout(timer)
  }, [link])

  // Phones scroll the chips sideways; the desktop panel wraps them, so it starts with the
  // commonest few (plus any in use) to leave room for the list.
  const shownCategories =
    desktop && !allCategories
      ? categories.filter((label, index) => index < DESKTOP_CATEGORY_COUNT || activeCategories.has(label))
      : categories

  // How much of the map the search bar and the sheet cover on a phone. At 'full' the map is
  // hidden anyway, so it keeps the 'half' value rather than jumping.
  const topInset = desktop ? 0 : 120
  const bottomInset = desktop ? 0 : sheet === 'peek' ? PEEK_HEIGHT : Math.round(window.innerHeight / 2)

  function select(id: string | null) {
    setSelectedId(id)
    // Half height shows the place's details and leaves its pin visible above.
    if (id) setSheet('half')
  }

  function toggleCategory(label: string) {
    setActiveCategories((current) => {
      const next = new Set(current)
      if (!next.delete(label)) next.add(label)
      return next
    })
  }

  function changeSort(next: Sort) {
    if (next !== 'distance' || origin) return setSort(next)
    // Sorting by distance needs a position first; switch only once there is one.
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setOrigin({ lat: coords.latitude, lng: coords.longitude })
        setLocationDenied(false)
        setSort('distance')
      },
      () => setLocationDenied(true),
    )
  }

  return (
    <div className="relative h-dvh overflow-hidden">
      {/* isolate keeps the map's own z-indexed buttons underneath the panels drawn over it. */}
      <div
        className="absolute inset-0 isolate md:left-[26rem]"
        style={{ '--map-top-inset': `${topInset}px`, '--map-bottom-inset': `${bottomInset}px` }}
      >
        <MapView
          places={places}
          selected={selected}
          onSelect={select}
          onLocate={setOrigin}
          dark={dark}
          zoomButtons={desktop}
          topInset={topInset}
          bottomInset={bottomInset}
        />
      </div>

      {/* Phone: search floats over the map and the list is a pull-up sheet.
          Desktop: both stack in a panel on the left. */}
      <div className="pointer-events-none absolute inset-0 flex flex-col md:pointer-events-auto md:right-auto md:w-[26rem] md:border-r md:border-line md:bg-surface">
        <header className="pointer-events-auto shrink-0 pt-[calc(env(safe-area-inset-top,0px)+0.75rem)] pb-2 md:border-b md:border-line md:pt-4 md:pb-3">
          <h1 className="sr-only px-4 text-lg font-semibold md:not-sr-only md:mb-3 md:px-4">
            Kerületkártya elfogadóhelyek
          </h1>
          <label className="mx-3 flex h-12 items-center gap-2 rounded-full border border-line bg-surface px-4 shadow-md focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/30 md:mx-4 md:shadow-none">
            <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5 shrink-0 fill-none stroke-muted stroke-2">
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" strokeLinecap="round" />
            </svg>
            <span className="sr-only">Keresés</span>
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onFocus={() => setSheet('full')}
              placeholder="Rétes, optika, Fő utca"
              enterKeyHint="search"
              autoCorrect="off"
              className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted"
            />
          </label>
          <div className="no-scrollbar mt-2 flex gap-2 overflow-x-auto px-3 pb-1 md:flex-wrap md:px-4">
            {shownCategories.map((label) => {
              const active = activeCategories.has(label)
              return (
                <button
                  key={label}
                  type="button"
                  aria-pressed={active}
                  onClick={() => toggleCategory(label)}
                  className={`h-9 shrink-0 rounded-full border px-3.5 text-sm font-medium shadow-sm transition-colors first-letter:uppercase md:shadow-none ${
                    active
                      ? 'border-ink bg-ink text-surface'
                      : 'border-line bg-surface hover:bg-raised active:bg-raised'
                  }`}
                >
                  {label}
                </button>
              )
            })}
            {desktop && (
              <button
                type="button"
                aria-expanded={allCategories}
                onClick={() => setAllCategories(!allCategories)}
                className="h-9 shrink-0 rounded-full px-2 text-sm font-medium text-accent hover:underline"
              >
                {allCategories ? 'Kevesebb' : `Mind a ${categories.length} kategória`}
              </button>
            )}
          </div>
        </header>

        <Sheet state={sheet} onStateChange={setSheet} pullUp={!desktop}>
          <div className="flex shrink-0 items-center justify-between gap-3 px-4 pb-2 md:pt-3">
            <p className="text-sm text-muted" aria-live="polite">
              {places.length} hely
            </p>
            <label className="flex items-center gap-2 text-sm">
              <span className="sr-only">Rendezés</span>
              <select
                value={sort}
                onChange={(event) => {
                  if (isSort(event.target.value)) changeSort(event.target.value)
                }}
                className="h-10 rounded-full border border-line bg-surface px-3 text-base"
              >
                {SORTS.map(({ value, label }) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {locationDenied && (
            <p role="status" className="shrink-0 px-4 pb-2 text-sm text-muted">
              A távolság szerinti rendezéshez engedélyezd a helymeghatározást.
            </p>
          )}
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-[env(safe-area-inset-bottom,0px)]">
            <PlaceList
              places={places}
              selectedId={selected?.id ?? null}
              onSelect={select}
              origin={origin}
              onClearFilters={() => {
                setQuery('')
                setActiveCategories(new Set())
              }}
            />
            <p className="border-t border-line px-4 py-4 text-xs text-muted">
              Nem hivatalos oldal. Az adatok forrása a{' '}
              <a className="underline" href={SOURCE_URL} target="_blank" rel="noreferrer">
                Budavári Kerületkártya honlapja
              </a>
              {/* The Hungarian long date already ends in a full stop. */}. Utoljára ellenőrizve:{' '}
              <time dateTime={meta.checkedAt}>{checkedAt}</time>
            </p>
          </div>
        </Sheet>
      </div>
    </div>
  )
}
