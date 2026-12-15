<script setup lang="ts">
import type { Place } from '#shared/types/place'

const props = withDefaults(defineProps<{
  place: Place
  highlighted?: boolean
}>(), {
  highlighted: false,
})

defineEmits<{
  edit: [place: Place]
  delete: [place: Place]
}>()

const { t } = useI18n()

const iconName = computed(() => (props.place.isHome ? 'i-lucide-home' : 'i-lucide-star'))
const displayName = computed(() =>
  props.place.isHome ? t('nearHome.form.defaultName') : props.place.name,
)
</script>

<template>
  <article
    class="rounded-xl border bg-default transition-[border-color,background-color,box-shadow] duration-500"
    :class="highlighted
      ? 'border-primary bg-primary/5 ring-2 ring-primary/20'
      : 'border-default hover:border-accented'"
  >
    <div class="flex items-start gap-3.5 p-4 md:items-center md:gap-4 md:px-5 md:py-4">
      <UIcon
        :name="iconName"
        class="mt-0.5 size-6 shrink-0 text-primary md:mt-0 md:size-7"
      />
      <div class="min-w-0 flex-1">
        <h2 class="truncate text-base font-bold text-highlighted md:text-lg">
          {{ displayName }}
        </h2>
        <p class="mt-0.5 text-sm text-default md:text-base">
          {{ place.address }}
        </p>
      </div>
      <div class="hidden shrink-0 items-center gap-1 md:flex">
        <UButton
          icon="i-lucide-pencil"
          variant="ghost"
          color="neutral"
          size="md"
          :aria-label="$t('places.editAria', { name: displayName })"
          @click="$emit('edit', place)"
        />
        <UButton
          icon="i-lucide-trash-2"
          variant="ghost"
          color="neutral"
          size="md"
          :aria-label="$t('places.deleteAria', { name: displayName })"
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
