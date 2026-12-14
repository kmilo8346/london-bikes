<script setup lang="ts">
import type { Place, PlaceType } from '#shared/types/place'

const props = defineProps<{
  place: Place
}>()

defineEmits<{
  edit: [place: Place]
  delete: [place: Place]
}>()

const PLACE_ICONS: Record<PlaceType, string> = {
  home: 'i-lucide-home',
  work: 'i-lucide-briefcase',
  favorite: 'i-lucide-star'
}

const iconName = computed(() => PLACE_ICONS[props.place.type])
</script>

<template>
  <article class="rounded-xl border border-default bg-default transition-colors hover:border-accented">
    <div class="flex items-start gap-3.5 p-4 md:items-center md:gap-4 md:px-5 md:py-4">
      <UIcon
        :name="iconName"
        class="mt-0.5 size-6 shrink-0 text-primary md:mt-0 md:size-7"
      />
      <div class="min-w-0 flex-1">
        <div class="flex flex-wrap items-center gap-2">
          <h2 class="truncate text-base font-bold text-highlighted md:text-lg">
            {{ place.name }}
          </h2>
          <UBadge
            v-if="place.type === 'home'"
            color="primary"
            variant="soft"
            size="sm"
            class="font-bold"
          >
            {{ $t('places.types.home') }}
          </UBadge>
        </div>
        <p class="mt-0.5 text-sm text-default md:text-base">
          {{ place.address }}
        </p>
        <p v-if="place.type === 'home'" class="mt-1 text-xs text-muted md:text-sm">
          {{ $t('places.usedInNearHome') }}
        </p>
      </div>
      <div class="hidden shrink-0 items-center gap-1 md:flex">
        <UButton
          icon="i-lucide-pencil"
          variant="ghost"
          color="neutral"
          size="md"
          :aria-label="$t('places.editAria', { name: place.name })"
          @click="$emit('edit', place)"
        />
        <UButton
          icon="i-lucide-trash-2"
          variant="ghost"
          color="neutral"
          size="md"
          :aria-label="$t('places.deleteAria', { name: place.name })"
          @click="$emit('delete', place)"
        />
      </div>
    </div>

    <div class="grid grid-cols-2 divide-x divide-default border-t border-default md:hidden">
      <button
        type="button"
        class="flex items-center justify-center gap-2 rounded-bl-xl py-2.5 text-sm font-semibold text-highlighted transition-colors hover:bg-elevated active:bg-elevated"
        @click="$emit('edit', place)"
      >
        <UIcon name="i-lucide-pencil" class="size-4 shrink-0" />
        <span>{{ $t('places.edit') }}</span>
      </button>
      <button
        type="button"
        class="flex items-center justify-center gap-2 rounded-br-xl py-2.5 text-sm font-semibold text-highlighted transition-colors hover:bg-elevated active:bg-elevated"
        @click="$emit('delete', place)"
      >
        <UIcon name="i-lucide-trash-2" class="size-4 shrink-0" />
        <span>{{ $t('places.delete') }}</span>
      </button>
    </div>
  </article>
</template>
