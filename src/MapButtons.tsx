import { Gps, GpsFix, GpsSlash, Minus, Plus } from '@phosphor-icons/react'
import { type ComponentProps, useCallback, useSyncExternalStore } from 'react'
import { type MapRef, useMap } from 'react-map-gl/mapbox'

/** Sized for a finger on phones and a mouse on desktop. */
function MapButton({ label, ...props }: ComponentProps<'button'> & { label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className="flex size-12 shrink-0 items-center justify-center rounded-full bg-surface shadow-md transition-colors enabled:not-aria-pressed:hover:bg-raised enabled:not-aria-pressed:active:bg-raised disabled:text-muted/50 aria-pressed:bg-ink aria-pressed:text-surface md:size-10"
      {...props}
    />
  )
}

export type LocateState = 'off' | 'following' | 'blocked'
const LOCATE_ICON = { off: Gps, following: GpsFix, blocked: GpsSlash } satisfies Record<LocateState, unknown>

/**
 * Pressed while the map follows the position; a second tap stops following. It still works
 * while the browser blocks the position: the try fails, and the app then explains why.
 */
export function LocateButton({ state, onClick }: { state: LocateState; onClick: () => void }) {
  const Icon = LOCATE_ICON[state]
  return (
    <MapButton
      label={state === 'blocked' ? 'Saját helyzetem (nincs engedélyezve)' : 'Saját helyzetem'}
      aria-pressed={state === 'following'}
      onClick={onClick}
    >
      <Icon aria-hidden="true" className="size-5.5 md:size-5" />
    </MapButton>
  )
}

/** Reads a value off the map's camera. It re-renders only when that value changes, so
    turning or zooming the map updates the buttons and not the pins. */
function useCamera<T extends number | boolean>(map: MapRef, read: (map: MapRef) => T): T {
  const subscribe = useCallback(
    (onChange: () => void) => {
      map.on('move', onChange)
      return () => {
        map.off('move', onChange)
      }
    },
    [map],
  )
  return useSyncExternalStore(subscribe, () => read(map))
}

function ZoomButtons({ map }: { map: MapRef }) {
  const atMax = useCamera(map, (camera) => camera.getZoom() >= camera.getMaxZoom())
  const atMin = useCamera(map, (camera) => camera.getZoom() <= camera.getMinZoom())
  return (
    <>
      <MapButton label="Nagyítás" disabled={atMax} onClick={() => map.zoomIn()}>
        <Plus aria-hidden="true" className="size-5" />
      </MapButton>
      <MapButton label="Kicsinyítés" disabled={atMin} onClick={() => map.zoomOut()}>
        <Minus aria-hidden="true" className="size-5" />
      </MapButton>
    </>
  )
}

/** The needle points north; a click turns the map north and lays it flat. Hidden while the
    map is already like that. */
function CompassButton({ map }: { map: MapRef }) {
  const bearing = useCamera(map, (camera) => camera.getBearing())
  const pitch = useCamera(map, (camera) => camera.getPitch())
  // Less than half a degree either way doesn't show.
  if (!Math.round(bearing) && !Math.round(pitch)) return null

  return (
    <MapButton
      label="Forgatás és döntés visszaállítása"
      onClick={() => {
        // The button then hides, which would send the keyboard focus back to the page's start.
        map.getCanvas().focus()
        map.resetNorthPitch()
      }}
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        className="size-7 md:size-6"
        style={{ transform: `rotateX(${pitch}deg) rotate(${-bearing}deg)` }}
      >
        <path d="M12 1 16.5 12h-9z" className="fill-ink" />
        <path d="M12 23 7.5 12h9z" className="fill-muted opacity-50" />
      </svg>
    </MapButton>
  )
}

type Props = {
  /** Phones pinch to zoom and have their locate button beside the search bar, so they only
      get the compass. */
  desktop: boolean
  locateState: LocateState
  onLocateClick: () => void
  topInset: number
}

/** The buttons over the map's top right corner. Goes inside the map component. */
export function MapButtons({ desktop, locateState, onLocateClick, topInset }: Props) {
  const { current: map } = useMap()
  if (!map) return null
  return (
    <div
      className="absolute right-3 flex flex-col gap-2 md:mt-3"
      style={{ top: `calc(env(safe-area-inset-top, 0px) + ${topInset}px)` }}
    >
      {desktop && (
        <>
          <LocateButton state={locateState} onClick={onLocateClick} />
          <ZoomButtons map={map} />
        </>
      )}
      {/* Last, so the others stay put when it comes and goes. */}
      <CompassButton map={map} />
    </div>
  )
}
