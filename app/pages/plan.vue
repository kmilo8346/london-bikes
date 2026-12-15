<script setup lang="ts">
import type { FavoritesEnvelope, Place } from '#shared/types/place'
import type { Station, StationsEnvelope } from '#shared/types/station'
import type { TripOption, TripPlanResponse, TripPoint } from '#shared/types/trip'
import type { SheetSnap } from '~/components/BottomSheet.vue'
import type { MapPadding, TripEnd } from '~/components/TripMap.client.vue'

definePageMeta({
  layout: 'private',
  middleware: 'auth',
})

const FAVORITES_LIMIT = 50
const STATIONS_REFRESH_MS = 60_000
const DESKTOP_QUERY = '(min-width: 768px)'

const { t } = useI18n()

useHead({
  title: () => t('nav.plan'),
})

const origin = ref<TripPoint | null>(null)
const destination = ref<TripPoint | null>(null)
const favorites = ref<Place[]>([])
const stations = ref<Station[]>([])

const trips = ref<TripOption[]>([])
const selectedTripId = ref<string | null>(null)
const hasSearched = ref(false)
const searching = ref(false)
const searchError = ref<'no_sync_data' | 'same_origin_destination' | 'generic' | null>(null)
const picking = ref<TripEnd | null>(null)
const mobileEditing = ref(true)
const sheetSnap = ref<SheetSnap>('half')

const isDesktop = ref(false)
const containerHeight = ref(0)
const containerRef = useTemplateRef<HTMLElement>('containerRef')
const mapRef = useTemplateRef<{ fitView: () => void, locate: () => void }>('mapRef')

const canSearch = computed(() => !!origin.value && !!destination.value && !searching.value)
const selectedTrip = computed(() => trips.value.find(trip => trip.id === selectedTripId.value) ?? null)
const showResults = computed(() => hasSearched.value && !!origin.value && !!destination.value)
const isMobileCompact = computed(() => showResults.value && !mobileEditing.value)

const mapPadding = computed<MapPadding>(() => {
  if (isDesktop.value) return { top: 80, bottom: 80, left: 80, right: 80 }
  const h = containerHeight.value || 700
  const sheet = !showResults.value ? 0 : sheetSnap.value === 'peek' ? 118 : sheetSnap.value === 'full' ? h * 0.82 : h * 0.46
  return { top: isMobileCompact.value ? 120 : 200, bottom: Math.min(sheet + 30, h - 260), left: 40, right: 70 }
})

let searchAbort: AbortController | null = null

async function runSearch() {
  if (!origin.value || !destination.value) return
  searchAbort?.abort()
  const controller = new AbortController()
  searchAbort = controller

  searching.value = true
  searchError.value = null
  hasSearched.value = true

  const from = origin.value
  const to = destination.value

  try {
    const res = await $fetch<TripPlanResponse>('/api/trips/plan', {
      method: 'POST',
      body: {
        origin: { lat: from.lat, lng: from.lng },
        destination: { lat: to.lat, lng: to.lng },
      },
      signal: controller.signal,
    })
    if (controller.signal.aborted) return
    trips.value = res.data
    selectedTripId.value = res.data[0]?.id ?? null
  }
  catch (err) {
    if (controller.signal.aborted || (err as { name?: string })?.name === 'AbortError') return
    trips.value = []
    selectedTripId.value = null
    const statusCode = (err as { statusCode?: number, response?: { status?: number } })?.statusCode
      ?? (err as { response?: { status?: number } })?.response?.status
    const message = (err as { data?: { message?: string }, statusMessage?: string })?.data?.message
      ?? (err as { statusMessage?: string })?.statusMessage
    searchError.value = statusCode === 503 || message === 'no_sync_data'
      ? 'no_sync_data'
      : message === 'same_origin_destination'
        ? 'same_origin_destination'
        : 'generic'
  }
  finally {
    if (searchAbort === controller) {
      searching.value = false
    }
  }
}

function onSearch() {
  mobileEditing.value = false
  sheetSnap.value = 'half'
  runSearch()
}

function samePoint(a: TripPoint | null, b: TripPoint | null): boolean {
  if (a === b) return true
  if (!a || !b) return false
  return a.lat === b.lat && a.lng === b.lng && a.label === b.label
}

watch([origin, destination], ([from, to], [prevFrom, prevTo]) => {
  if (samePoint(from, prevFrom) && samePoint(to, prevTo)) return
  searchAbort?.abort()
  searchAbort = null
  searching.value = false
  searchError.value = null
  trips.value = []
  selectedTripId.value = null
  hasSearched.value = false
})

function swap() {
  const from = origin.value
  origin.value = destination.value
  destination.value = from
}

function mapPoint(lng: number, lat: number): TripPoint {
  return {
    label: t('plan.mapPoint'),
    address: `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
    lat,
    lng,
    source: 'map',
  }
}

function setEnd(end: TripEnd, point: TripPoint) {
  if (end === 'origin') origin.value = point
  else destination.value = point
}

function onPick(end: TripEnd, lng: number, lat: number) {
  setEnd(end, mapPoint(lng, lat))
  picking.value = null
}

function onMove(end: TripEnd, lng: number, lat: number) {
  setEnd(end, mapPoint(lng, lat))
}

function startPicking(end: TripEnd) {
  picking.value = end
}

function selectTrip(trip: TripOption) {
  selectedTripId.value = trip.id
  if (sheetSnap.value === 'full') sheetSnap.value = 'half'
}

watch(sheetSnap, () => {
  setTimeout(() => mapRef.value?.fitView(), 220)
})

async function loadData() {
  const [stationsRes, favoritesRes] = await Promise.allSettled([
    $fetch<StationsEnvelope>('/api/stations'),
    $fetch<FavoritesEnvelope>('/api/favorites', { query: { limit: FAVORITES_LIMIT } }),
  ])
  if (stationsRes.status === 'fulfilled') stations.value = stationsRes.value.data
  if (favoritesRes.status === 'fulfilled') {
    const { home, data } = favoritesRes.value
    favorites.value = home ? [home, ...data] : data
  }
}

// Same background refresh as Estaciones; a failed poll keeps the last data.
async function refreshStations() {
  try {
    stations.value = (await $fetch<StationsEnvelope>('/api/stations')).data
  }
  catch {
    // silent: stale availability is better than blanking the map
  }
}

let refreshTimer: ReturnType<typeof setInterval> | undefined
let mediaQuery: MediaQueryList | undefined
let resizeObserver: ResizeObserver | undefined

function onMediaChange() {
  isDesktop.value = !!mediaQuery?.matches
}

onMounted(() => {
  loadData()
  refreshTimer = setInterval(refreshStations, STATIONS_REFRESH_MS)
  mediaQuery = window.matchMedia(DESKTOP_QUERY)
  onMediaChange()
  mediaQuery.addEventListener('change', onMediaChange)
  resizeObserver = new ResizeObserver(() => {
    containerHeight.value = containerRef.value?.clientHeight ?? 0
  })
  if (containerRef.value) resizeObserver.observe(containerRef.value)
})

onBeforeUnmount(() => {
  searchAbort?.abort()
  clearInterval(refreshTimer)
  mediaQuery?.removeEventListener('change', onMediaChange)
  resizeObserver?.disconnect()
})
</script>

<template>
  <div ref="containerRef" class="relative flex min-h-0 flex-1 flex-col overflow-hidden bg-default md:flex-row">
    <!-- Desktop side panel -->
    <aside class="hidden shrink-0 flex-col border-r border-default bg-default md:flex md:w-[360px] lg:w-[400px]">
      <div class="space-y-3 border-b border-default px-5 pb-4 pt-5">
        <h1 class="text-xl font-extrabold text-highlighted">
          {{ $t('plan.title') }}
        </h1>

        <div>
          <p class="mb-1.5 text-sm font-bold text-highlighted">
            {{ $t('plan.origin') }}
          </p>
          <div class="flex items-center gap-2">
            <TripPlaceInput
              v-model="origin"
              :favorites="favorites"
              :placeholder="$t('plan.originPlaceholder')"
              @pick-on-map="startPicking('origin')"
            />
            <UButton
              color="neutral"
              variant="outline"
              icon="i-lucide-arrow-up-down"
              :aria-label="$t('plan.swap')"
              :disabled="!origin && !destination"
              @click="swap"
            />
          </div>
        </div>

        <div>
          <p class="mb-1.5 text-sm font-bold text-highlighted">
            {{ $t('plan.destination') }}
          </p>
          <div class="pr-11">
            <TripPlaceInput
              v-model="destination"
              :favorites="favorites"
              :placeholder="$t('plan.destinationPlaceholder')"
              @pick-on-map="startPicking('destination')"
            />
          </div>
        </div>

        <UButton
          block
          size="lg"
          color="primary"
          :loading="searching"
          :disabled="!canSearch"
          @click="onSearch"
        >
          {{ $t('plan.search') }}
        </UButton>
      </div>

      <div class="flex-1 overflow-y-auto px-5 pb-4 pt-4">
        <template v-if="showResults">
          <h2 class="mb-3 text-lg font-extrabold text-highlighted">
            {{ searching ? $t('plan.searching') : $t('plan.optionsCount', trips.length) }}
          </h2>
          <div v-if="searching" class="space-y-3">
            <USkeleton v-for="i in 3" :key="i" class="h-28 w-full rounded-xl" />
          </div>
          <AppError
            v-else-if="searchError === 'no_sync_data'"
            :title="$t('plan.noSyncTitle')"
            :message="$t('plan.noSyncHint')"
            @retry="runSearch"
          />
          <AppEmpty
            v-else-if="searchError === 'same_origin_destination'"
            icon="i-lucide-map-pin"
            :title="$t('plan.samePlaceTitle')"
            :message="$t('plan.samePlaceHint')"
          />
          <AppError
            v-else-if="searchError"
            :title="$t('plan.searchErrorTitle')"
            :message="$t('plan.searchErrorHint')"
            @retry="runSearch"
          />
          <AppEmpty
            v-else-if="trips.length === 0"
            icon="i-lucide-bike"
            :title="$t('plan.noTripsTitle')"
            :message="$t('plan.noTripsHint')"
          />
          <div v-else class="space-y-3">
            <TripOptionCard
              v-for="(trip, i) in trips"
              :key="trip.id"
              :option="trip"
              :destination="destination!"
              :expanded="trip.id === selectedTripId"
              :best="i === 0 && trips.length > 1"
              @select="selectTrip(trip)"
            />
          </div>
        </template>
        <AppEmpty
          v-else
          icon="i-lucide-waypoints"
          :title="$t('plan.emptyTitle')"
          :message="$t('plan.emptyHint')"
        />
      </div>

      <div class="border-t border-default px-5 py-3">
        <p class="text-xs italic text-dimmed">
          {{ $t('explorer.availabilityNote') }}
        </p>
      </div>
    </aside>

    <!-- Map -->
    <div class="relative min-h-0 min-w-0 flex-1">
      <TripMap
        ref="mapRef"
        :stations="stations"
        :origin="origin"
        :destination="destination"
        :trip="showResults && !searching ? selectedTrip : null"
        :picking="picking"
        :padding="mapPadding"
        class="h-full w-full"
        @pick="onPick"
        @move="onMove"
      />

      <!-- Pick-on-map banner -->
      <div
        v-if="picking"
        class="absolute inset-x-3 top-3 z-40 flex items-center gap-3 rounded-xl bg-inverted px-4 py-3 text-inverted shadow-lg md:left-1/2 md:right-auto md:-translate-x-1/2"
      >
        <UIcon name="i-lucide-locate" class="size-5 shrink-0" />
        <p class="flex-1 text-sm font-bold">
          {{ picking === 'origin' ? $t('plan.pickingOrigin') : $t('plan.pickingDestination') }}
        </p>
        <UButton size="sm" color="neutral" variant="outline" class="bg-default text-highlighted hover:bg-elevated" @click="picking = null">
          {{ $t('plan.cancel') }}
        </UButton>
      </div>

      <div
        v-if="selectedTrip && showResults && !searching && !picking"
        class="absolute left-3 top-[4.25rem] z-20 items-center gap-4 rounded-full bg-default/95 px-3.5 py-1.5 text-xs font-bold text-highlighted shadow-md ring-1 ring-default md:bottom-6 md:left-6 md:top-auto md:z-10 md:flex md:px-4 md:py-2"
        :class="isMobileCompact ? 'flex' : 'hidden'"
      >
        <span class="flex items-center gap-2">
          <span class="legend-walk" />{{ $t('plan.legendWalk') }}
        </span>
        <span class="flex items-center gap-2">
          <span class="h-1 w-6 rounded-full bg-primary" />{{ $t('plan.legendBike') }}
        </span>
      </div>

      <!-- Mobile floating origin / destination -->
      <div v-if="!picking" class="absolute inset-x-3 top-3 z-30 md:hidden">
        <button
          v-if="isMobileCompact"
          type="button"
          class="flex w-full items-center gap-2.5 rounded-xl bg-default/95 px-3.5 py-3 text-left shadow-lg ring-1 ring-default backdrop-blur-sm"
          @click="mobileEditing = true"
        >
          <span class="size-2.5 shrink-0 rounded-full bg-primary" />
          <span class="truncate text-sm font-bold text-highlighted">{{ origin?.label }}</span>
          <UIcon name="i-lucide-arrow-right" class="size-4 shrink-0 text-muted" />
          <UIcon name="i-lucide-flag" class="size-4 shrink-0 text-highlighted" />
          <span class="min-w-0 flex-1 truncate text-sm font-bold text-highlighted">{{ destination?.label }}</span>
          <UIcon name="i-lucide-pencil" class="size-4 shrink-0 text-muted" />
        </button>

        <div v-else class="rounded-xl bg-default/95 p-2 shadow-lg ring-1 ring-default backdrop-blur-sm">
          <div class="flex items-stretch gap-2">
            <div class="flex w-5 shrink-0 flex-col items-center py-3.5" aria-hidden="true">
              <span class="size-2.5 rounded-full bg-primary ring-4 ring-primary/20" />
              <span class="my-1 w-0 flex-1 border-l-2 border-dotted border-accented" />
              <UIcon name="i-lucide-flag" class="size-4 text-highlighted" />
            </div>
            <div class="min-w-0 flex-1 space-y-1.5">
              <div class="rounded-lg bg-elevated/70">
                <TripPlaceInput
                  v-model="origin"
                  borderless
                  :favorites="favorites"
                  :placeholder="$t('plan.originPlaceholder')"
                  @pick-on-map="startPicking('origin')"
                />
              </div>
              <div class="rounded-lg bg-elevated/70">
                <TripPlaceInput
                  v-model="destination"
                  borderless
                  :favorites="favorites"
                  :placeholder="$t('plan.destinationPlaceholder')"
                  @pick-on-map="startPicking('destination')"
                />
              </div>
            </div>
            <UButton
              class="self-center"
              color="neutral"
              variant="ghost"
              icon="i-lucide-arrow-up-down"
              :aria-label="$t('plan.swap')"
              :disabled="!origin && !destination"
              @click="swap"
            />
          </div>
          <UButton
            block
            color="primary"
            class="mt-2"
            :loading="searching"
            :disabled="!canSearch"
            @click="onSearch"
          >
            {{ $t('plan.search') }}
          </UButton>
        </div>
      </div>

      <!-- Mobile results drawer -->
      <BottomSheet
        v-if="showResults && !picking"
        v-model:snap="sheetSnap"
        :label="$t('plan.title')"
      >
        <template #header>
          <h2 class="truncate text-base font-extrabold text-highlighted">
            {{ searching ? $t('plan.searching') : $t('plan.optionsCount', trips.length) }}
          </h2>
        </template>

        <div v-if="searching" class="space-y-2.5">
          <USkeleton v-for="i in 3" :key="i" class="h-28 w-full rounded-xl" />
        </div>
        <AppError
          v-else-if="searchError === 'no_sync_data'"
          :title="$t('plan.noSyncTitle')"
          :message="$t('plan.noSyncHint')"
          @retry="runSearch"
        />
        <AppEmpty
          v-else-if="searchError === 'same_origin_destination'"
          icon="i-lucide-map-pin"
          :title="$t('plan.samePlaceTitle')"
          :message="$t('plan.samePlaceHint')"
        />
        <AppError
          v-else-if="searchError"
          :title="$t('plan.searchErrorTitle')"
          :message="$t('plan.searchErrorHint')"
          @retry="runSearch"
        />
        <AppEmpty
          v-else-if="trips.length === 0"
          icon="i-lucide-bike"
          :title="$t('plan.noTripsTitle')"
          :message="$t('plan.noTripsHint')"
        />
        <div v-else class="space-y-2.5">
          <TripOptionCard
            v-for="(trip, i) in trips"
            :key="trip.id"
            :option="trip"
            :destination="destination!"
            :expanded="trip.id === selectedTripId"
            :best="i === 0 && trips.length > 1"
            @select="selectTrip(trip)"
          />
        </div>
        <p class="pt-3 text-center text-xs italic text-dimmed">
          {{ $t('explorer.availabilityNote') }}
        </p>
      </BottomSheet>
    </div>
  </div>
</template>

<style scoped>
.legend-walk {
  display: inline-block;
  width: 22px;
  height: 4px;
  background-image: radial-gradient(circle, #64748b 1.6px, transparent 1.8px);
  background-size: 6px 4px;
}
</style>
