<script setup lang="ts">
import type { Place } from '#shared/types/place'
import type { MapBounds, Station, StationsEnvelope } from '#shared/types/station'
import type { PlaceFormPayload } from '~/components/PlaceFormModal.vue'
import type { HomeMapLocation } from '~/components/StationsMap.client.vue'

definePageMeta({
  name: 'stations',
  layout: false,
})

type ViewMode = 'near-home' | 'explore'
type SheetSnap = 'peek' | 'half' | 'full'

const NEAR_HOME_LIMIT = 30
const ERROR_TOAST_DURATION_MS = 5000

const auth = useAuthStore()
const { t } = useI18n()
const toast = useToast()

useHead({
  title: () => t('nav.stations'),
})

const search = ref('')
const loading = ref(true)
const error = ref(false)
const stations = ref<Station[]>([])
const home = ref<Place | null>(null)
const selectedId = ref<number | null>(null)
const bounds = ref<MapBounds | null>(null)

const viewMode = ref<ViewMode>('explore')
const homeModalOpen = ref(false)
const savingHome = ref(false)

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
  error.value = false
  try {
    const res = await $fetch<StationsEnvelope>('/api/stations')
    stations.value = res.data
    home.value = auth.isAuthenticated ? res.home : null
    viewMode.value = home.value ? 'near-home' : 'explore'
  }
  catch {
    error.value = true
  }
  finally {
    loading.value = false
  }
}

// Background availability refresh: keeps selection, map position and scroll.
// A failed poll keeps the last known data — the next tick retries.
async function refreshStations() {
  try {
    const res = await $fetch<StationsEnvelope>('/api/stations')
    stations.value = res.data
    const hadHome = home.value !== null
    home.value = auth.isAuthenticated ? res.home : null
    if (!home.value) {
      viewMode.value = 'explore'
    }
    else if (!hadHome) {
      viewMode.value = 'near-home'
    }
  }
  catch {
    // silent: stale availability is better than blanking the view
  }
}

let timer: ReturnType<typeof setInterval> | undefined
onMounted(() => {
  loadStations()
  timer = setInterval(refreshStations, 60_000)
})
onBeforeUnmount(() => clearInterval(timer))

watch(() => auth.isAuthenticated, (isAuth) => {
  if (!isAuth) {
    home.value = null
    homeModalOpen.value = false
    viewMode.value = 'explore'
  }
  loadStations()
})

const isSearching = computed(() => search.value.trim().length > 0)
const isNearHomeActive = computed(() => auth.isAuthenticated && home.value !== null && viewMode.value === 'near-home')

const homeMapLocation = computed<HomeMapLocation | null>(() => {
  if (!auth.isAuthenticated || !home.value) return null
  return {
    lat: home.value.lat,
    lng: home.value.lng,
    label: home.value.name,
  }
})

// Backend already sorts stations by distanceMeters when home is set.
const listStations = computed<Station[]>(() => {
  const query = search.value.trim().toLowerCase()

  if (isNearHomeActive.value) {
    const filtered = query
      ? stations.value.filter(s => s.name.toLowerCase().includes(query))
      : stations.value

    if (query) return filtered
    const top = filtered.slice(0, NEAR_HOME_LIMIT)
    if (selectedId.value !== null && !top.some(s => s.id === selectedId.value)) {
      const selected = filtered.find(s => s.id === selectedId.value)
      if (selected) top.push(selected)
    }
    return top
  }

  if (query) {
    return stations.value.filter(s => s.name.toLowerCase().includes(query))
  }

  const b = bounds.value
  if (!b) return stations.value
  return stations.value.filter(s => s.lat >= b.south && s.lat <= b.north && s.long >= b.west && s.long <= b.east)
})

const listSectionLabel = computed(() => {
  if (isSearching.value) return 'explorer.results'
  if (isNearHomeActive.value) return 'nearHome.nearest'
  return 'explorer.inThisArea'
})

function openHomeModal() {
  if (!auth.isAuthenticated) return
  homeModalOpen.value = true
}

async function handleSaveHome(payload: PlaceFormPayload) {
  if (!auth.isAuthenticated || savingHome.value) return
  const existingHome = home.value
  savingHome.value = true

  try {
    const saved = existingHome
      ? await $fetch<Place>(`/api/favorites/${existingHome.id}`, {
          method: 'PATCH',
          body: { ...payload, isHome: true },
        })
      : await $fetch<Place>('/api/favorites', {
          method: 'POST',
          body: { ...payload, isHome: true },
        })

    home.value = saved
    homeModalOpen.value = false
    viewMode.value = 'near-home'
    selectedId.value = null
    sheetSnap.value = 'half'

    await refreshStations()
    mapRef.value?.flyTo(saved.lng, saved.lat, 15)
  }
  catch {
    toast.add({
      title: t(existingHome ? 'places.errors.updateFailed' : 'places.errors.createFailed'),
      description: t('places.errors.tryAgainHint'),
      icon: 'i-lucide-circle-alert',
      color: 'error',
      duration: ERROR_TOAST_DURATION_MS,
    })
  }
  finally {
    savingHome.value = false
  }
}

function setViewMode(mode: ViewMode) {
  if (mode === 'near-home' && (!auth.isAuthenticated || !home.value)) return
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
  }
  else if (sheetSnap.value === 'half') {
    sheetSnap.value = 'full'
  }
  else {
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
  }
  else if (delta > 35) {
    sheetSnap.value = sheetSnap.value === 'full' ? 'half' : 'peek'
  }
}
</script>

<template>
  <NuxtLayout :name="auth.isAuthenticated ? 'private' : 'public'">
    <div class="relative flex min-h-0 flex-1 flex-col overflow-hidden bg-default md:flex-row">
      <!-- Desktop left sidebar -->
      <aside class="hidden shrink-0 flex-col border-r border-default bg-default md:flex md:w-[360px] lg:w-[390px]">
        <div class="border-b border-default px-5 pb-3.5 pt-5">
          <div class="flex items-baseline justify-between gap-2">
            <h1 class="text-xl font-extrabold text-highlighted">
              {{ isNearHomeActive ? $t('nearHome.title') : $t('explorer.title') }}
            </h1>
            <UButton
              v-if="auth.isAuthenticated && home"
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
            v-if="auth.isAuthenticated && home && isNearHomeActive"
            type="button"
            class="mt-1 flex max-w-full items-center gap-1.5 text-left text-sm text-muted transition-colors hover:text-highlighted"
            @click="centerOnHome"
          >
            <UIcon name="i-lucide-home" class="size-3.5 shrink-0 text-primary" />
            <span class="truncate">{{ home.address }}</span>
          </button>

          <template v-if="auth.isAuthenticated && !loading && !error">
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
          </template>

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
              {{ listStations.length }}
            </span>
          </div>
        </div>

        <div ref="desktopListRef" class="flex-1 space-y-3 overflow-y-auto px-5 pb-4 pt-3">
          <template v-if="loading">
            <StationCardSkeleton v-for="i in 5" :key="i" />
          </template>
          <AppError
            v-else-if="error"
            :title="$t('explorer.loadError')"
            :message="$t('explorer.loadErrorHint')"
            @retry="loadStations"
          />
          <AppEmpty
            v-else-if="stations.length === 0"
            :title="$t('explorer.emptyTitle')"
            :message="$t('explorer.emptyHint')"
          >
            <UButton
              variant="outline"
              color="neutral"
              icon="i-lucide-refresh-cw"
              @click="loadStations"
            >
              {{ $t('error.retry') }}
            </UButton>
          </AppEmpty>
          <template v-else>
            <StationCard
              v-for="station in listStations"
              :key="station.id"
              :data-station-id="station.id"
              :station="station"
              :show-distance="isNearHomeActive"
              :selected="station.id === selectedId"
              @select="onSelectFromList(station)"
            />
            <AppEmpty
              v-if="listStations.length === 0"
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

        <div class="border-t border-default px-5 py-3.5">
          <UButton
            v-if="!auth.isAuthenticated"
            block
            size="lg"
            color="primary"
            class="mb-2"
            :to="{ path: '/auth', query: { redirect: '/plan' } }"
          >
            {{ $t('explorer.loginCta') }}
          </UButton>
          <p class="text-xs italic text-dimmed">
            {{ $t('explorer.availabilityNote') }}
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
            <template v-if="auth.isAuthenticated && !loading && !error">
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
                    {{ listStations.length }}
                  </span>
                </div>
                <p v-if="auth.isAuthenticated && home && isNearHomeActive" class="mt-0.5 truncate text-xs text-muted">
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
            <AppError
              v-else-if="error"
              :title="$t('explorer.loadError')"
              :message="$t('explorer.loadErrorHint')"
              @retry="loadStations"
            />
            <AppEmpty
              v-else-if="stations.length === 0"
              :title="$t('explorer.emptyTitle')"
              :message="$t('explorer.emptyHint')"
            >
              <UButton
                variant="outline"
                color="neutral"
                icon="i-lucide-refresh-cw"
                @click="loadStations"
              >
                {{ $t('error.retry') }}
              </UButton>
            </AppEmpty>
            <template v-else>
              <StationCard
                v-for="station in listStations"
                :key="station.id"
                :data-station-id="station.id"
                :station="station"
                :show-distance="isNearHomeActive"
                :selected="station.id === selectedId"
                @select="onSelectFromList(station)"
              />
              <AppEmpty
                v-if="listStations.length === 0"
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
              {{ $t('explorer.availabilityNote') }}
            </p>
          </div>
        </section>
      </div>

      <!-- Home configuration modal (authenticated users only) -->
      <PlaceFormModal
        v-if="auth.isAuthenticated"
        v-model:open="homeModalOpen"
        :place="home"
        :saving="savingHome"
        home-only
        @save="handleSaveHome"
      />
    </div>
  </NuxtLayout>
</template>
