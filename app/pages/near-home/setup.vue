<script setup lang="ts">
definePageMeta({
  layout: 'private',
  middleware: 'auth'
})
</script>

<template>
  <div class="flex flex-1 items-center justify-center px-4">
    <AppEmpty
      icon="i-lucide-construction"
      :title="$t('nearHome.setupTitle')"
      :message="$t('placeholder.message')"
    >
      <UButton
        to="/near-home"
        variant="link"
        color="neutral"
        icon="i-lucide-arrow-left"
        class="font-semibold text-highlighted"
      >
        {{ $t('nearHome.back') }}
      </UButton>
    </AppEmpty>
  </div>
</template>
