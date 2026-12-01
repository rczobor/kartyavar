import 'mapbox-gl/dist/mapbox-gl.css'
import type { ExpressionSpecification, GeolocateControl as MapboxGeolocate, Map as MapboxMap } from 'mapbox-gl'
import { type Ref, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react'
import MapGL, { GeolocateControl, Layer, type MapRef, Source } from 'react-map-gl/mapbox'
import { FAMILY_STYLE } from './family.tsx'
import { type LocateState, MapButtons } from './MapButtons.tsx'
import type { Coords } from './place.ts'
import { FAMILIES, type Family, type IndexedPlace } from './places.ts'

const TOKEN = import.meta.env.VITE_MAPBOX_TOKEN

// Castle Hill and Krisztinaváros, where most places are. Fitting the whole district on a
// phone zooms out so far that the pins pile up.
const START_VIEW = { longitude: 19.0345, latitude: 47.4995, zoom: 14 }

// The map lies flat for browsing and leans back while a place is open, which is when the
// 3D buildings show.
const SELECTED_PITCH = 45

// Map layers can't read CSS variables, so these repeat the colours in index.css.
const THEMES = {
  light: {
    ink: '#1b231e',
    ring: '#fdfdfc',
    onBadge: '#ffffff',
    families: { food: '#c2552d', shop: '#b07a14', health: '#2c7a57', culture: '#5a55a3', service: '#7a4a35' },
  },
  dark: {
    ink: '#e8eee8',
    ring: '#161d19',
    onBadge: '#141b17',
    families: { food: '#ea7a52', shop: '#e6b03c', health: '#57bd8c', culture: '#a39ff0', service: '#c39378' },
  },
} satisfies Record<string, { ink: string; ring: string; onBadge: string; families: Record<Family, string> }>
type ThemeName = keyof typeof THEMES
const THEME_NAMES: ThemeName[] = ['light', 'dark']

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
  const [hovering, setHovering] = useState(false)
  const themeName: ThemeName = dark ? 'dark' : 'light'
  const theme = THEMES[themeName]

  const locate = () => geolocateRef.current?.trigger()
  useImperativeHandle(ref, () => ({ locate }), [])

  const data = useMemo(
    () => ({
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
    }),
    [places],
  )

  // Mapbox only notices the window resizing, not its container. This has to run before the
  // move below, which would otherwise centre a place on the old width. Without the event's
  // type, the locate control takes the resize for a drag and stops following the user.
  useLayoutEffect(() => {
    mapRef.current?.resize({ originalEvent: { type: 'resize' } })
  }, [panelOpen])

  const tilted = Boolean(selected?.coords)

  // Bring the selected place into the part of the map that isn't covered. This also runs
  // when the sheet resizes, so it tilts only for a newly selected place: recentring must
  // not undo a tilt the user has since changed by hand. One move does both, because a
  // second would cancel the first.
  const tiltedForId = useRef<string>(undefined)
  useEffect(() => {
    const newlySelected = selected?.id !== tiltedForId.current
    // Recorded even while the map is still loading: a place opened from a link gets its
    // tilt from the initial view below.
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

  // With no place open, keep the map's centre in the part that isn't covered as the sheet
  // resizes, or the user's position would end up behind it. Closing a place changes no inset,
  // so this leaves the move below alone. The event's type keeps following, as above.
  useEffect(() => {
    const map = mapRef.current
    if (!map || tilted || map.getPadding().bottom === bottomInset) return
    map.easeTo(
      { padding: { top: topInset, bottom: bottomInset, left: 0, right: 0 }, duration: 600 },
      { originalEvent: { type: 'resize' } },
    )
  }, [tilted, topInset, bottomInset])

  // Lie flat again once the place is closed. Any camera move stops the map following the
  // user, so this stays apart from the effect above, which also runs when the sheet
  // resizes, and leaves a map that is already flat alone.
  useEffect(() => {
    const map = mapRef.current
    if (!tilted && map && map.getPitch() !== 0) map.easeTo({ pitch: 0, duration: 600 })
  }, [tilted])

  // Light and dark are one style with a different time of day, so switching keeps the pins.
  // The map is created with the scheme of that moment (below); this follows later changes.
  useEffect(() => {
    if (loaded) mapRef.current?.getMap().setConfig('basemap', BASEMAP[themeName])
  }, [themeName, loaded])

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
    <MapGL
      ref={mapRef}
      mapboxAccessToken={TOKEN}
      mapStyle="mapbox://styles/mapbox/standard"
      config={{ basemap: BASEMAP[themeName] }}
      initialViewState={{
        // Opened from a link to one place: start on it.
        ...(selected?.coords
          ? { longitude: selected.coords.lng, latitude: selected.coords.lat, zoom: 16, pitch: SELECTED_PITCH }
          : START_VIEW),
        padding: { top: topInset, bottom: bottomInset, left: 0, right: 0 },
      }}
      cursor={hovering ? 'pointer' : undefined}
      interactiveLayerIds={PLACE_LAYERS}
      onMouseEnter={() => setHovering(true)}
      onMouseLeave={() => setHovering(false)}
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
          getCurrentPosition: (...args) => navigator.geolocation.getCurrentPosition(...args),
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
  )
}
