import 'mapbox-gl/dist/mapbox-gl.css'
import type { ExpressionSpecification, GeolocateControl as MapboxGeolocate, Map as MapboxMap } from 'mapbox-gl'
import { type Ref, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react'
import MapGL, { GeolocateControl, Layer, type MapRef, Source } from 'react-map-gl/mapbox'
import { FAMILY_STYLE } from './family.tsx'
import { type LocateState, MapButtons } from './MapButtons.tsx'
import type { Coords } from './place.ts'
import { FAMILIES, type Family, type IndexedPlace } from './places.ts'
import washDark from './assets/map-wash-dark.webp?inline'
import washLight from './assets/map-wash-light.webp?inline'
import { THEME_NAMES, THEMES, type ThemeName } from './theme.ts'

const TOKEN = import.meta.env.VITE_MAPBOX_TOKEN

// PREVIEW ONLY, to be removed before merge. "?loader=" picks what shows while the map loads:
// "quiet" (pins that pop in once, the default), "blur" (a blurred picture of the map under
// them), "spinner" (a loading chip) or "none". "?slow" holds the map engine back five seconds,
// so the wait is easy to see on a fast connection.
const DEMO = new URLSearchParams(location.search)
const LOADERS = ['quiet', 'blur', 'spinner', 'none'] as const
const LOADER = LOADERS.find((name) => name === DEMO.get('loader')) ?? 'quiet'
const DEMO_SLOW_MAP = DEMO.has('slow')
  ? new Promise<typeof import('mapbox-gl')>((resolve) => setTimeout(() => resolve(import('mapbox-gl')), 5000))
  : undefined

// Castle Hill and Krisztinaváros, where most places are. Fitting the whole district on a
// phone zooms out so far that the pins pile up.
const START_VIEW = { longitude: 19.0345, latitude: 47.4995, zoom: 14 }

// The map lies flat for browsing and leans back while a place is open.
const SELECTED_PITCH = 45

// The places are the only points of interest here, so the basemap keeps its own shops,
// stations and trees out of the way. Its 3D buildings stay, for the tilted view.
const QUIET = {
  theme: 'faded',
  showPointOfInterestLabels: false,
  showTransitLabels: false,
  show3dTrees: false,
}
/** The style tints shopping, school, hospital and industrial areas; here they are all just land. */
const land = (colour: string) => ({
  colorLand: colour,
  colorCommercial: colour,
  colorEducation: colour,
  colorMedical: colour,
  colorIndustrial: colour,
})
/** One colour for every class of road, close to the land's, so the street grid stays quiet. */
const roads = (colour: string) => ({ colorRoads: colour, colorMotorways: colour, colorTrunks: colour })

const BASEMAP = {
  light: {
    ...QUIET,
    lightPreset: 'day',
    ...land('#e8ebe5'),
    ...roads('#fbfcfa'),
    colorBuildings: '#e1e5dd',
    colorGreenspace: '#cfe0c9',
    colorWater: '#bcd6d8',
    colorRoadLabels: '#5f6a62',
  },
  // The night preset dims whatever it is given, so these are lighter than they look on the
  // map. It also picks the brightness of labels itself, so there is no label colour here.
  dark: {
    ...QUIET,
    lightPreset: 'night',
    ...land('#76826c'),
    ...roads('#5f6a60'),
    colorBuildings: '#9aa58f',
    colorGreenspace: '#66a06a',
    colorWater: '#4a8aa3',
  },
}

/** The basemap's whole config: setting it replaces every value it leaves out with the default. */
const basemap = (theme: ThemeName, show3d: boolean) => ({ ...BASEMAP[theme], show3dObjects: show3d })

const PLACE_LAYERS = ['dots', 'badges']
/** Zoom from which badges show their place's name; further out there are too many to read.
    Below the zoom a selection moves to, so picking a place also names its neighbours. Keep
    it a whole number: the map only re-reads a label's text when crossing one. */
const LABEL_ZOOM = 15
const badgeId = (theme: ThemeName, family: Family) => `badge-${theme}-${family}`

// Drawn at four times its size so the selected pin, shown larger, stays sharp on phones.
const BADGE = { radius: 11, ring: 1.75, glyph: 13, scale: 4 }

/** A family's icon on a disc of its colour, with a ring that lifts it off the map. */
function badgeImage(family: Family, theme: ThemeName): ImageData | null {
  const { radius, ring, glyph, scale } = BADGE
  const size = 2 * (radius + ring)
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size * scale
  const context = canvas.getContext('2d')
  if (!context) return null
  const { ring: ringColour, onBadge, families } = THEMES[theme]
  context.scale(scale, scale)
  context.fillStyle = ringColour
  context.beginPath()
  context.arc(size / 2, size / 2, radius + ring, 0, 2 * Math.PI)
  context.fill()
  context.fillStyle = families[family]
  context.beginPath()
  context.arc(size / 2, size / 2, radius, 0, 2 * Math.PI)
  context.fill()
  // Phosphor's filled icons are a single path on a 256-unit square.
  const path = / d="([^"]+)"/.exec(FAMILY_STYLE[family].svg)?.[1]
  if (path) {
    context.translate((size - glyph) / 2, (size - glyph) / 2)
    context.scale(glyph / 256, glyph / 256)
    context.fillStyle = onBadge
    context.fill(new Path2D(path))
  }
  return context.getImageData(0, 0, canvas.width, canvas.height)
}

function addBadgeImages(map: MapboxMap) {
  for (const theme of THEME_NAMES) {
    for (const family of FAMILIES) {
      const id = badgeId(theme, family)
      if (map.hasImage(id)) continue
      const image = badgeImage(family, theme)
      if (image) map.addImage(id, image, { pixelRatio: BADGE.scale })
    }
  }
}

/** Web Mercator as Mapbox lays it out: pixels on a square world, 512 wide at zoom 0. */
function project({ lng, lat }: Coords, zoom: number) {
  const size = 512 * 2 ** zoom
  const sin = Math.sin((lat * Math.PI) / 180)
  return { x: size * (lng / 360 + 0.5), y: size * (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) }
}

type StartView = {
  longitude: number
  latitude: number
  zoom: number
  pitch: number
  padding: { top: number; bottom: number; left: number; right: number }
}

// The blurred picture covers this much of the map at the opening zoom, around its centre.
const WASH = { width: 3200, height: 2000 }

/**
 * Lies under the map until it has drawn itself and fades in over this: the places as the dots
 * the map will draw, each where the map will draw it.
 */
function Arriving({ places, start, dark }: { places: readonly IndexedPlace[]; start: StartView; dark: boolean }) {
  const centre = project({ lng: start.longitude, lat: start.latitude }, start.zoom)
  const dots = places.flatMap((place) => {
    if (!place.coords) return []
    const at = project(place.coords, start.zoom)
    const dot = { id: place.id, family: place.family, x: at.x - centre.x, y: at.y - centre.y }
    // A tilted view moves everything but its centre, so it only gets the place it opened on.
    return start.pitch && (dot.x || dot.y) ? [] : [dot]
  })
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden">
      {/* The middle of the part of the map that the search bar and the sheet leave free,
          which is where the map puts its centre. */}
      <div
        className="absolute left-1/2"
        style={{ top: `calc(50% + ${(start.padding.top - start.padding.bottom) / 2}px)` }}
      >
        {LOADER === 'blur' && !start.pitch && (
          <img
            src={dark ? washDark : washLight}
            alt=""
            className="absolute max-w-none"
            style={{ ...WASH, left: -WASH.width / 2, top: -WASH.height / 2 }}
          />
        )}
        {LOADER === 'spinner' ? (
          <p role="status" className="map-chip">
            <span className="map-spinner" />
            Térkép betöltése…
          </p>
        ) : (
          dots.map(({ id, family, x, y }) => (
            <i
              key={id}
              aria-hidden="true"
              className="map-dot"
              style={{
                left: x,
                top: y,
                background: `var(--${family})`,
                // Nearer the middle first, so they spread outwards.
                animationDelay: `${Math.round(Math.hypot(x, y) / 2)}ms`,
              }}
            />
          ))
        )}
      </div>
    </div>
  )
}

/** What the rest of the app can ask the map to do. */
export type MapHandle = { locate: () => void }

type Props = {
  ref?: Ref<MapHandle>
  places: readonly IndexedPlace[]
  selected: IndexedPlace | undefined
  onSelect: (id: string | null) => void
  onLocate: (coords: Coords) => void
  /** `firstResult` is true when the search had found nothing yet. */
  onLocateError: (refused: boolean, firstResult: boolean) => void
  /** Whether the map is following the user's position; the locate button shows it. */
  onFollowChange: (following: boolean) => void
  dark: boolean
  locateState: LocateState
  desktop: boolean
  /** Whether the desktop side panel takes its share of the width; the map resizes when it changes. */
  panelOpen: boolean
  /** Pixels of the map hidden under the search bar and the list sheet. */
  topInset: number
  bottomInset: number
}

export function MapView({
  ref,
  places,
  selected,
  onSelect,
  onLocate,
  onLocateError,
  onFollowChange,
  dark,
  locateState,
  desktop,
  panelOpen,
  topInset,
  bottomInset,
}: Props) {
  const mapRef = useRef<MapRef>(null)
  const geolocateRef = useRef<MapboxGeolocate>(null)
  // From the start of a search for the position until its first result.
  const awaitingLocation = useRef(false)
  const [loaded, setLoaded] = useState(false)
  // The map stays unseen until it has drawn itself, then fades in over the stand-in pins as one
  // piece. They sit where the opening view puts them, so the first move of the camera shows
  // the map as well. Once it has faded in, they leave the page.
  const [moved, setMoved] = useState(false)
  const [arrived, setArrived] = useState(LOADER === 'none')
  const shown = loaded || moved || LOADER === 'none'
  // The view the map opens on. Kept from the first render, because the map reads it only
  // then and the stand-in pins have to match it.
  const [start] = useState<StartView>(() => ({
    // Opened from a link to one place: start on it.
    ...(selected?.coords
      ? { longitude: selected.coords.lng, latitude: selected.coords.lat, zoom: 16, pitch: SELECTED_PITCH }
      : { ...START_VIEW, pitch: 0 }),
    // Only opening a place changes this, so leave room for a half-open sheet even while it
    // is closed. Otherwise opening it would cover the spot where the user's position shows.
    padding: { top: topInset, bottom: desktop ? 0 : Math.round(window.innerHeight / 2), left: 0, right: 0 },
  }))
  const [hovering, setHovering] = useState(false)
  // Seen from straight above, 3D buildings look like their flat footprints, yet they are
  // megabytes of models that keep a phone busy for seconds. So they load only while the map
  // is tilted, by opening a place or by hand.
  const [pitched, setPitched] = useState(Boolean(selected?.coords))
  const themeName: ThemeName = dark ? 'dark' : 'light'
  const theme = THEMES[themeName]

  const locate = () => geolocateRef.current?.trigger()
  useImperativeHandle(ref, () => ({ locate }), [])

  const data = {
    type: 'FeatureCollection' as const,
    features: places.flatMap((place) =>
      place.coords
        ? [
            {
              type: 'Feature' as const,
              geometry: { type: 'Point' as const, coordinates: [place.coords.lng, place.coords.lat] },
              properties: { id: place.id, name: place.name, family: place.family },
            },
          ]
        : [],
    ),
  }

  // Mapbox only notices the window resizing, not its container. This has to run before the
  // move below, which would otherwise centre a place on the old width. Without the event's
  // type, the locate control takes the resize for a drag and stops following the user.
  useLayoutEffect(() => {
    mapRef.current?.resize({ originalEvent: { type: 'resize' } })
  }, [panelOpen])

  // Bring the selected place into the part of the map that isn't covered. This also runs
  // when the sheet resizes, so it tilts only for a newly selected place: recentring must
  // not undo a tilt the user has since changed by hand. One move does both, because a
  // second would cancel the first.
  const tiltedForId = useRef<string>(undefined)
  useEffect(() => {
    const newlySelected = selected?.id !== tiltedForId.current
    // Recorded even while the map is still loading: a place opened from a link gets its
    // tilt from the opening view.
    tiltedForId.current = selected?.id
    const map = mapRef.current
    if (!map || !selected?.coords) return
    map.easeTo({
      center: [selected.coords.lng, selected.coords.lat],
      zoom: Math.max(map.getZoom(), 15.5),
      ...(newlySelected && { pitch: SELECTED_PITCH }),
      padding: { top: topInset, bottom: bottomInset, left: 0, right: 0 },
      duration: 600,
    })
  }, [selected, topInset, bottomInset])

  // Lie flat again once the place is closed. Any camera move stops the map following the
  // user, so this stays apart from the effect above, which also runs when the sheet
  // resizes, and leaves a map that is already flat alone.
  const tilted = Boolean(selected?.coords)
  useEffect(() => {
    const map = mapRef.current
    if (!tilted && map && map.getPitch() !== 0) map.easeTo({ pitch: 0, duration: 600 })
  }, [tilted])

  // Light and dark are one style with a different time of day, so switching keeps the pins.
  // The map is created with the config of that moment (below); this follows later changes to
  // the theme and the tilt.
  useEffect(() => {
    if (loaded) mapRef.current?.getMap().setConfig('basemap', basemap(themeName, pitched))
  }, [themeName, pitched, loaded])

  if (!TOKEN) {
    return (
      <div className="flex h-full items-center justify-center bg-raised p-8 text-center text-muted">
        A térképhez Mapbox token kell: VITE_MAPBOX_TOKEN a .env.local fájlban.
      </div>
    )
  }

  const selectedId = selected?.id ?? ''
  const familyColour: ExpressionSpecification = [
    'match',
    ['get', 'family'],
    ...FAMILIES.flatMap((family) => [family, theme.families[family]]),
    theme.ink,
  ]
  const badgeIcon: ExpressionSpecification = ['concat', `badge-${themeName}-`, ['get', 'family']]

  return (
    // The colour of the basemap's land, so the map fills in over it instead of flashing in.
    <div
      className={`map relative h-full bg-land ${shown ? '' : 'map-unseen'}`}
      // The fade is the canvas's; buttons on the map have transitions of their own.
      onTransitionEnd={({ target }) => target instanceof HTMLCanvasElement && setArrived(true)}
    >
      {!arrived && <Arriving places={places} start={start} dark={dark} />}
      <MapGL
        ref={mapRef}
        mapLib={DEMO_SLOW_MAP}
        mapboxAccessToken={TOKEN}
        mapStyle="mapbox://styles/mapbox/standard"
        config={{ basemap: basemap(themeName, pitched) }}
        initialViewState={start}
        cursor={hovering ? 'pointer' : undefined}
        interactiveLayerIds={PLACE_LAYERS}
        onMouseEnter={() => setHovering(true)}
        onMouseLeave={() => setHovering(false)}
        onMoveStart={() => setMoved(true)}
        // On as the tilt starts, so the buildings load while the camera is still moving.
        onPitchStart={() => setPitched(true)}
        onPitchEnd={({ target }) => setPitched(target.getPitch() > 0)}
        onLoad={({ target }) => {
          addBadgeImages(target)
          setLoaded(true)
        }}
        onClick={({ target, point }) => {
          const onMap = (layers: string[]) => layers.filter((layer) => target.getLayer(layer))
          // A finger-sized box around the tap, so small dots are still easy to hit.
          const reach = 14
          const [hit] = [
            ...target.queryRenderedFeatures(
              [
                [point.x - reach, point.y - reach],
                [point.x + reach, point.y + reach],
              ],
              { layers: onMap(PLACE_LAYERS) },
            ),
            // Only then the selected place's name, which can cover its neighbours' dots.
            ...target.queryRenderedFeatures(point, { layers: onMap(['selected']) }),
          ]
          const id: unknown = hit?.properties?.id
          onSelect(typeof id === 'string' ? id : null)
        }}
      >
        {/* Finds and follows the position and draws the blue dot. The app's own locate button
            works through it, so its button stays hidden. */}
        <GeolocateControl
          ref={geolocateRef}
          showButton={false}
          // The browser's own, plus a note of each new search. The control's start event can't
          // tell: it also fires when a tap only recentres the map.
          geolocation={{
            // Arguments named, not (...args): that crashes React Compiler 1.0 in this component.
            getCurrentPosition: (success, error, options) =>
              navigator.geolocation.getCurrentPosition(success, error, options),
            clearWatch: (id) => navigator.geolocation.clearWatch(id),
            watchPosition: (...args) => {
              awaitingLocation.current = true
              return navigator.geolocation.watchPosition(...args)
            },
          }}
          positionOptions={{ enableHighAccuracy: true }}
          trackUserLocation
          onGeolocate={({ coords }) => {
            awaitingLocation.current = false
            onLocate({ lat: coords.latitude, lng: coords.longitude })
          }}
          onError={({ code }) => {
            // A refused permission (code 1) switches the control off without its "end" event.
            const refused = code === 1
            if (refused) onFollowChange(false)
            onLocateError(refused, awaitingLocation.current)
            awaitingLocation.current = false
          }}
          onTrackUserLocationStart={() => onFollowChange(true)}
          onTrackUserLocationEnd={() => onFollowChange(false)}
        />
        <MapButtons desktop={desktop} locateState={locateState} onLocateClick={locate} topInset={topInset} />

        <Source id="places" type="geojson" data={data}>
          {/* Every place is a dot in its family's colour; a badge with the family's icon sits on
              top wherever there is room. Zooming in reveals the rest. Emissive strength keeps
              the colours true at night, when the basemap dims everything else. */}
          <Layer
            id="dots"
            type="circle"
            paint={{
              'circle-radius': 4.5,
              'circle-color': familyColour,
              'circle-stroke-width': 1.5,
              'circle-stroke-color': theme.ring,
              'circle-emissive-strength': 1,
            }}
          />
          {loaded && (
            // From street level each badge also carries the place's name, on whichever side has
            // room. A name that would overlap something is dropped and its badge stays. The
            // selected place is left to the layer below, or its name would be drawn twice.
            <Layer
              id="badges"
              type="symbol"
              filter={['!=', ['get', 'id'], selectedId]}
              layout={{
                'icon-image': badgeIcon,
                'icon-padding': 4,
                'text-field': ['step', ['zoom'], '', LABEL_ZOOM, ['get', 'name']],
                'text-optional': true,
                'text-font': ['DIN Pro Medium', 'Arial Unicode MS Regular'],
                'text-size': 12,
                'text-max-width': 8,
                'text-variable-anchor': ['left', 'right', 'top', 'bottom'],
                'text-radial-offset': 1.3,
                'text-justify': 'auto',
              }}
              paint={{ 'text-color': theme.ink, 'text-halo-color': theme.ring, 'text-halo-width': 1.5 }}
            />
          )}
          {loaded && (
            <Layer
              id="selected"
              type="symbol"
              filter={['==', ['get', 'id'], selectedId]}
              layout={{
                'icon-image': badgeIcon,
                'icon-size': 1.6,
                'icon-allow-overlap': true,
                'text-field': ['get', 'name'],
                'text-font': ['DIN Pro Bold', 'Arial Unicode MS Bold'],
                'text-size': 13,
                'text-anchor': 'top',
                'text-offset': [0, 1.7],
                'text-allow-overlap': true,
              }}
              paint={{ 'text-color': theme.ink, 'text-halo-color': theme.ring, 'text-halo-width': 1.5 }}
            />
          )}
        </Source>
      </MapGL>
    </div>
  )
}
