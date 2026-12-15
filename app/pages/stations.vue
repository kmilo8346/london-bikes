<script setup lang="ts">
import { haversineMeters } from '#shared/distance'
import type { Place } from '#shared/types/place'
import type { MapBounds, Station, StationsEnvelope } from '#shared/types/station'
import type { PlaceFormPayload } from '~/components/PlaceFormModal.vue'
import type { HomeMapLocation } from '~/components/StationsMap.client.vue'

definePageMeta({
  layout: 'private',
  middleware: 'auth'
})

type ViewMode = 'near-home' | 'explore'
type SheetSnap = 'peek' | 'half' | 'full'

interface StationListItem {
  station: Station
  distanceMeters: number | null
}

const NEAR_HOME_LIMIT = 30

// Fallback stations used when the local DB has not synced the TfL feed yet.
const MOCK_STATIONS: Station[] = [
  { id: 1, name: 'River Street, Clerkenwell', lat: 51.5292, long: -0.1099, installed: true, locked: false, temporary: false, nbBikes: 7, nbStandardBikes: 5, nbEBikes: 2, nbEmptyDocks: 8, nbDocks: 19 },
  { id: 2, name: 'Clerkenwell Road, Clerkenwell', lat: 51.5226, long: -0.1049, installed: true, locked: false, temporary: false, nbBikes: 4, nbStandardBikes: 3, nbEBikes: 1, nbEmptyDocks: 12, nbDocks: 18 },
  { id: 3, name: 'Farringdon Lane, Clerkenwell', lat: 51.5236, long: -0.1056, installed: true, locked: false, temporary: false, nbBikes: 10, nbStandardBikes: 8, nbEBikes: 2, nbEmptyDocks: 4, nbDocks: 16 },
  { id: 4, name: 'Hatton Wall, Holborn', lat: 51.5214, long: -0.1088, installed: true, locked: false, temporary: false, nbBikes: 6, nbStandardBikes: 4, nbEBikes: 2, nbEmptyDocks: 11, nbDocks: 18 },
  { id: 5, name: 'Red Lion Street, Holborn', lat: 51.5193, long: -0.1165, installed: true, locked: false, temporary: false, nbBikes: 9, nbStandardBikes: 6, nbEBikes: 3, nbEmptyDocks: 7, nbDocks: 16 },
  { id: 6, name: 'Bloomsbury Square, Bloomsbury', lat: 51.5189, long: -0.1232, installed: true, locked: false, temporary: false, nbBikes: 5, nbStandardBikes: 4, nbEBikes: 1, nbEmptyDocks: 14, nbDocks: 20 },
  { id: 7, name: 'Guilford Street, Bloomsbury', lat: 51.5232, long: -0.1194, installed: true, locked: false, temporary: false, nbBikes: 11, nbStandardBikes: 7, nbEBikes: 4, nbEmptyDocks: 6, nbDocks: 18 },
  { id: 8, name: 'Tavistock Place, Bloomsbury', lat: 51.5261, long: -0.1248, installed: true, locked: false, temporary: false, nbBikes: 8, nbStandardBikes: 6, nbEBikes: 2, nbEmptyDocks: 9, nbDocks: 19 },
  { id: 9, name: 'St. John Street, Finsbury', lat: 51.5268, long: -0.1043, installed: true, locked: false, temporary: false, nbBikes: 3, nbStandardBikes: 2, nbEBikes: 1, nbEmptyDocks: 15, nbDocks: 18 },
  { id: 10, name: 'Finsbury Square, Moorgate', lat: 51.5215, long: -0.0856, installed: true, locked: false, temporary: false, nbBikes: 12, nbStandardBikes: 9, nbEBikes: 3, nbEmptyDocks: 10, nbDocks: 24 },
  { id: 11, name: 'Camden High Street, Camden Town', lat: 51.5389, long: -0.1426, installed: true, locked: false, temporary: false, nbBikes: 7, nbStandardBikes: 5, nbEBikes: 2, nbEmptyDocks: 11, nbDocks: 20 },
  { id: 12, name: 'Chalk Farm Road, Camden Town', lat: 51.5427, long: -0.1489, installed: true, locked: false, temporary: false, nbBikes: 5, nbStandardBikes: 3, nbEBikes: 2, nbEmptyDocks: 13, nbDocks: 18 }
]

const search = ref('')
const loading = ref(true)
const usingMockStations = ref(false)
const stations = ref<Station[]>([])
const selectedId = ref<number | null>(null)
const bounds = ref<MapBounds | null>(null)

// Frontend-only mockup state (no backend persistence yet).
const home = ref<Place | null>(null)
const viewMode = ref<ViewMode>('near-home')
const homeModalOpen = ref(false)

const mapRef = useTemplateRef<{ locate: () => void; flyTo: (lng: number, lat: number, zoom?: number) => void }>('mapRef')
const desktopListRef = useTemplateRef<HTMLElement>('desktopListRef')
const mobileListRef = useTemplateRef<HTMLElement>('mobileListRef')

// Mobile bottom sheet state & touch/pointer drag handling.
const sheetSnap = ref<SheetSnap>('half')
const dragStartY = ref<number | null>(null)
const dragDeltaY = ref(0)

const sheetHeightClass = computed(() => {
  if (sheetSnap.value === 'peek') return 'h-[118px]'
  if (sheetSnap.value === 'full') return 'h-[82%]'
  return 'h-[46%]'
})

async function loadStations() {
  loading.value = true
  try {
    const res = await $fetch<StationsEnvelope>('/api/stations')
    if (res.data.length > 0) {
      stations.value = res.data
      usingMockStations.value = false
    } else {
      stations.value = MOCK_STATIONS
      usingMockStations.value = true
    }
  } catch {
    stations.value = MOCK_STATIONS
    usingMockStations.value = true
  } finally {
    loading.value = false
  }
}

async function refreshStations() {
  try {
    const res = await $fetch<StationsEnvelope>('/api/stations')
    if (res.data.length > 0) {
      if (usingMockStations.value) {
        selectedId.value = null
        clearPendingScroll()
      }
      stations.value = res.data
      usingMockStations.value = false
    }
  } catch {
    // Keep last known availability on transient refresh errors.
  }
}

let timer: ReturnType<typeof setInterval> | undefined
onMounted(() => {
  loadStations()
  timer = setInterval(refreshStations, 60_000)
})
onBeforeUnmount(() => clearInterval(timer))

const isSearching = computed(() => search.value.trim().length > 0)
const isNearHomeActive = computed(() => home.value !== null && viewMode.value === 'near-home')

const homeMapLocation = computed<HomeMapLocation | null>(() => {
  if (!home.value) return null
  return {
    lat: home.value.lat,
    lng: home.value.lng,
    label: home.value.name
  }
})

const listItems = computed<StationListItem[]>(() => {
  const query = search.value.trim().toLowerCase()

  if (isNearHomeActive.value && home.value) {
    const { lat, lng } = home.value
    const filtered = query
      ? stations.value.filter(s => s.name.toLowerCase().includes(query))
      : stations.value

    const withDistance = filtered
      .map(station => ({
        station,
        distanceMeters: haversineMeters(lat, lng, station.lat, station.long)
      }))
      .sort((a, b) => a.distanceMeters - b.distanceMeters)

    if (query) return withDistance
    const top = withDistance.slice(0, NEAR_HOME_LIMIT)
    if (selectedId.value !== null && !top.some(item => item.station.id === selectedId.value)) {
      const selected = withDistance.find(item => item.station.id === selectedId.value)
      if (selected) top.push(selected)
    }
    return top
  }

  if (query) {
    return stations.value
      .filter(s => s.name.toLowerCase().includes(query))
      .map(station => ({ station, distanceMeters: null }))
  }

  const b = bounds.value
  const visible = b
    ? stations.value.filter(s => s.lat >= b.south && s.lat <= b.north && s.long >= b.west && s.long <= b.east)
    : stations.value

  return visible.map(station => ({ station, distanceMeters: null }))
})

const listSectionLabel = computed(() => {
  if (isSearching.value) return 'explorer.results'
  if (isNearHomeActive.value) return 'nearHome.nearest'
  return 'explorer.inThisArea'
})

function openHomeModal() {
  homeModalOpen.value = true
}

function handleSaveHome(payload: PlaceFormPayload) {
  home.value = {
    id: home.value?.id ?? 'mock-home',
    ...payload,
    isHome: true
  }
  viewMode.value = 'near-home'
  selectedId.value = null
  sheetSnap.value = 'half'
  homeModalOpen.value = false
}

function setViewMode(mode: ViewMode) {
  viewMode.value = mode
  if (mode === 'near-home' && home.value) {
    mapRef.value?.flyTo(home.value.lng, home.value.lat, 15)
  }
}

function centerOnHome() {
  if (!home.value) return
  mapRef.value?.flyTo(home.value.lng, home.value.lat, 15)
}

let pendingScrollStationId: number | null = null
let pendingScrollTimer: ReturnType<typeof setTimeout> | undefined
let ignoreNextBoundsChange = false
let ignoreBoundsTimer: ReturnType<typeof setTimeout> | undefined

function clearPendingScroll() {
  pendingScrollStationId = null
  if (pendingScrollTimer) {
    clearTimeout(pendingScrollTimer)
    pendingScrollTimer = undefined
  }
}

function clearIgnoreBounds() {
  ignoreNextBoundsChange = false
  if (ignoreBoundsTimer) {
    clearTimeout(ignoreBoundsTimer)
    ignoreBoundsTimer = undefined
  }
}

onBeforeUnmount(() => {
  clearPendingScroll()
  clearIgnoreBounds()
})

function onBoundsChange(nextBounds: MapBounds) {
  if (ignoreNextBoundsChange) {
    clearIgnoreBounds()
    return
  }
  bounds.value = nextBounds
}

function scrollStationToTop(stationId: number) {
  const containers = [desktopListRef.value, mobileListRef.value]
  for (const container of containers) {
    if (!container || container.offsetParent === null) continue
    const card = container.querySelector<HTMLElement>(`[data-station-id="${stationId}"]`)
    if (!card) continue
    const containerRect = container.getBoundingClientRect()
    const cardRect = card.getBoundingClientRect()
    const topPadding = Number.parseFloat(getComputedStyle(container).paddingTop) || 0
    const targetTop = container.scrollTop + (cardRect.top - containerRect.top) - topPadding
    container.scrollTo({ top: Math.max(0, targetTop), behavior: 'smooth' })
  }
}

function onSelectFromList(station: Station) {
  clearPendingScroll()
  clearIgnoreBounds()
  if (!isSearching.value && !isNearHomeActive.value) {
    ignoreNextBoundsChange = true
    ignoreBoundsTimer = setTimeout(() => {
      ignoreNextBoundsChange = false
    }, 1500)
  }
  selectedId.value = station.id
  if (sheetSnap.value === 'full') {
    sheetSnap.value = 'half'
  }
}

function onSelectFromMap(station: Station) {
  clearIgnoreBounds()
  selectedId.value = station.id
  if (sheetSnap.value === 'peek') {
    sheetSnap.value = 'half'
  }
  clearPendingScroll()
  pendingScrollStationId = station.id
  pendingScrollTimer = setTimeout(() => {
    pendingScrollStationId = null
  }, 1500)
  nextTick(() => {
    scrollStationToTop(station.id)
  })
}

watch(bounds, () => {
  if (pendingScrollStationId === null) return
  const targetId = pendingScrollStationId
  nextTick(() => {
    scrollStationToTop(targetId)
  })
})

function onMobileSearchFocus() {
  if (sheetSnap.value === 'peek') {
    sheetSnap.value = 'half'
  }
}

watch(search, (value) => {
  if (value.trim().length > 0 && sheetSnap.value === 'peek') {
    sheetSnap.value = 'half'
  }
})

function toggleSheetSnap() {
  if (sheetSnap.value === 'peek') {
    sheetSnap.value = 'half'
  } else if (sheetSnap.value === 'half') {
    sheetSnap.value = 'full'
  } else {
    sheetSnap.value = 'peek'
  }
}

function onSheetPointerDown(event: PointerEvent) {
  dragStartY.value = event.clientY
  dragDeltaY.value = 0
  ;(event.currentTarget as HTMLElement | null)?.setPointerCapture?.(event.pointerId)
}

function onSheetPointerMove(event: PointerEvent) {
  if (dragStartY.value === null) return
  dragDeltaY.value = event.clientY - dragStartY.value
}

function onSheetPointerUp() {
  if (dragStartY.value === null) return
  const delta = dragDeltaY.value
  dragStartY.value = null
  dragDeltaY.value = 0

  if (Math.abs(delta) < 10) {
    toggleSheetSnap()
    return
  }

  if (delta < -35) {
    sheetSnap.value = sheetSnap.value === 'peek' ? 'half' : 'full'
  } else if (delta > 35) {
    sheetSnap.value = sheetSnap.value === 'full' ? 'half' : 'peek'
  }
}
</script>

<template>
  <div class="relative flex min-h-0 flex-1 flex-col overflow-hidden bg-default md:flex-row">
    <!-- Desktop left sidebar -->
    <aside class="hidden shrink-0 flex-col border-r border-default bg-default md:flex md:w-[360px] lg:w-[390px]">
      <div class="border-b border-default px-5 pb-3.5 pt-5">
        <div class="flex items-baseline justify-between gap-2">
          <h1 class="text-xl font-extrabold text-highlighted">
            {{ isNearHomeActive ? $t('nearHome.title') : $t('explorer.title') }}
          </h1>
          <UButton
            v-if="home"
            variant="link"
            color="primary"
            size="xs"
            class="shrink-0 p-0 font-bold underline"
            @click="openHomeModal"
          >
            {{ $t('nearHome.changeHome') }}
          </UButton>
        </div>

        <button
          v-if="home && isNearHomeActive"
          type="button"
          class="mt-1 flex max-w-full items-center gap-1.5 text-left text-sm text-muted transition-colors hover:text-highlighted"
          @click="centerOnHome"
        >
          <UIcon name="i-lucide-home" class="size-3.5 shrink-0 text-primary" />
          <span class="truncate">{{ home.address }}</span>
        </button>

        <!-- Home setup CTA when home is not configured -->
        <div
          v-if="!home"
          class="mt-3.5 rounded-xl border border-primary/25 bg-primary/5 p-3.5"
        >
          <div class="flex items-start gap-2.5">
            <span class="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-primary">
              <UIcon name="i-lucide-home" class="size-4" />
            </span>
            <div class="min-w-0 flex-1">
              <p class="text-sm font-bold text-highlighted">
                {{ $t('nearHome.setupBannerTitle') }}
              </p>
              <p class="mt-0.5 text-xs text-muted">
                {{ $t('nearHome.setupBannerHint') }}
              </p>
            </div>
          </div>
          <UButton
            block
            size="sm"
            color="primary"
            icon="i-lucide-home"
            class="mt-3"
            @click="openHomeModal"
          >
            {{ $t('nearHome.setup') }}
          </UButton>
        </div>

        <!-- Mode toggle when home is configured -->
        <div
          v-else
          role="tablist"
          class="mt-3.5 grid grid-cols-2 gap-1 rounded-lg bg-elevated p-1"
        >
          <button
            type="button"
            role="tab"
            :aria-selected="viewMode === 'near-home'"
            class="flex items-center justify-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs transition-all"
            :class="viewMode === 'near-home'
              ? 'bg-default font-bold text-highlighted shadow-xs'
              : 'font-semibold text-muted hover:text-highlighted'"
            @click="setViewMode('near-home')"
          >
            <UIcon name="i-lucide-home" class="size-3.5 shrink-0" :class="viewMode === 'near-home' ? 'text-primary' : ''" />
            {{ $t('nearHome.modeNearHome') }}
          </button>
          <button
            type="button"
            role="tab"
            :aria-selected="viewMode === 'explore'"
            class="flex items-center justify-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs transition-all"
            :class="viewMode === 'explore'
              ? 'bg-default font-bold text-highlighted shadow-xs'
              : 'font-semibold text-muted hover:text-highlighted'"
            @click="setViewMode('explore')"
          >
            <UIcon name="i-lucide-map" class="size-3.5 shrink-0" :class="viewMode === 'explore' ? 'text-primary' : ''" />
            {{ $t('nearHome.modeExplore') }}
          </button>
        </div>

        <UInput
          v-model="search"
          icon="i-lucide-search"
          :placeholder="$t('explorer.searchPlaceholder')"
          class="mt-3 w-full"
        >
          <template v-if="isSearching" #trailing>
            <UButton
              variant="ghost"
              color="neutral"
              size="xs"
              icon="i-lucide-x"
              :aria-label="$t('nearHome.clearSearch')"
              @click="search = ''"
            />
          </template>
        </UInput>

        <div class="mt-3.5 flex items-center justify-between">
          <span class="text-sm text-muted">
            {{ $t(listSectionLabel) }}
          </span>
          <span class="rounded-full bg-success/10 px-2.5 py-0.5 text-xs font-semibold text-success">
            {{ listItems.length }}
          </span>
        </div>
      </div>

      <div ref="desktopListRef" class="flex-1 space-y-3 overflow-y-auto px-5 pb-4 pt-3">
        <template v-if="loading">
          <StationCardSkeleton v-for="i in 5" :key="i" />
        </template>
        <template v-else>
          <StationCard
            v-for="item in listItems"
            :key="item.station.id"
            :data-station-id="item.station.id"
            :station="item.station"
            :distance-meters="item.distanceMeters"
            :selected="item.station.id === selectedId"
            @select="onSelectFromList(item.station)"
          />
          <AppEmpty
            v-if="listItems.length === 0"
            :icon="isSearching ? 'i-lucide-search-x' : 'i-lucide-map'"
            :title="$t('explorer.empty')"
            :message="isSearching ? $t('explorer.emptySearchHint') : $t('explorer.emptyAreaHint')"
          >
            <UButton v-if="isSearching" variant="link" color="neutral" @click="search = ''">
              {{ $t('explorer.clearSearch') }}
            </UButton>
          </AppEmpty>
        </template>
      </div>

      <div class="border-t border-default px-5 py-3">
        <p class="text-xs italic text-dimmed">
          {{ usingMockStations ? $t('nearHome.illustrativeData') : $t('explorer.availabilityNote') }}
        </p>
      </div>
    </aside>

    <!-- Map container (full-bleed on mobile, right column on desktop) -->
    <div class="relative min-h-0 min-w-0 flex-1">
      <StationsMap
        ref="mapRef"
        :stations="stations"
        :selected-id="selectedId"
        :home-location="homeMapLocation"
        hide-locate-button
        class="h-full w-full"
        @select="onSelectFromMap"
        @bounds-change="onBoundsChange"
      />

      <!-- Desktop locate button -->
      <UButton
        class="absolute right-4 top-4 z-10 hidden shadow-md md:inline-flex"
        color="neutral"
        variant="outline"
        icon="i-lucide-locate-fixed"
        @click="mapRef?.locate()"
      >
        {{ $t('map.locate') }}
      </UButton>

      <!-- Mobile floating search + quick action chips -->
      <div class="pointer-events-none absolute inset-x-3 top-3 z-20 flex flex-col gap-2 md:hidden">
        <div class="pointer-events-auto rounded-xl bg-default/95 p-1 shadow-lg ring-1 ring-default backdrop-blur-sm">
          <UInput
            v-model="search"
            icon="i-lucide-search"
            :placeholder="$t('explorer.searchPlaceholder')"
            variant="none"
            size="md"
            class="w-full"
            @focus="onMobileSearchFocus"
          >
            <template v-if="isSearching" #trailing>
              <UButton
                variant="ghost"
                color="neutral"
                size="xs"
                icon="i-lucide-x"
                :aria-label="$t('nearHome.clearSearch')"
                @click="search = ''"
              />
            </template>
          </UInput>
        </div>

        <div class="pointer-events-auto flex items-center gap-2">
          <UButton
            v-if="!home"
            size="sm"
            color="primary"
            variant="outline"
            icon="i-lucide-home"
            class="rounded-full bg-default/95 px-3.5 shadow-md backdrop-blur-sm"
            @click="openHomeModal"
          >
            {{ $t('nearHome.setup') }}
          </UButton>

          <template v-else>
            <div
              role="tablist"
              class="inline-flex items-center gap-0.5 rounded-full bg-default/95 p-0.5 shadow-md ring-1 ring-default backdrop-blur-sm"
            >
              <button
                type="button"
                role="tab"
                :aria-selected="viewMode === 'near-home'"
                class="flex items-center gap-1 rounded-full px-3 py-1.5 text-xs transition-colors"
                :class="viewMode === 'near-home'
                  ? 'bg-primary/15 font-bold text-primary ring-1 ring-inset ring-primary/35'
                  : 'font-semibold text-muted hover:text-highlighted'"
                @click="setViewMode('near-home')"
              >
                <UIcon name="i-lucide-home" class="size-3.5 shrink-0" />
                {{ $t('nearHome.modeNearHome') }}
              </button>
              <button
                type="button"
                role="tab"
                :aria-selected="viewMode === 'explore'"
                class="flex items-center gap-1 rounded-full px-3 py-1.5 text-xs transition-colors"
                :class="viewMode === 'explore'
                  ? 'bg-primary/15 font-bold text-primary ring-1 ring-inset ring-primary/35'
                  : 'font-semibold text-muted hover:text-highlighted'"
                @click="setViewMode('explore')"
              >
                <UIcon name="i-lucide-map" class="size-3.5 shrink-0" />
                {{ $t('nearHome.modeExplore') }}
              </button>
            </div>

            <UButton
              size="sm"
              color="neutral"
              variant="outline"
              icon="i-lucide-pencil"
              class="rounded-full bg-default/95 shadow-md backdrop-blur-sm"
              :aria-label="$t('nearHome.changeHome')"
              @click="openHomeModal"
            />
          </template>

          <UButton
            size="sm"
            color="neutral"
            variant="outline"
            icon="i-lucide-locate-fixed"
            class="ml-auto rounded-full bg-default/95 shadow-md backdrop-blur-sm"
            :aria-label="$t('map.locate')"
            @click="mapRef?.locate()"
          />
        </div>
      </div>

      <!-- Loading overlay -->
      <div v-if="loading" class="absolute inset-0 z-10 grid place-items-center bg-default/50">
        <AppLoading :label="$t('explorer.loading')" />
      </div>

      <!-- Mobile non-blocking bottom sheet -->
      <section
        class="absolute inset-x-0 bottom-0 z-20 flex flex-col rounded-t-2xl border-t border-default bg-default shadow-[0_-8px_24px_rgb(15_23_42/0.14)] transition-[height] duration-200 ease-out md:hidden"
        :class="sheetHeightClass"
        :aria-label="isNearHomeActive ? $t('nearHome.title') : $t('explorer.title')"
      >
        <!-- Drag handle & sheet header -->
        <div
          class="shrink-0 touch-none select-none border-b border-default px-4 pb-3 pt-2"
          @pointerdown="onSheetPointerDown"
          @pointermove="onSheetPointerMove"
          @pointerup="onSheetPointerUp"
          @pointercancel="onSheetPointerUp"
        >
          <div class="mx-auto mb-2.5 h-1.5 w-10 rounded-full bg-accented" />
          <div class="flex items-center justify-between gap-2">
            <div class="min-w-0 flex-1">
              <div class="flex items-center gap-2">
                <h2 class="truncate text-base font-extrabold text-highlighted">
                  {{ isNearHomeActive ? $t('nearHome.title') : $t('explorer.title') }}
                </h2>
                <span class="shrink-0 rounded-full bg-success/10 px-2 py-0.5 text-xs font-semibold text-success">
                  {{ listItems.length }}
                </span>
              </div>
              <p v-if="home && isNearHomeActive" class="mt-0.5 truncate text-xs text-muted">
                {{ home.address }}
              </p>
              <p v-else class="mt-0.5 text-xs text-muted">
                {{ $t(listSectionLabel) }}
              </p>
            </div>

            <UButton
              variant="ghost"
              color="neutral"
              size="xs"
              :icon="sheetSnap === 'full' ? 'i-lucide-chevron-down' : 'i-lucide-chevron-up'"
              :aria-label="sheetSnap === 'full' ? $t('nearHome.collapseList') : $t('nearHome.expandList')"
              @pointerdown.stop
              @click.stop="toggleSheetSnap"
            />
          </div>
        </div>

        <!-- Scrollable station cards inside the bottom sheet -->
        <div ref="mobileListRef" class="flex-1 space-y-2.5 overflow-y-auto px-4 pb-5 pt-3">
          <template v-if="loading">
            <StationCardSkeleton v-for="i in 3" :key="i" />
          </template>
          <template v-else>
            <StationCard
              v-for="item in listItems"
              :key="item.station.id"
              :data-station-id="item.station.id"
              :station="item.station"
              :distance-meters="item.distanceMeters"
              :selected="item.station.id === selectedId"
              @select="onSelectFromList(item.station)"
            />
            <AppEmpty
              v-if="listItems.length === 0"
              :icon="isSearching ? 'i-lucide-search-x' : 'i-lucide-map'"
              :title="$t('explorer.empty')"
              :message="isSearching ? $t('explorer.emptySearchHint') : $t('explorer.emptyAreaHint')"
            >
              <UButton v-if="isSearching" variant="link" color="neutral" @click="search = ''">
                {{ $t('explorer.clearSearch') }}
              </UButton>
            </AppEmpty>
          </template>
          <p class="pt-1 text-center text-xs italic text-dimmed">
            {{ usingMockStations ? $t('nearHome.illustrativeData') : $t('explorer.availabilityNote') }}
          </p>
        </div>
      </section>
    </div>

    <!-- Home configuration modal (reused from Mis lugares, isHome implicit) -->
    <PlaceFormModal
      v-model:open="homeModalOpen"
      :place="home"
      home-only
      @save="handleSaveHome"
    />
  </div>
</template>
