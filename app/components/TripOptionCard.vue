<script setup lang="ts">
import type { TripOption, TripPoint } from '#shared/types/trip'

const props = defineProps<{
  option: TripOption
  destination: TripPoint
  expanded: boolean
  best?: boolean
}>()

defineEmits<{
  select: []
}>()

const { locale } = useI18n()

const riskBadge = computed(() => ({
  low: 'bg-success/15 text-success',
  medium: 'bg-warning/15 text-warning',
  high: 'bg-error/15 text-error',
})[props.option.risk])

const arrivalTime = computed(() => {
  const arrival = new Date(Date.now() + props.option.totalMinutes * 60_000)
  return arrival.toLocaleTimeString(locale.value, { hour: '2-digit', minute: '2-digit' })
})

const segments = computed(() => [
  { key: 'w1', minutes: props.option.walkToPickupMinutes, bike: false },
  { key: 'b', minutes: props.option.bikeMinutes, bike: true },
  { key: 'w2', minutes: props.option.walkToDestinationMinutes, bike: false },
])
</script>

<template>
  <div
    class="overflow-hidden rounded-xl border transition-colors"
    :class="expanded ? 'border-primary bg-default shadow-sm ring-1 ring-primary/30' : 'border-default bg-default hover:border-accented'"
  >
    <button
      type="button"
      class="block w-full px-3.5 pb-3 pt-3 text-left"
      :class="expanded ? 'bg-primary/5' : ''"
      :aria-expanded="expanded"
      @click="$emit('select')"
    >
      <div class="flex items-start gap-2">
        <p class="min-w-0 flex-1 text-[15px] font-bold leading-snug text-highlighted">
          {{ option.pickup.name }}
          <span class="text-muted">→</span>
          {{ option.dropoff.name }}
        </p>
        <UIcon
          :name="expanded ? 'i-lucide-chevron-up' : 'i-lucide-chevron-down'"
          class="mt-0.5 size-5 shrink-0 text-muted"
        />
      </div>

      <div class="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <span class="flex items-center gap-1.5 text-lg font-extrabold text-highlighted">
          <UIcon name="i-lucide-clock" class="size-4.5 shrink-0" />
          {{ $t('plan.minutes', { n: option.totalMinutes }) }}
        </span>
        <span class="text-sm text-muted">{{ $t('plan.arriveAt', { time: arrivalTime }) }}</span>
        <span class="rounded-full px-2.5 py-0.5 text-xs font-bold" :class="riskBadge">
          {{ $t(`plan.risk.${option.risk}`) }}
        </span>
        <span
          v-if="option.riskCertainty === 'low'"
          class="inline-flex items-center gap-1 rounded-full bg-elevated px-2.5 py-0.5 text-xs font-semibold text-muted"
        >
          <UIcon name="i-lucide-info" class="size-3.5 shrink-0" />
          {{ $t('plan.lowCertainty') }}
        </span>
        <span v-if="best" class="rounded-full bg-primary/15 px-2.5 py-0.5 text-xs font-bold text-primary">
          {{ $t('plan.recommended') }}
        </span>
      </div>

      <!-- Proportional walk / bike / walk bar -->
      <div class="mt-2.5 flex items-center gap-1" aria-hidden="true">
        <template v-for="(seg, i) in segments" :key="seg.key">
          <UIcon v-if="i > 0" name="i-lucide-chevron-right" class="size-3 shrink-0 text-dimmed" />
          <span
            class="flex min-w-fit items-center justify-center gap-1 whitespace-nowrap rounded-md px-1.5 py-1 text-xs font-bold"
            :class="seg.bike ? 'bg-primary text-white' : 'bg-elevated text-highlighted'"
            :style="{ flexGrow: Math.max(seg.minutes, 3), flexBasis: 0 }"
          >
            <UIcon :name="seg.bike ? 'i-lucide-bike' : 'i-lucide-footprints'" class="size-3.5 shrink-0" />
            {{ $t('plan.minutes', { n: seg.minutes }) }}
          </span>
        </template>
      </div>
    </button>

    <ol v-if="expanded" class="divide-y divide-default border-t border-default px-3.5">
      <li class="flex items-start gap-3 py-2.5">
        <UIcon name="i-lucide-footprints" class="mt-0.5 size-5 shrink-0 text-highlighted" />
        <p class="text-sm text-highlighted">
          <span class="font-bold">{{ $t('plan.walkMinutes', { n: option.walkToPickupMinutes }) }}</span>
          {{ $t('plan.toPlace', { place: option.pickup.name }) }}
        </p>
      </li>
      <li class="flex items-start gap-3 py-2.5">
        <UIcon name="i-lucide-bike" class="mt-0.5 size-5 shrink-0 text-primary" />
        <div class="min-w-0 text-sm">
          <p class="font-bold text-highlighted">
            {{ $t('station.standard', option.pickup.nbStandardBikes) }} · {{ $t('station.electric', option.pickup.nbEBikes) }}
          </p>
          <p class="text-highlighted">
            <span class="font-bold">{{ $t('plan.rideMinutes', { n: option.bikeMinutes }) }}</span>
            {{ $t('plan.toPlace', { place: option.dropoff.name }) }}
          </p>
          <p class="mt-0.5 flex items-center gap-1 text-xs text-muted">
            <UIcon name="i-lucide-anchor" class="size-3.5 shrink-0" />
            {{ $t('plan.freeDocksOnArrival', option.estimatedFreeDocks) }}
          </p>
          <p v-if="option.riskCertainty === 'low'" class="mt-0.5 flex items-center gap-1 text-xs text-muted">
            <UIcon name="i-lucide-info" class="size-3.5 shrink-0" />
            {{ $t('plan.lowCertaintyHint', { occupancy: option.occupancyPercent }) }}
          </p>
        </div>
      </li>
      <li class="flex items-start gap-3 py-2.5">
        <UIcon name="i-lucide-footprints" class="mt-0.5 size-5 shrink-0 text-highlighted" />
        <p class="text-sm text-highlighted">
          <span class="font-bold">{{ $t('plan.walkMinutes', { n: option.walkToDestinationMinutes }) }}</span>
          {{ $t('plan.toPlace', { place: destination.label }) }}
        </p>
      </li>
    </ol>
  </div>
</template>
