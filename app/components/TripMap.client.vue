<script setup lang="ts">
import * as maplibregl from 'maplibre-gl'
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'
import 'maplibre-gl/dist/maplibre-gl.css'
import type { Station } from '#shared/types/station'
import type { LngLat, TripOption, TripPoint } from '~/utils/trip-planner-mock'

maplibregl.setWorkerUrl(maplibreWorkerUrl)

export type TripEnd = 'origin' | 'destination'

export interface MapPadding {
  top: number
  bottom: number
  left: number
  right: number
}

const props = withDefaults(defineProps<{
  stations: Station[]
  origin: TripPoint | null
  destination: TripPoint | null
  trip: TripOption | null
  picking?: TripEnd | null
  padding?: MapPadding
}>(), {
  picking: null,
  padding: () => ({ top: 60, bottom: 60, left: 60, right: 60 }),
})

const emit = defineEmits<{
  pick: [end: TripEnd, lng: number, lat: number]
  move: [end: TripEnd, lng: number, lat: number]
}>()

const LONDON_CENTER: LngLat = [-0.115, 51.512]
const MAP_STYLES = {
  light: 'https://basemaps.cartocdn.com/gl/positron-gl-style/style.json',
  dark: 'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json',
} as const
const BIKE_SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="18.5" cy="17.5" r="3.5"/><circle cx="5.5" cy="17.5" r="3.5"/><circle cx="15" cy="5" r="1"/><path d="M12 17.5V14l-3-3 4-3 2 3h2"/></svg>'
const HOME_SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>'
const FLAG_SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M4 22V4a1 1 0 0 1 .4-.8A6 6 0 0 1 8 2c3 0 5 2 7.333 2q2 0 3.067-.8A1 1 0 0 1 20 4v10a1 1 0 0 1-.4.8A6 6 0 0 1 16 16c-3 0-5-2-8-2a6 6 0 0 0-4 1.528"/></svg>'
const DOT_SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="12" r="5"/></svg>'

type GeoData = Parameters<maplibregl.GeoJSONSource['setData']>[0]

const colorMode = useColorMode()
const styleUrl = computed(() => MAP_STYLES[colorMode.value === 'dark' ? 'dark' : 'light'])

let map: maplibregl.Map | null = null
const endMarkers: Record<TripEnd, maplibregl.Marker | null> = { origin: null, destination: null }
let stationMarkers: maplibregl.Marker[] = []

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\'': '&#39;' })[c]!)
}

function emptyCollection(): GeoData {
  return { type: 'FeatureCollection', features: [] }
}

function line(coords: LngLat[]) {
  return { type: 'Feature' as const, properties: {}, geometry: { type: 'LineString' as const, coordinates: coords } }
}

function stationsData(): GeoData {
  return {
    type: 'FeatureCollection',
    features: props.stations.map(s => ({
      type: 'Feature' as const,
      properties: {},
      geometry: { type: 'Point' as const, coordinates: [s.long, s.lat] },
    })),
  }
}

function setupLayers() {
  if (!map) return
  if (!map.getSource('stations')) {
    map.addSource('stations', { type: 'geojson', data: stationsData() })
    map.addLayer({
      id: 'stations',
      type: 'circle',
      source: 'stations',
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 11, 2, 15, 5],
        'circle-color': '#0d9488',
        'circle-opacity': 0.45,
        'circle-stroke-color': '#ffffff',
        'circle-stroke-width': 1,
      },
    })
  }
  if (!map.getSource('walk')) {
    map.addSource('walk', { type: 'geojson', data: emptyCollection() })
    map.addLayer({
      id: 'walk',
      type: 'line',
      source: 'walk',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': '#64748b', 'line-width': 4, 'line-dasharray': [0.1, 2] },
    })
  }
  if (!map.getSource('bike')) {
    map.addSource('bike', { type: 'geojson', data: emptyCollection() })
    map.addLayer({
      id: 'bike-casing',
      type: 'line',
      source: 'bike',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': '#ffffff', 'line-width': 9 },
    })
    map.addLayer({
      id: 'bike',
      type: 'line',
      source: 'bike',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': '#0d9488', 'line-width': 5 },
    })
  }
  syncRoute()
}

function syncStations() {
  const source = map?.getSource<maplibregl.GeoJSONSource>('stations')
  source?.setData(stationsData())
}

function syncRoute() {
  if (!map) return
  const trip = props.trip
  map.getSource<maplibregl.GeoJSONSource>('walk')?.setData(trip
    ? { type: 'FeatureCollection', features: [line(trip.walkToPickupPath), line(trip.walkToDestinationPath)] }
    : emptyCollection())
  map.getSource<maplibregl.GeoJSONSource>('bike')?.setData(trip
    ? { type: 'FeatureCollection', features: [line(trip.bikePath)] }
    : emptyCollection())

  for (const m of stationMarkers) m.remove()
  stationMarkers = []
  if (!trip) return
  for (const station of [trip.pickup, trip.dropoff]) {
    const el = document.createElement('div')
    el.className = 'trip-station'
    el.innerHTML = `<span class="trip-station-dot">${BIKE_SVG}</span><span class="trip-label">${escapeHtml(station.name)}</span>`
    stationMarkers.push(new maplibregl.Marker({ element: el, anchor: 'left', offset: [-13, 0] }).setLngLat([station.long, station.lat]).addTo(map))
  }
}

function endIcon(end: TripEnd, point: TripPoint): string {
  if (point.isHome) return HOME_SVG
  return end === 'origin' ? DOT_SVG : FLAG_SVG
}

function syncEnd(end: TripEnd) {
  if (!map) return
  endMarkers[end]?.remove()
  endMarkers[end] = null
  const point = end === 'origin' ? props.origin : props.destination
  if (!point) return
  const el = document.createElement('div')
  el.className = `trip-end trip-end-${end}`
  el.innerHTML = `<span class="trip-end-pin"><span class="trip-end-icon">${endIcon(end, point)}</span></span><span class="trip-label">${escapeHtml(point.label)}</span>`
  const marker = new maplibregl.Marker({ element: el, anchor: 'bottom-left', offset: [-20, 0], draggable: true })
    .setLngLat([point.lng, point.lat])
    .addTo(map)
  marker.on('dragend', () => {
    const { lng, lat } = marker.getLngLat()
    emit('move', end, lng, lat)
  })
  endMarkers[end] = marker
}

function fitView() {
  if (!map) return
  const points: LngLat[] = []
  if (props.origin) points.push([props.origin.lng, props.origin.lat])
  if (props.destination) points.push([props.destination.lng, props.destination.lat])
  if (props.trip) {
    points.push(...props.trip.walkToPickupPath, ...props.trip.bikePath, ...props.trip.walkToDestinationPath)
  }
  if (points.length === 0) return
  if (points.length === 1) {
    map.flyTo({ center: points[0]!, zoom: Math.max(map.getZoom(), 14.5), padding: props.padding, speed: 1.4 })
    return
  }
  // flyTo keeps its padding on the map; fitBounds would add it on top.
  map.setPadding({ top: 0, bottom: 0, left: 0, right: 0 })
  const bounds = points.reduce((b, p) => b.extend(p), new maplibregl.LngLatBounds(points[0]!, points[0]!))
  map.fitBounds(bounds, { padding: props.padding, maxZoom: 16, duration: 800 })
}

function locate() {
  if (!map || !navigator.geolocation) return
  navigator.geolocation.getCurrentPosition((position) => {
    map?.flyTo({ center: [position.coords.longitude, position.coords.latitude], zoom: 15 })
  })
}

defineExpose({ fitView, locate })

watch(() => props.stations, syncStations)
watch(() => props.trip, () => {
  syncRoute()
  fitView()
})
watch(() => props.origin, () => {
  syncEnd('origin')
  if (!props.trip) fitView()
}, { deep: true })
watch(() => props.destination, () => {
  syncEnd('destination')
  if (!props.trip) fitView()
}, { deep: true })
watch(() => props.picking, (picking) => {
  map?.getCanvas().classList.toggle('is-picking', !!picking)
})
watch(styleUrl, url => map?.setStyle(url))

function onEl(el: Element | ComponentPublicInstance | null) {
  if (el instanceof HTMLElement && !map) initMap(el)
}

function initMap(el: HTMLElement) {
  map = new maplibregl.Map({
    container: el,
    style: styleUrl.value,
    center: LONDON_CENTER,
    zoom: 13,
    attributionControl: { compact: true },
  })
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'bottom-right')
  map.on('style.load', setupLayers)
  map.on('click', (e) => {
    if (props.picking) emit('pick', props.picking, e.lngLat.lng, e.lngLat.lat)
  })
  syncEnd('origin')
  syncEnd('destination')
  map.once('load', fitView)
}

onBeforeUnmount(() => {
  map?.remove()
  map = null
})
</script>

<template>
  <div :ref="onEl" class="trip-map relative h-full w-full" />
</template>

<style>
.trip-map canvas.is-picking {
  cursor: crosshair;
}

.trip-label {
  padding: 3px 8px;
  border: 1px solid rgb(15 23 42 / 0.12);
  border-radius: 6px;
  background: #ffffff;
  box-shadow: 0 2px 8px rgb(15 23 42 / 0.18);
  color: #0f172a;
  font-size: 12px;
  font-weight: 800;
  line-height: 1.2;
  white-space: nowrap;
}

.dark .trip-label {
  border-color: rgb(255 255 255 / 0.12);
  background: #1e293b;
  color: #f1f5f9;
}

.trip-end {
  z-index: 3;
  display: flex;
  align-items: flex-end;
  gap: 4px;
  cursor: grab;
}

.trip-end .trip-label {
  margin-bottom: 26px;
}

.trip-end-pin {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 52px;
}

.trip-end-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  margin-bottom: 14px;
  border: 2.5px solid #ffffff;
  border-radius: 50% 50% 50% 0;
  background: #0f766e;
  box-shadow: 0 4px 12px rgb(15 23 42 / 0.4);
  transform: rotate(-45deg);
}

.trip-end-destination .trip-end-icon {
  background: #0f172a;
}

.trip-end-icon svg {
  width: 17px;
  height: 17px;
  color: #ffffff;
  transform: rotate(45deg);
}

.trip-station {
  z-index: 2;
  display: flex;
  align-items: center;
  gap: 4px;
}

.trip-station-dot {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  border: 3px solid #0d9488;
  border-radius: 9999px;
  background: #ffffff;
  box-shadow: 0 2px 6px rgb(15 23 42 / 0.3);
}

.trip-station-dot svg {
  width: 13px;
  height: 13px;
  color: #0f766e;
}
</style>
