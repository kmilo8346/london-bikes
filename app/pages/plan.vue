<template>
  <div class="flex min-h-dvh flex-col bg-default">
    <AppHeader />
    <div class="flex flex-1 items-center justify-center px-4">
      <AppEmpty
        icon="i-lucide-construction"
        :title="$t('placeholder.title')"
        :message="$t('placeholder.message')"
      >
        <UButton
          to="/"
          variant="link"
          color="neutral"
          icon="i-lucide-arrow-left"
          class="font-semibold text-highlighted"
        >
          {{ $t('common.backToMap') }}
        </UButton>
      </AppEmpty>
    </div>
  </div>
</template>
