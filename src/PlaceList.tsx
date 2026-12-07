import { GlobeSimple, GoogleLogo, NavigationArrow, ShareNetwork } from '@phosphor-icons/react'
import { type Ref, useEffect, useRef, useState } from 'react'
import { FAMILY_STYLE } from './family.tsx'
import { writeLink } from './link.ts'
import type { Coords, Place } from './place.ts'
import { distanceKm, type IndexedPlace } from './places.ts'

const oneDecimal = new Intl.NumberFormat('hu', { maximumFractionDigits: 1 })

function formatDistance(km: number): string {
  return km < 1 ? `${Math.round(km * 100) * 10} m` : `${oneDecimal.format(km)} km`
}

const actionShape = 'flex h-10 items-center gap-1.5 rounded-full pr-4 pl-3 text-sm font-semibold transition-colors'
// Actions sit on a selected row, which is already 'raised'.
const actionClass = `${actionShape} bg-surface hover:bg-line active:bg-line`
const primaryActionClass = `${actionShape} bg-ink text-surface`

/** Shares a link that opens the app on this place, whatever the sharer had filtered. */
function ShareButton({ place }: { place: IndexedPlace }) {
  const [copied, setCopied] = useState(false)

  async function share() {
    const link = writeLink({ query: '', families: new Set(), sort: null, selectedId: place.id })
    const url = new URL(`?${link}`, location.href).href
    // Phones get their share sheet; with a mouse, copying the link is the useful thing.
    // Decided before the try: React Compiler can't yet compile a condition inside one.
    const shareSheet = typeof navigator.share === 'function' && matchMedia('(pointer: coarse)').matches
    try {
      if (shareSheet) {
        await navigator.share({ title: place.name, url })
      } else {
        await navigator.clipboard.writeText(url)
        setCopied(true)
      }
    } catch {
      // Closing the share sheet rejects, and so does a refused clipboard; neither needs a message.
    }
  }

  return (
    <button type="button" className={actionClass} onClick={share}>
      <ShareNetwork aria-hidden="true" className="size-4" />
      {/* As wide as the longer label from the start, so the confirmation doesn't widen the
          button and push it onto a new line, which would move the list below. */}
      <span className="grid justify-items-center *:col-start-1 *:row-start-1">
        <span aria-hidden="true" className="invisible">
          Link másolva
        </span>
        <span aria-live="polite">{copied ? 'Link másolva' : 'Megosztás'}</span>
      </span>
    </button>
  )
}

function PlaceDetails({ place }: { place: IndexedPlace }) {
  const { name, address, coords, web, discount, percent } = place
  // The row already shows a plain "10%"; anything longer needs spelling out.
  const discountNote = discount && discount !== `${percent}%` ? discount : undefined
  return (
    <div className="px-3.5 pb-3.5">
      {discountNote && (
        <p className="text-sm">
          <span className="font-medium">Kedvezmény:</span> {discountNote}
        </p>
      )}
      {place.description && <p className="mt-1 text-sm text-muted">{place.description}</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        {coords && (
          <a
            className={primaryActionClass}
            href={`https://www.google.com/maps/dir/?api=1&destination=${coords.lat},${coords.lng}`}
            target="_blank"
            rel="noreferrer"
          >
            <NavigationArrow aria-hidden="true" weight="fill" className="size-4" />
            Útvonal
          </a>
        )}
        {/* Google's page for the place has what the source lacks: opening hours, photos, reviews
            and a number to call. */}
        <a
          className={actionClass}
          href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([name, address].filter(Boolean).join(', '))}`}
          target="_blank"
          rel="noreferrer"
          aria-label="Megnyitás a Google Térképen"
        >
          <GoogleLogo aria-hidden="true" weight="bold" className="size-4" />
          Térkép
        </a>
        {web && (
          <a
            className={actionClass}
            href={/^https?:\/\//.test(web) ? web : `http://${web}`}
            target="_blank"
            rel="noreferrer"
          >
            <GlobeSimple aria-hidden="true" className="size-4" />
            Honlap
          </a>
        )}
        <ShareButton place={place} />
      </div>
    </div>
  )
}

/** Said of a place the list can't vouch for: the weekly refresh adds places nobody has checked yet. */
const STATUS_NOTE = { new: 'új, még nem ellenőrzött', unsure: 'lehet, hogy bezárt' } satisfies Record<
  NonNullable<Place['status']>,
  string
>

type RowProps = {
  ref?: Ref<HTMLLIElement>
  place: IndexedPlace
  selected: boolean
  onSelect: (id: string | null) => void
  origin: Coords | null
}

/** Its own component so React Compiler can skip the rows that didn't change. */
function PlaceRow({ ref, place, selected, onSelect, origin }: RowProps) {
  const { Icon, text, tint } = FAMILY_STYLE[place.family]
  const street = place.address?.replace(/^\d{4,5}\.?\s+Budapest,?\s*/, '')
  const distance = origin && place.coords ? formatDistance(distanceKm(origin, place.coords)) : undefined
  return (
    <li ref={ref} className={`rounded-2xl ${selected ? 'bg-raised' : ''}`}>
      {/* A heading, so a screen reader can jump from place to place. */}
      <h3>
        <button
          type="button"
          aria-expanded={selected}
          className="flex w-full items-center gap-3 rounded-2xl px-3.5 py-2.5 text-left transition-colors hover:bg-raised active:bg-raised"
          onClick={() => onSelect(selected ? null : place.id)}
        >
          <span className={`flex size-10 shrink-0 items-center justify-center rounded-xl ${tint}`}>
            <Icon aria-hidden="true" weight="fill" className={`size-5.5 ${text}`} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block font-semibold leading-snug">{place.name}</span>
            <span className="block truncate text-sm text-muted">
              {[place.category, street].filter(Boolean).join(', ') || place.service}
            </span>
            {place.status && <span className="block text-xs text-muted">{STATUS_NOTE[place.status]}</span>}
          </span>
          {/* Which places take the card is the point; the size of the discount comes second. */}
          <span className="flex shrink-0 flex-col items-end gap-0.5 tabular-nums">
            {(place.partialDiscount || place.percent !== null) && (
              <span className={place.partialDiscount ? 'text-xs text-muted' : 'text-sm font-semibold'}>
                {place.partialDiscount ? 'részleges' : `${place.percent}%`}
                <span className="sr-only"> kedvezmény</span>
              </span>
            )}
            {distance && <span className="text-xs text-muted">{distance}</span>}
          </span>
        </button>
      </h3>
      {selected && <PlaceDetails place={place} />}
    </li>
  )
}

type Props = {
  places: readonly IndexedPlace[]
  selectedId: string | null
  onSelect: (id: string | null) => void
  /** The user's position, when known; adds a distance to each row. */
  origin: Coords | null
  onClearFilters: () => void
}

export function PlaceList({ places, selectedId, onSelect, origin, onClearFilters }: Props) {
  const selectedRef = useRef<HTMLLIElement>(null)

  // A place picked on the map, or opened from a link, may be far down the list. On first
  // render it jumps there: a smooth scroll started during page load gets cut short.
  // 'auto' jumps because no CSS here sets scroll-behavior; older browsers may not accept 'instant'.
  const firstRender = useRef(true)
  useEffect(() => {
    selectedRef.current?.scrollIntoView({ block: 'start', behavior: firstRender.current ? 'auto' : 'smooth' })
    firstRender.current = false
  }, [selectedId])

  if (places.length === 0) {
    return (
      <div className="px-5 py-10 text-center">
        <p className="font-semibold">Nincs ilyen elfogadóhely</p>
        <p className="mt-1 text-sm text-muted">Próbálj más keresőszót, vagy töröld a szűrőket.</p>
        <button
          type="button"
          className={`${actionShape} mx-auto mt-4 bg-raised pl-4 hover:bg-line active:bg-line`}
          onClick={onClearFilters}
        >
          Szűrők törlése
        </button>
      </div>
    )
  }

  return (
    <ul className="px-1.5">
      {places.map((place) => {
        const selected = place.id === selectedId
        return (
          <PlaceRow
            key={place.id}
            ref={selected ? selectedRef : undefined}
            place={place}
            selected={selected}
            onSelect={onSelect}
            origin={origin}
          />
        )
      })}
    </ul>
  )
}
