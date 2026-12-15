<script setup lang="ts">
import type { Station } from '#shared/types/station'

const props = defineProps<{
  station: Station
  selected?: boolean
  distanceMeters?: number | null
}>()

defineEmits<{
  select: []
}>()

const formattedDistance = computed(() => {
  const meters = props.distanceMeters
  if (meters == null) return null
  if (meters < 1000) {
    const rounded = Math.round(meters / 10) * 10 || Math.round(meters)
    return `${rounded} m`
  }
  return `${(meters / 1000).toFixed(1)} km`
})

const walkingMinutes = computed(() => {
  const meters = props.distanceMeters
  if (meters == null) return null
  return Math.max(1, Math.round(meters / 80))
})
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
      <p
        v-if="formattedDistance && walkingMinutes !== null"
        class="mt-1 flex items-center gap-1.5 whitespace-nowrap text-sm font-semibold text-primary"
      >
        <UIcon name="i-lucide-footprints" class="size-4 shrink-0" />
        {{ $t('nearHome.walkDistance', { distance: formattedDistance, minutes: walkingMinutes }) }}
      </p>
      <p
        class="flex items-center gap-1.5 whitespace-nowrap text-sm text-muted"
        :class="formattedDistance ? 'mt-0.5' : 'mt-1.5'"
      >
        <UIcon name="i-lucide-bike" class="size-4 shrink-0" />
        {{ $t('station.standard', station.nbStandardBikes) }} · {{ $t('station.electric', station.nbEBikes) }}
      </p>
      <p class="mt-0.5 flex items-center gap-1.5 whitespace-nowrap text-sm text-muted">
        <UIcon name="i-lucide-anchor" class="size-4 shrink-0" />
        {{ $t('station.docks', station.nbEmptyDocks) }}
      </p>
    </div>
    <UIcon name="i-lucide-chevron-right" class="size-5 shrink-0 text-dimmed" />
  </button>
</template>
