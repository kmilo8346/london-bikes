<script setup lang="ts">
const { t } = useI18n()

const props = withDefaults(defineProps<{
  label?: string
  size?: 'sm' | 'md' | 'lg'
}>(), {
  label: '',
  size: 'md'
})

const sizeClasses = {
  sm: 'size-5',
  md: 'size-8',
  lg: 'size-12'
} as const

const label = computed(() => props.label || t('loading.default'))
</script>

<template>
  <div class="flex flex-col items-center justify-center gap-3 py-12 text-center" role="status" aria-live="polite">
    <UIcon name="i-lucide-loader-circle" class="animate-spin text-primary" :class="sizeClasses[size]" />
    <p class="text-sm text-muted">{{ label }}</p>
  </div>
</template>
