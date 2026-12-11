<script setup lang="ts">
import { MOCK_STATIONS } from '~/data/mock-stations'
import type { Station } from '#shared/types/station'

const search = ref('')
const selectedId = ref<string | null>(MOCK_STATIONS[0]?.id ?? null)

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
          <h1 class="text-xl font-extrabold text-highlighted">Estaciones en Londres</h1>
          <UInput
            v-model="search"
            icon="i-lucide-search"
            placeholder="Buscar estación por nombre"
            class="mt-3 w-full"
          />
          <p class="mt-3 text-sm text-dimmed">Todas las estaciones</p>
        </div>
        <div class="flex-1 space-y-3 overflow-y-auto px-5 py-4">
          <StationCard
            v-for="station in filteredStations"
            :key="station.id"
            :station="station"
            :selected="station.id === selectedId"
            @select="onSelect(station)"
          />
          <p v-if="filteredStations.length === 0" class="text-sm text-dimmed">
            No se encontraron estaciones
          </p>
        </div>
        <div class="border-t border-default px-5 py-4">
          <UButton block size="lg" color="primary">
            Inicia sesión para planificar
          </UButton>
          <p class="mt-2 text-xs italic text-dimmed">Disponibilidad ilustrativa</p>
        </div>
      </aside>
      <StationsMap
        :stations="MOCK_STATIONS"
        :selected-id="selectedId"
        class="min-w-0 flex-1"
        @select="onSelect"
      />
    </div>
  </div>
</template>
