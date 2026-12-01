import 'mapbox-gl/dist/mapbox-gl.css'
import type { Map as MapboxMap, SymbolLayerSpecification } from 'mapbox-gl'
import { useEffect, useMemo, useRef, useState } from 'react'
import MapGL, { GeolocateControl, Layer, type MapRef, NavigationControl, Source } from 'react-map-gl/mapbox'
import type { Coords } from './place.ts'
import type { IndexedPlace } from './places.ts'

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
    style: 'mapbox://styles/mapbox/light-v11',
    pin: '#16211c',
    onPin: '#ffffff',
    ring: '#ffffff',
    accent: '#0f6e56',
    onAccent: '#ffffff',
    building: '#e8e8e8',
  },
  dark: {
    style: 'mapbox://styles/mapbox/dark-v11',
    pin: '#e8efe9',
    onPin: '#141a17',
    ring: '#141a17',
    accent: '#5dcaa5',
    onAccent: '#04342c',
    building: '#383838',
  },
}
type ThemeName = keyof typeof THEMES
const THEME_NAMES: ThemeName[] = ['light', 'dark']

const PLACE_LAYERS = ['dots', 'pills']
const pillId = (theme: ThemeName, selected: boolean) => `pill-${theme}${selected ? '-selected' : ''}`

const PILL = { width: 24, height: 20, radius: 9, border: 1.5, scale: 2 }

/** A rounded rectangle whose middle stretches to fit the label ("5%" or "100%"). */
function pillImage(fill: string, ring: string): ImageData | null {
  const { width, height, radius, border, scale } = PILL
  const canvas = document.createElement('canvas')
  canvas.width = width * scale
  canvas.height = height * scale
  const context = canvas.getContext('2d')
  if (!context) return null
  context.scale(scale, scale)
  context.fillStyle = ring
  context.beginPath()
  context.roundRect(0, 0, width, height, radius)
  context.fill()
  context.fillStyle = fill
  context.beginPath()
  context.roundRect(border, border, width - 2 * border, height - 2 * border, radius - border)
  context.fill()
  return context.getImageData(0, 0, canvas.width, canvas.height)
}

// A style swap (light ↔ dark) drops added images, so this runs again after each one.
function addPillImages(map: MapboxMap) {
  const { width, height, radius, scale } = PILL
  for (const theme of THEME_NAMES) {
    for (const selected of [false, true]) {
      const id = pillId(theme, selected)
      if (map.hasImage(id)) continue
      const image = pillImage(selected ? THEMES[theme].accent : THEMES[theme].pin, THEMES[theme].ring)
      if (!image) continue
      map.addImage(id, image, {
        pixelRatio: scale,
        stretchX: [[radius * scale, (width - radius) * scale]],
        stretchY: [[radius * scale, (height - radius) * scale]],
        content: [7 * scale, 3 * scale, (width - 7) * scale, (height - 3) * scale],
      })
    }
  }
}

type Props = {
  places: readonly IndexedPlace[]
  selected: IndexedPlace | undefined
  onSelect: (id: string | null) => void
  onLocate: (coords: Coords) => void
  dark: boolean
  /** Shows zoom buttons; phones pinch instead. */
  zoomButtons: boolean
  /** Pixels of the map hidden under the search bar and the list sheet. */
  topInset: number
  bottomInset: number
}

export function MapView({ places, selected, onSelect, onLocate, dark, zoomButtons, topInset, bottomInset }: Props) {
  const mapRef = useRef<MapRef>(null)
  const [imagesReady, setImagesReady] = useState(false)
  const [hovering, setHovering] = useState(false)
  const themeName: ThemeName = dark ? 'dark' : 'light'
  const theme = THEMES[themeName]

  const data = useMemo(
    () => ({
      type: 'FeatureCollection' as const,
      features: places.flatMap((place) =>
        place.coords
          ? [
              {
                type: 'Feature' as const,
                geometry: { type: 'Point' as const, coordinates: [place.coords.lng, place.coords.lat] },
                properties: {
                  id: place.id,
                  label: place.percent === null ? '' : `${place.percent}%`,
                  percent: place.percent ?? 0,
                },
              },
            ]
          : [],
      ),
    }),
    [places],
  )

  // Bring the selected place into the part of the map that isn't covered.
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    if (!selected?.coords) {
      map.easeTo({ pitch: 0, duration: 600 })
      return
    }
    map.easeTo({
      center: [selected.coords.lng, selected.coords.lat],
      zoom: Math.max(map.getZoom(), 15.5),
      pitch: SELECTED_PITCH,
      padding: { top: topInset, bottom: bottomInset, left: 0, right: 0 },
      duration: 600,
    })
  }, [selected, topInset, bottomInset])

  if (!TOKEN) {
    return (
      <div className="flex h-full items-center justify-center bg-raised p-8 text-center text-muted">
        A térképhez Mapbox token kell: VITE_MAPBOX_TOKEN a .env.local fájlban.
      </div>
    )
  }

  const selectedId = selected?.id ?? ''
  const pillLayout: NonNullable<SymbolLayerSpecification['layout']> = {
    'text-field': ['get', 'label'],
    'text-font': ['DIN Pro Medium', 'Arial Unicode MS Regular'],
    'icon-text-fit': 'both',
  }

  return (
    <MapGL
      ref={mapRef}
      mapboxAccessToken={TOKEN}
      mapStyle={theme.style}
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
        addPillImages(target)
        target.on('style.load', () => addPillImages(target))
        target.on('styleimagemissing', () => addPillImages(target))
        setImagesReady(true)
      }}
      onClick={({ target, point }) => {
        // A finger-sized box around the tap, so small dots are still easy to hit.
        const reach = 14
        const layers = PLACE_LAYERS.filter((layer) => target.getLayer(layer))
        const [hit] = target.queryRenderedFeatures(
          [
            [point.x - reach, point.y - reach],
            [point.x + reach, point.y + reach],
          ],
          { layers },
        )
        const id: unknown = hit?.properties?.id
        onSelect(typeof id === 'string' ? id : null)
      }}
    >
      <GeolocateControl
        position="top-right"
        positionOptions={{ enableHighAccuracy: true }}
        trackUserLocation
        onGeolocate={({ coords }) => onLocate({ lat: coords.latitude, lng: coords.longitude })}
      />
      {zoomButtons && <NavigationControl position="top-right" showCompass={false} />}

      {/* Quiet blocks from the heights already in the map data. They sit under the street
          names and fade in with the style's own flat buildings. */}
      <Layer
        id="buildings-3d"
        type="fill-extrusion"
        source="composite"
        source-layer="building"
        beforeId="road-label-simple"
        minzoom={15}
        filter={['==', ['get', 'extrude'], 'true']}
        paint={{
          'fill-extrusion-color': theme.building,
          'fill-extrusion-height': ['get', 'height'],
          'fill-extrusion-base': ['get', 'min_height'],
          'fill-extrusion-opacity': ['interpolate', ['linear'], ['zoom'], 15, 0, 16, 0.6],
        }}
      />

      <Source id="places" type="geojson" data={data}>
        {/* Every place is a dot; a discount pill sits on top wherever there is room,
            biggest discounts first. Zooming in reveals the rest. */}
        <Layer
          id="dots"
          type="circle"
          paint={{
            'circle-radius': 5,
            'circle-color': theme.pin,
            'circle-stroke-width': 1.5,
            'circle-stroke-color': theme.ring,
          }}
        />
        {imagesReady && (
          <Layer
            id="pills"
            type="symbol"
            filter={['!=', ['get', 'label'], '']}
            layout={{
              ...pillLayout,
              'icon-image': pillId(themeName, false),
              'text-size': 12,
              'symbol-sort-key': ['-', 0, ['get', 'percent']],
            }}
            paint={{ 'text-color': theme.onPin }}
          />
        )}
        <Layer
          id="selected-dot"
          type="circle"
          filter={['==', ['get', 'id'], selectedId]}
          paint={{
            'circle-radius': 8,
            'circle-color': theme.accent,
            'circle-stroke-width': 2,
            'circle-stroke-color': theme.ring,
          }}
        />
        {imagesReady && (
          <Layer
            id="selected-pill"
            type="symbol"
            filter={['all', ['==', ['get', 'id'], selectedId], ['!=', ['get', 'label'], '']]}
            layout={{
              ...pillLayout,
              'icon-image': pillId(themeName, true),
              'text-size': 14,
              'icon-allow-overlap': true,
              'text-allow-overlap': true,
            }}
            paint={{ 'text-color': theme.onAccent }}
          />
        )}
      </Source>
    </MapGL>
  )
}
