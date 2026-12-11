<script setup lang="ts">
const { t } = useI18n()

const props = withDefaults(defineProps<{
  title?: string
  message?: string
  retryLabel?: string
}>(), {
  title: '',
  message: '',
  retryLabel: ''
})

defineEmits<{
  retry: []
}>()

const title = computed(() => props.title || t('error.title'))
const retryLabel = computed(() => props.retryLabel || t('error.retry'))
</script>

<template>
  <div class="flex flex-col items-center justify-center gap-3 px-6 py-12 text-center" role="alert">
    <div class="flex size-12 items-center justify-center rounded-full bg-error/10">
      <UIcon name="i-lucide-triangle-alert" class="size-6 text-error" />
    </div>
    <p class="font-semibold text-highlighted">{{ title }}</p>
    <p v-if="message" class="text-sm text-muted">{{ message }}</p>
    <UButton
      variant="outline"
      color="neutral"
      icon="i-lucide-refresh-cw"
      class="mt-1"
      @click="$emit('retry')"
    >
      {{ retryLabel }}
    </UButton>
  </div>
</template>
