<script setup lang="ts">
import * as maplibregl from 'maplibre-gl'
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'
import 'maplibre-gl/dist/maplibre-gl.css'
import type { MapBounds, Station } from '#shared/types/station'

maplibregl.setWorkerUrl(maplibreWorkerUrl)

export interface HomeMapLocation {
  lat: number
  lng: number
  label?: string
}

const props = withDefaults(
  defineProps<{
    stations: Station[]
    selectedId: number | null
    homeLocation?: HomeMapLocation | null
    hideLocateButton?: boolean
  }>(),
  {
    homeLocation: null,
    hideLocateButton: false,
  },
)

const emit = defineEmits<{
  select: [station: Station]
  boundsChange: [bounds: MapBounds]
}>()

const LONDON_CENTER: [number, number] = [-0.115, 51.512]
const MAP_STYLES = {
  light: 'https://basemaps.cartocdn.com/gl/positron-gl-style/style.json',
  dark: 'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json'
} as const

const colorMode = useColorMode()
const { t } = useI18n()
const styleUrl = computed(() => MAP_STYLES[colorMode.value === 'dark' ? 'dark' : 'light'])
const BIKE_SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="18.5" cy="17.5" r="3.5"/><circle cx="5.5" cy="17.5" r="3.5"/><circle cx="15" cy="5" r="1"/><path d="M12 17.5V14l-3-3 4-3 2 3h2"/></svg>'
const HOME_SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>'

let map: maplibregl.Map | null = null
let popup: maplibregl.Popup | null = null
let homeMarker: maplibregl.Marker | null = null
const markers = new Map<number, maplibregl.Marker>()

function popupHtml(station: Station): string {
  return `<span class="popup-name">${station.name}</span><span class="popup-detail">${t('station.bikes', station.nbBikes)} · ${t('station.docks', station.nbEmptyDocks)}</span>`
}

// fly=false refreshes highlight and popup in place — used when the station
// data reloads so the camera stays exactly where the user left it.
function applySelection(id: number | null, fly = true) {
  if (!map || !popup) return
  for (const [stationId, marker] of markers) {
    marker.getElement().classList.toggle('is-selected', stationId === id)
  }
  const station = props.stations.find(s => s.id === id)
  if (!station) {
    popup.remove()
    return
  }
  if (fly) {
    map.flyTo({ center: [station.long, station.lat], zoom: Math.max(map.getZoom(), 13.5), speed: 1.4 })
  }
  popup.setLngLat([station.long, station.lat]).setHTML(popupHtml(station)).addTo(map)
}

function isStationUnavailable(station: Station): boolean {
  return station.locked || !station.installed || station.nbBikes === 0
}

function syncMarkerStates(stations: Station[]) {
  for (const station of stations) {
    markers.get(station.id)?.getElement().classList.toggle('is-unavailable', isStationUnavailable(station))
  }
}

function rebuildMarkers() {
  if (!map) return
  for (const marker of markers.values()) marker.remove()
  markers.clear()
  for (const station of props.stations) {
    const el = document.createElement('button')
    el.type = 'button'
    el.className = isStationUnavailable(station) ? 'station-pin is-unavailable' : 'station-pin'
    el.setAttribute('aria-label', station.name)
    el.innerHTML = `<span class="station-pin-shape">${BIKE_SVG}</span>`
    el.addEventListener('click', (event) => {
      event.stopPropagation()
      emit('select', station)
    })
    markers.set(station.id, new maplibregl.Marker({ element: el, anchor: 'bottom' }).setLngLat([station.long, station.lat]).addTo(map))
  }
}

function syncHomeMarker(fly = false) {
  if (!map) return
  if (homeMarker) {
    homeMarker.remove()
    homeMarker = null
  }
  const loc = props.homeLocation
  if (!loc) return

  const el = document.createElement('button')
  el.type = 'button'
  el.className = 'home-pin'
  el.setAttribute('aria-label', loc.label ?? t('nearHome.centerHome'))
  el.innerHTML = `<span class="home-pin-shape">${HOME_SVG}</span>`
  el.addEventListener('click', () => {
    map?.flyTo({ center: [loc.lng, loc.lat], zoom: Math.max(map.getZoom(), 15), speed: 1.4 })
  })
  homeMarker = new maplibregl.Marker({ element: el, anchor: 'bottom' })
    .setLngLat([loc.lng, loc.lat])
    .addTo(map)

  if (fly) {
    map.flyTo({ center: [loc.lng, loc.lat], zoom: 15, speed: 1.4 })
  }
}

function flyTo(lng: number, lat: number, zoom = 15) {
  map?.flyTo({ center: [lng, lat], zoom, speed: 1.4 })
}

function flyToLondon(zoom = 15) {
  map?.flyTo({ center: LONDON_CENTER, zoom, speed: 1.4 })
}

function locate() {
  if (!map || !navigator.geolocation) return
  navigator.geolocation.getCurrentPosition((position) => {
    map?.flyTo({ center: [position.coords.longitude, position.coords.latitude], zoom: 15 })
  })
}

function focusStation(id: number) {
  applySelection(id)
}

defineExpose({ locate, flyTo, flyToLondon, focusStation })

// Periodic availability reloads deliver the same ids, so pins are rebuilt
// only when the station set actually changes.
watch(() => props.stations, (stations) => {
  if (stations.length !== markers.size || stations.some(s => !markers.has(s.id))) {
    rebuildMarkers()
  }
  else {
    syncMarkerStates(stations)
  }
  applySelection(props.selectedId, false)
})

watch(() => props.selectedId, id => applySelection(id))

watch(
  () => props.homeLocation,
  (next, prev) => {
    const moved = !!next && (!prev || next.lat !== prev.lat || next.lng !== prev.lng)
    syncHomeMarker(moved)
  },
  { deep: true },
)

watch(styleUrl, (url) => {
  map?.setStyle(url)
})

function onEl(el: Element | ComponentPublicInstance | null) {
  if (el instanceof HTMLElement && !map) {
    initMap(el)
  }
}

function emitBounds() {
  if (!map) return
  const b = map.getBounds()
  emit('boundsChange', { north: b.getNorth(), south: b.getSouth(), east: b.getEast(), west: b.getWest() })
}

function initMap(el: HTMLElement) {
  map = new maplibregl.Map({
    container: el,
    style: styleUrl.value,
    center: LONDON_CENTER,
    zoom: 15,
    attributionControl: { compact: true }
  })
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'bottom-right')
  map.once('load', emitBounds)
  map.on('moveend', emitBounds)
  popup = new maplibregl.Popup({ closeButton: false, offset: 24, maxWidth: '260px', className: 'station-popup' })
  rebuildMarkers()
  syncHomeMarker(!!props.homeLocation)
  applySelection(props.selectedId)
}

onBeforeUnmount(() => {
  homeMarker?.remove()
  homeMarker = null
  map?.remove()
  map = null
})
</script>

<template>
  <div :ref="onEl" class="relative h-full w-full">
    <UButton
      v-if="!hideLocateButton"
      class="absolute right-4 top-4 z-10 shadow-md"
      color="neutral"
      variant="outline"
      icon="i-lucide-locate-fixed"
      @click="locate"
    >
      {{ $t('map.locate') }}
    </UButton>
  </div>
</template>

<style>
.station-pin {
  width: 34px;
  height: 46px;
  padding: 0;
  border: 0;
  background: none;
  cursor: pointer;
}

.station-pin-shape {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  margin: 0 auto;
  border-radius: 50% 50% 50% 0;
  background: #0d9488;
  box-shadow: 0 2px 6px rgb(15 23 42 / 0.35);
  transform: rotate(-45deg);
  transition: background-color 0.15s ease;
}

.station-pin:hover .station-pin-shape {
  background: #0f766e;
}

.station-pin.is-unavailable .station-pin-shape {
  background: #64748b;
}

.station-pin.is-unavailable:hover .station-pin-shape {
  background: #475569;
}

.station-pin.is-selected .station-pin-shape {
  background: #ef4444;
}

.station-pin-shape svg {
  width: 15px;
  height: 15px;
  color: #ffffff;
  transform: rotate(45deg);
}

.home-pin {
  z-index: 5;
  width: 40px;
  height: 52px;
  padding: 0;
  border: 0;
  background: none;
  cursor: pointer;
}

.home-pin-shape {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  margin: 0 auto;
  border: 2.5px solid #ffffff;
  border-radius: 50% 50% 50% 0;
  background: #0f766e;
  box-shadow: 0 4px 12px rgb(15 23 42 / 0.4);
  transform: rotate(-45deg);
  transition: transform 0.15s ease, background-color 0.15s ease;
}

.home-pin:hover .home-pin-shape {
  background: #115e59;
  transform: rotate(-45deg) scale(1.06);
}

.home-pin-shape svg {
  width: 17px;
  height: 17px;
  color: #ffffff;
  transform: rotate(45deg);
}

.station-popup .maplibregl-popup-content {
  padding: 10px 14px;
  border-radius: 10px;
  box-shadow: 0 6px 20px rgb(15 23 42 / 0.18);
}

.station-popup .popup-name {
  display: block;
  font-size: 14px;
  font-weight: 700;
  color: #1e293b;
}

.station-popup .popup-detail {
  font-size: 12px;
  color: #64748b;
}

.station-popup .maplibregl-popup-tip {
  border-top-color: #ffffff;
}

.dark .station-popup .maplibregl-popup-content {
  background: #1e293b;
}

.dark .station-popup .popup-name {
  color: #f1f5f9;
}

.dark .station-popup .popup-detail {
  color: #94a3b8;
}

.dark .station-popup .maplibregl-popup-tip {
  border-top-color: #1e293b;
}
</style>
