<script setup lang="ts">
import type { Station } from '#shared/types/station'

const props = defineProps<{
  station: Station
  selected?: boolean
}>()

defineEmits<{
  select: []
}>()

const eBikesLabel = computed(() => `${props.station.nbEBikes} ${props.station.nbEBikes === 1 ? 'eléctrica' : 'eléctricas'}`)
</script>

<template>
  <button
    type="button"
    class="flex w-full items-center gap-4 rounded-xl border p-4 text-left transition-colors"
    :class="selected ? 'border-primary bg-primary/5 dark:bg-primary/10' : 'border-default bg-elevated hover:border-accented'"
    @click="$emit('select')"
  >
    <StationPin :selected="selected" class="shrink-0" />
    <div class="h-14 w-px shrink-0 bg-accented" />
    <div class="min-w-0 flex-1">
      <p class="truncate font-bold text-highlighted">{{ station.name }}</p>
      <p class="mt-1.5 flex items-center gap-1.5 whitespace-nowrap text-sm text-muted">
        <UIcon name="i-lucide-bike" class="size-4 shrink-0" />
        {{ station.nbStandardBikes }} normales · {{ eBikesLabel }}
      </p>
      <p class="mt-0.5 flex items-center gap-1.5 whitespace-nowrap text-sm text-muted">
        <UIcon name="i-lucide-anchor" class="size-4 shrink-0" />
        {{ station.nbEmptyDocks }} anclajes libres
      </p>
    </div>
    <UIcon name="i-lucide-chevron-right" class="size-5 shrink-0 text-dimmed" />
  </button>
</template>
