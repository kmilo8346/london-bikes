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
      :title="$t('nav.favorites')"
      :message="$t('placeholder.message')"
    />
  </div>
</template>
