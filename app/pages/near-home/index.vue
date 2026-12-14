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
      :title="$t('nav.nearHome')"
      :message="$t('placeholder.message')"
    >
      <UButton to="/near-home/setup" variant="outline" color="primary">
        {{ $t('nearHome.setup') }}
      </UButton>
    </AppEmpty>
  </div>
</template>
