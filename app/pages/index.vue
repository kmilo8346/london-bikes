<script setup lang="ts">
import type { MapBounds, Station, StationsEnvelope } from '#shared/types/station'

definePageMeta({
  middleware: 'guest'
})

const search = ref('')
const loading = ref(true)
const error = ref(false)
const stations = ref<Station[]>([])
const selectedId = ref<number | null>(null)
const bounds = ref<MapBounds | null>(null)

async function loadStations() {
  loading.value = true
  error.value = false
  try {
    const res = await $fetch<StationsEnvelope>('/api/stations')
    stations.value = res.data
  } catch {
    error.value = true
  } finally {
    loading.value = false
  }
}

// Background availability refresh: keeps selection, map position and scroll.
// A failed poll keeps the last known data — the next tick retries.
async function refreshStations() {
  try {
    const res = await $fetch<StationsEnvelope>('/api/stations')
    stations.value = res.data
  } catch {
    // silent: stale availability is better than blanking the view
  }
}

let timer: ReturnType<typeof setInterval> | undefined
onMounted(() => {
  loadStations()
  timer = setInterval(refreshStations, 60_000)
})
onBeforeUnmount(() => clearInterval(timer))

const isSearching = computed(() => search.value.trim().length > 0)

const listStations = computed(() => {
  const query = search.value.trim().toLowerCase()
  if (query) return stations.value.filter(s => s.name.toLowerCase().includes(query))
  const b = bounds.value
  if (!b) return stations.value
  return stations.value.filter(s => s.lat >= b.south && s.lat <= b.north && s.long >= b.west && s.long <= b.east)
})

function onSelect(station: Station) {
  selectedId.value = station.id
}
</script>

<template>
  <div class="flex h-dvh flex-col bg-default">
    <AppHeader />
    <div class="flex min-h-0 flex-1">
      <aside class="flex w-[340px] shrink-0 flex-col border-r border-default">
        <div class="border-b border-default px-5 pb-3 pt-5">
          <h1 class="text-xl font-extrabold text-highlighted">{{ $t('explorer.title') }}</h1>
          <UInput
            v-model="search"
            icon="i-lucide-search"
            :placeholder="$t('explorer.searchPlaceholder')"
            class="mt-3 w-full"
          />
          <div class="mt-4 flex items-center justify-between">
            <span class="text-sm text-muted">
              {{ isSearching ? $t('explorer.results') : $t('explorer.inThisArea') }}
            </span>
            <span class="rounded-full bg-success/10 px-2.5 py-0.5 text-xs font-semibold text-success">
              {{ listStations.length }}
            </span>
          </div>
        </div>
        <div class="flex-1 space-y-3 overflow-y-auto px-5 pb-4 pt-3">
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
              :station="station"
              :selected="station.id === selectedId"
              @select="onSelect(station)"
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
        <div class="border-t border-default px-5 py-4">
          <UButton
            block
            size="lg"
            color="primary"
            :to="{ path: '/auth', query: { redirect: '/plan' } }"
          >
            {{ $t('explorer.loginCta') }}
          </UButton>
          <p class="mt-2 text-xs italic text-dimmed">{{ $t('explorer.availabilityNote') }}</p>
        </div>
      </aside>
      <div class="relative min-w-0 flex-1">
        <StationsMap
          :stations="stations"
          :selected-id="selectedId"
          class="h-full w-full"
          @select="onSelect"
          @bounds-change="bounds = $event"
        />
        <div v-if="loading" class="absolute inset-0 z-10 grid place-items-center bg-default/50">
          <AppLoading :label="$t('explorer.loading')" />
        </div>
      </div>
    </div>
  </div>
</template>
