import { useEffect, useRef } from 'react'
import type { Coords } from './place.ts'
import { distanceKm, type IndexedPlace } from './places.ts'

const oneDecimal = new Intl.NumberFormat('hu', { maximumFractionDigits: 1 })

function formatDistance(km: number): string {
  return km < 1 ? `${Math.round(km * 100) * 10} m` : `${oneDecimal.format(km)} km`
}

const actionClass =
  'rounded-full border border-line px-3.5 py-2 text-sm font-medium transition-colors hover:bg-raised active:bg-raised'

function PlaceDetails({ place }: { place: IndexedPlace }) {
  const { coords, phone, web, email, discount, percent } = place
  // The stamp already shows a plain "10%"; anything longer needs spelling out.
  const discountNote = discount && discount !== `${percent}%` ? discount : undefined
  return (
    <div className="px-4 pb-4">
      {discountNote && (
        <p className="text-sm">
          <span className="font-medium">Kedvezmény:</span> {discountNote}
        </p>
      )}
      {place.description && <p className="mt-1 text-sm text-muted">{place.description}</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        {coords && (
          <a
            className={`${actionClass} border-accent bg-accent text-on-accent hover:bg-accent active:bg-accent`}
            href={`https://www.google.com/maps/dir/?api=1&destination=${coords.lat},${coords.lng}`}
            target="_blank"
            rel="noreferrer"
          >
            Útvonal
          </a>
        )}
        {phone && (
          // Some entries add an extension after a slash; dial the main number.
          <a className={actionClass} href={`tel:${phone.split('/')[0].replace(/[^\d+]/g, '')}`}>
            Hívás
          </a>
        )}
        {web && (
          <a
            className={actionClass}
            href={/^https?:\/\//.test(web) ? web : `http://${web}`}
            target="_blank"
            rel="noreferrer"
          >
            Honlap
          </a>
        )}
        {email && (
          <a className={actionClass} href={`mailto:${email}`}>
            E-mail
          </a>
        )}
      </div>
    </div>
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

  // A place picked on the map may be far down the list.
  useEffect(() => {
    selectedRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' })
  }, [selectedId])

  if (places.length === 0) {
    return (
      <div className="px-4 py-10 text-center">
        <p className="font-medium">Nincs ilyen elfogadóhely</p>
        <p className="mt-1 text-sm text-muted">Próbálj más keresőszót, vagy töröld a szűrőket.</p>
        <button type="button" className={`${actionClass} mt-4`} onClick={onClearFilters}>
          Szűrők törlése
        </button>
      </div>
    )
  }

  return (
    <ul className="divide-y divide-line">
      {places.map((place) => {
        const selected = place.id === selectedId
        const street = place.address?.replace(/^\d{4,5}\.?\s+Budapest,?\s*/, '')
        const distance = origin && place.coords ? formatDistance(distanceKm(origin, place.coords)) : undefined
        return (
          <li key={place.id} ref={selected ? selectedRef : undefined} className={selected ? 'bg-raised' : undefined}>
            <button
              type="button"
              aria-expanded={selected}
              className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-raised active:bg-raised"
              onClick={() => onSelect(selected ? null : place.id)}
            >
              <span className="min-w-0 flex-1">
                <span className="block font-medium leading-snug">{place.name}</span>
                <span className="block truncate text-sm text-muted">
                  {[street, distance].filter(Boolean).join(' · ') || place.service}
                </span>
              </span>
              {place.percent !== null && (
                <span className="shrink-0 text-xl font-semibold tabular-nums text-accent">{place.percent}%</span>
              )}
            </button>
            {selected && <PlaceDetails place={place} />}
          </li>
        )
      })}
    </ul>
  )
}
