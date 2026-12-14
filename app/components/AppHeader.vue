<script setup lang="ts">
withDefaults(defineProps<{
  hideAuth?: boolean
}>(), {
  hideAuth: false
})
</script>

<template>
  <header class="flex h-16 shrink-0 items-center justify-between border-b border-default bg-default px-6">
    <NuxtLink to="/" class="flex items-center gap-3">
      <UIcon name="i-lucide-bike" class="size-8 text-primary" />
      <div class="h-8 w-px bg-accented" />
      <span class="text-xl font-extrabold text-highlighted">{{ $t('app.title') }}</span>
    </NuxtLink>
    <div v-if="!hideAuth" class="flex items-center gap-3">
      <UButton to="/auth" variant="link" color="neutral" class="font-semibold text-highlighted">
        {{ $t('header.login') }}
      </UButton>
      <UButton :to="{ path: '/auth', query: { mode: 'signup' } }" variant="outline" color="primary">
        {{ $t('header.signup') }}
      </UButton>
    </div>
  </header>
</template>
