<script setup lang="ts">
const { t } = useI18n()

const props = withDefaults(defineProps<{
  icon?: string
  title?: string
  message?: string
}>(), {
  icon: 'i-lucide-bike',
  title: '',
  message: ''
})

const title = computed(() => props.title || t('empty.title'))
</script>

<template>
  <div class="flex flex-col items-center justify-center gap-3 px-6 py-12 text-center">
    <div class="flex size-12 items-center justify-center rounded-full bg-elevated">
      <UIcon :name="icon" class="size-6 text-dimmed" />
    </div>
    <p class="font-semibold text-highlighted">{{ title }}</p>
    <p v-if="message" class="text-sm text-muted">{{ message }}</p>
    <div v-if="$slots.default" class="mt-1">
      <slot />
    </div>
  </div>
</template>
