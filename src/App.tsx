import { ArrowsDownUp, CaretDown, MagnifyingGlass, SidebarSimple } from '@phosphor-icons/react'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import meta from './data/meta.json'
import placesJson from './data/places.json'
import { FAMILY_STYLE } from './family.tsx'
import { readLink, writeLink } from './link.ts'
import { LocateButton, type LocateState } from './MapButtons.tsx'
import { type MapHandle, MapView } from './MapView.tsx'
import type { Coords, Place } from './place.ts'
import { PlaceList } from './PlaceList.tsx'
import {
  FAMILIES,
  type Family,
  filterPlaces,
  indexPlace,
  nameMatchesFirst,
  type Sort,
  sortPlaces,
  toStatus,
} from './places.ts'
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

/** The view the page was opened with, when someone followed a shared link. */
const opened = readLink(location.search, { placeIds: new Set(allPlaces.map((place) => place.id)) })

// How the phone sheet and the desktop panel were before a refresh. This is kept in the
// browser's history entry, not in storage, so a link opened later in the same tab still
// starts fresh and shows its place.
const saved: { sheet?: unknown; panelOpen?: unknown } | null = history.state
const isSheetState = (value: unknown): value is SheetState =>
  value === 'peek' || value === 'half' || value === 'full'

// One word each: the longest has to fit beside the heading on a phone.
const SORTS: { value: Sort; label: string }[] = [
  { value: 'distance', label: 'Távolság' },
  { value: 'name', label: 'Név' },
  { value: 'discount', label: 'Kedvezmény' },
]
const isSort = (value: string): value is Sort => SORTS.some((sort) => sort.value === value)
// The sort menu's padding and text, which the labels that size it repeat. 16px text on phones,
// or iOS zooms the page when the menu opens.
const SORT_TEXT = 'pr-1 pl-7 text-base font-medium md:pr-5 md:text-sm'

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

/** Read through a subscription, because React Compiler would cache a plain read of it. */
function useWindowHeight(): number {
  return useSyncExternalStore(
    (onChange) => {
      addEventListener('resize', onChange)
      return () => removeEventListener('resize', onChange)
    },
    () => window.innerHeight,
  )
}

export default function App() {
  const desktop = useMediaQuery('(width >= 48rem)')
  const dark = useMediaQuery('(prefers-color-scheme: dark)')
  const windowHeight = useWindowHeight()

  const [query, setQuery] = useState(opened.query)
  const [activeFamilies, setActiveFamilies] = useState(opened.families)
  const [sortChoice, setSortChoice] = useState(opened.sort)
  const [selectedId, setSelectedId] = useState(opened.selectedId)
  const [origin, setOrigin] = useState<Coords | null>(null)
  // Blocked is the browser's setting, which the locate button shows. Failed is the last try,
  // which a message explains.
  const [locationBlocked, setLocationBlocked] = useState(false)
  const [locationFailed, setLocationFailed] = useState(false)
  const [following, setFollowing] = useState(false)
  const [sheet, setSheet] = useState<SheetState>(
    isSheetState(saved?.sheet) ? saved.sheet : opened.selectedId ? 'half' : 'peek',
  )
  // Desktop only, as 'sheet' is for phones. Both are set together, whichever one is showing.
  const [panelOpen, setPanelOpen] = useState(saved?.panelOpen !== false)
  const mapRef = useRef<MapHandle>(null)
  const locateState: LocateState = locationBlocked ? 'blocked' : following ? 'following' : 'off'

  // Shows a block before the first try, and clears it once it is lifted.
  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    // Not in older browsers; there the first failed try shows the block.
    navigator.permissions?.query({ name: 'geolocation' }).then(
      (permission) => {
        if (signal.aborted) return
        const update = () => {
          const blocked = permission.state === 'denied'
          setLocationBlocked(blocked)
          if (!blocked) setLocationFailed(false)
        }
        update()
        permission.addEventListener('change', update, { signal })
      },
      () => {},
    )
    return () => controller.abort()
  }, [])

  // Until the user picks an order: nearest first once their position is known, by name before.
  const sort = sortChoice ?? (origin ? 'distance' : 'name')

  const places = nameMatchesFirst(
    sortPlaces(filterPlaces(allPlaces, { query, families: activeFamilies }), sort, origin),
    query,
  )
  // A place hidden by the filters is no longer selected.
  const selected = places.find((place) => place.id === selectedId)

  // Saved at once, so a refresh right after a change keeps it too.
  useEffect(() => history.replaceState({ sheet, panelOpen }, ''), [sheet, panelOpen])

  // Keep the address in step with the view, so copying it shares exactly what is on screen.
  // Delayed because typing would otherwise rewrite it on every key, and Safari limits how
  // often a page may do that.
  const link = writeLink({ query, families: activeFamilies, sort: sortChoice, selectedId: selected?.id ?? null })
  useEffect(() => {
    const timer = setTimeout(
      () => history.replaceState(history.state, '', link ? `?${link}` : location.pathname),
      300,
    )
    return () => clearTimeout(timer)
  }, [link])

  // How much of the map the search bar and the sheet cover on a phone. At 'full' the map is
  // hidden anyway, so it keeps the 'half' value rather than jumping.
  const topInset = desktop ? 0 : 120
  const bottomInset = desktop ? 0 : sheet === 'peek' ? PEEK_HEIGHT : Math.round(windowHeight / 2)

  function select(id: string | null) {
    setSelectedId(id)
    if (!id) return
    // Half height shows the place's details and leaves its pin visible above.
    setSheet('half')
    setPanelOpen(true)
  }

  function toggleFamily(family: Family) {
    setActiveFamilies((current) => {
      const next = new Set(current)
      if (!next.delete(family)) next.add(family)
      return next
    })
  }

  function located(coords: Coords) {
    setOrigin(coords)
    setLocationBlocked(false)
    setLocationFailed(false)
  }

  function locateFailed(refused: boolean, showHint: boolean) {
    setLocationBlocked(refused)
    setLocationFailed(true)
    if (!showHint) return
    // The hint doesn't fit on the collapsed sheet.
    setSheet((current) => (current === 'peek' ? 'half' : current))
    setPanelOpen(true)
  }

  function changeSort(next: Sort) {
    if (next !== 'distance' || origin) return setSortChoice(next)
    // Sorting by distance needs a position first; switch only once there is one.
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        located({ lat: coords.latitude, lng: coords.longitude })
        setSortChoice('distance')
      },
      ({ code }) => locateFailed(code === 1, true),
    )
  }

  const panelLabel = panelOpen ? 'Oldalsáv elrejtése' : 'Oldalsáv megjelenítése'

  return (
    <main className="relative h-dvh overflow-hidden">
      {/* isolate keeps the map's own z-indexed buttons underneath the panels drawn over it. */}
      <div
        className={`absolute inset-0 isolate ${panelOpen ? 'md:left-[26rem]' : ''}`}
        style={{ '--map-bottom-inset': desktop ? '0px' : `calc(${bottomInset}px + env(safe-area-inset-bottom, 0px))` }}
      >
        <MapView
          ref={mapRef}
          places={places}
          selected={selected}
          onSelect={select}
          onLocate={located}
          // A temporary error can repeat while the map follows the position, so it opens the
          // sheet or the panel only as a search's first result. A refusal ends that, so it
          // always may.
          onLocateError={(refused, firstResult) => locateFailed(refused, refused || firstResult)}
          onFollowChange={setFollowing}
          dark={dark}
          locateState={locateState}
          desktop={desktop}
          panelOpen={panelOpen}
          showLoadingStatus={desktop || sheet !== 'full'}
          topInset={topInset}
          bottomInset={bottomInset}
        />
      </div>

      {/* Sits at the end of the panel's title row, or on the map once the panel is hidden. It
          stays outside the panel so it is one button throughout and keeps the keyboard focus. */}
      <button
        type="button"
        aria-label={panelLabel}
        title={panelLabel}
        onClick={() => setPanelOpen(!panelOpen)}
        className={`absolute top-4 z-10 hidden size-10 items-center justify-center rounded-xl transition-colors md:flex ${
          // Open, its right edge lines up with the search bar's: 1rem in from the panel's border.
          panelOpen
            ? 'left-[calc(26rem-1px-3.5rem)] bg-raised hover:bg-line'
            : 'left-4 bg-surface shadow-md hover:bg-raised'
        }`}
      >
        <SidebarSimple aria-hidden="true" className="size-5.5" />
      </button>

      {/* Phone: search floats over the map and the list is a pull-up sheet.
          Desktop: both stack in a panel on the left. Hidden, it is invisible rather than
          removed, which keeps the list's scroll position but takes it out of the tab order. */}
      <div
        className={`pointer-events-none absolute inset-0 flex flex-col md:pointer-events-auto md:right-auto md:w-[26rem] md:border-r md:border-line md:bg-surface ${
          panelOpen ? '' : 'md:invisible'
        }`}
      >
        <header className="pointer-events-auto shrink-0 pt-[calc(env(safe-area-inset-top,0px)+0.75rem)] pb-2 md:border-b md:border-line md:pt-5 md:pb-3">
          {/* The space on the right is for the button that hides the panel. */}
          <h1 className="sr-only font-display text-xl font-bold tracking-tight md:not-sr-only md:mb-4 md:flex md:items-center md:gap-2.5 md:pr-18 md:pl-5">
            {/* The favicon's castle on the round shape of a map pin. The file follows light and
                dark by itself. */}
            <img src="/mark.svg" alt="" className="size-8 shrink-0" />
            Kerületkártya elfogadóhelyek
          </h1>
          {/* Both float on the map on phones, so they need a shadow there; on desktop the search
              sits in the panel and the locate button moves over to the map's other buttons. */}
          <div className="mx-3 flex gap-2 md:mx-4">
            <label className="flex h-12 min-w-0 flex-1 items-center gap-2.5 rounded-full bg-surface px-4 shadow-md focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ink md:bg-raised md:shadow-none">
              <MagnifyingGlass aria-hidden="true" className="size-5 shrink-0 text-muted" />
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
            {!desktop && <LocateButton state={locateState} onClick={() => mapRef.current?.locate()} />}
          </div>
          <div className="no-scrollbar mt-2.5 flex gap-2 overflow-x-auto px-3 pb-1 md:flex-wrap md:px-4">
            {FAMILIES.map((family) => {
              const { label, Icon, text } = FAMILY_STYLE[family]
              const active = activeFamilies.has(family)
              return (
                <button
                  key={family}
                  type="button"
                  aria-pressed={active}
                  onClick={() => toggleFamily(family)}
                  className={`flex h-9 shrink-0 items-center gap-1.5 rounded-full pr-3.5 pl-3 text-sm font-medium shadow-sm transition-colors md:shadow-none ${
                    active ? 'bg-ink text-surface' : 'bg-surface active:bg-raised md:bg-raised md:hover:bg-line'
                  }`}
                >
                  <Icon aria-hidden="true" weight="fill" className={`size-4 ${active ? '' : text}`} />
                  {label}
                </button>
              )
            })}
          </div>
        </header>

        <Sheet
          state={sheet}
          onStateChange={setSheet}
          pullUp={!desktop}
          header={
            <div className="flex shrink-0 items-center justify-between gap-3 pr-4 pb-3 pl-5 md:pt-3">
              {/* The heading scales with the screen and phones drop the caret, so the two share
                  one line down to a 320px-wide phone. */}
              <h2
                className="font-display text-[clamp(1.125rem,5.6vw,1.5rem)] leading-8 font-bold tracking-tight whitespace-nowrap tabular-nums"
                aria-live="polite"
              >
                {places.length} elfogadóhely
              </h2>
              <label className="relative grid shrink-0 items-center *:col-start-1 *:row-start-1">
                <span className="sr-only">Rendezés</span>
                {/* Every label, unseen, so the menu is as wide as the longest whichever is picked.
                    Sized to its own choice, it would move under the pointer after each pick. */}
                {SORTS.map(({ value, label }) => (
                  <span key={value} aria-hidden="true" className={`invisible h-0 overflow-hidden ${SORT_TEXT}`}>
                    {label}
                  </span>
                ))}
                <select
                  value={sort}
                  onChange={(event) => {
                    if (isSort(event.target.value)) changeSort(event.target.value)
                  }}
                  className={`menu h-10 appearance-none items-center rounded-full border-0 bg-transparent ${SORT_TEXT}`}
                >
                  {SORTS.map(({ value, label }) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
                <ArrowsDownUp aria-hidden="true" className="pointer-events-none absolute left-1.5 size-4 text-muted" />
                <CaretDown
                  aria-hidden="true"
                  weight="bold"
                  className="pointer-events-none absolute right-0 hidden size-3 md:block"
                />
              </label>
            </div>
          }
        >
          {locationFailed && (
            <p role="status" className="shrink-0 px-5 pb-2 text-sm text-muted">
              {locationBlocked
                ? 'A helyzetedhez engedélyezd a helymeghatározást a böngésződben.'
                : 'Most nem sikerült megállapítani a helyzetedet.'}
            </p>
          )}
          {/* relative: the rows' screen-reader-only labels are absolutely positioned, and without
              a positioned scroller they escape it and make the whole page scrollable. */}
          <div className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain md:pb-[env(safe-area-inset-bottom,0px)]">
            <PlaceList
              places={places}
              selectedId={selected?.id ?? null}
              onSelect={select}
              origin={origin}
              onClearFilters={() => {
                setQuery('')
                setActiveFamilies(new Set())
              }}
            />
            <p className="mt-2 border-t border-line px-5 py-4 text-xs text-muted">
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
    </main>
  )
}
