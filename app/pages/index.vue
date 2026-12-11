<script setup lang="ts">
import { MOCK_STATIONS } from '~/data/mock-stations'
import type { Station } from '#shared/types/station'

const route = useRoute()
const search = ref('')
const loading = ref(true)
const error = ref(false)
const selectedId = ref<string | null>(MOCK_STATIONS[0]?.id ?? null)

// Simula la carga del servidor; reemplazar cuando exista el API real
// ?error=1 fuerza un fallo en la primera carga para probar el estado de error
let simulateFailure = route.query.error === '1'

function loadStations() {
  loading.value = true
  error.value = false
  setTimeout(() => {
    loading.value = false
    error.value = simulateFailure
    simulateFailure = false
  }, 900)
}

onMounted(loadStations)

const filteredStations = computed(() => {
  const query = search.value.trim().toLowerCase()
  if (!query) return MOCK_STATIONS
  return MOCK_STATIONS.filter(s => s.name.toLowerCase().includes(query))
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
        <div class="border-b border-default px-5 pb-4 pt-5">
          <h1 class="text-xl font-extrabold text-highlighted">{{ $t('explorer.title') }}</h1>
          <UInput
            v-model="search"
            icon="i-lucide-search"
            :placeholder="$t('explorer.searchPlaceholder')"
            class="mt-3 w-full"
          />
          <p class="mt-3 text-sm text-dimmed">{{ $t('explorer.allStations') }}</p>
        </div>
        <div class="flex-1 space-y-3 overflow-y-auto px-5 py-4">
          <template v-if="loading">
            <StationCardSkeleton v-for="i in 5" :key="i" />
          </template>
          <AppError
            v-else-if="error"
            :title="$t('explorer.loadError')"
            :message="$t('explorer.loadErrorHint')"
            @retry="loadStations"
          />
          <template v-else>
            <StationCard
              v-for="station in filteredStations"
              :key="station.id"
              :station="station"
              :selected="station.id === selectedId"
              @select="onSelect(station)"
            />
            <p v-if="filteredStations.length === 0" class="text-sm text-dimmed">
              {{ $t('explorer.empty') }}
            </p>
          </template>
        </div>
        <div class="border-t border-default px-5 py-4">
          <UButton block size="lg" color="primary">
            {{ $t('explorer.loginCta') }}
          </UButton>
          <p class="mt-2 text-xs italic text-dimmed">{{ $t('explorer.availabilityNote') }}</p>
        </div>
      </aside>
      <div class="relative min-w-0 flex-1">
        <StationsMap
          :stations="loading || error ? [] : MOCK_STATIONS"
          :selected-id="selectedId"
          class="h-full w-full"
          @select="onSelect"
        />
        <div v-if="loading" class="absolute inset-0 z-10 grid place-items-center bg-default/50">
          <AppLoading :label="$t('explorer.loading')" />
        </div>
      </div>
    </div>
  </div>
</template>
