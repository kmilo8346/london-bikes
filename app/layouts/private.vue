<script setup lang="ts">
const route = useRoute()
const { t } = useI18n()

const mobileNavOpen = ref(false)

watch(() => route.fullPath, () => {
  mobileNavOpen.value = false
})

const navItems = computed(() => [
  {
    label: t('nav.stations'),
    icon: 'i-lucide-map',
    to: '/',
    active: route.path === '/'
  },
  {
    label: t('nav.plan'),
    icon: 'i-lucide-waypoints',
    to: '/plan',
    active: route.path === '/plan' || route.path.startsWith('/plan/')
  },
  {
    label: t('nav.favorites'),
    icon: 'i-lucide-bookmark',
    to: '/favorites',
    active: route.path === '/favorites' || route.path.startsWith('/favorites/')
  }
])
</script>

<template>
  <div class="flex h-dvh flex-col overflow-hidden bg-default">
    <AppHeader>
      <template #leading>
        <UButton
          icon="i-lucide-menu"
          variant="ghost"
          color="neutral"
          class="md:hidden"
          :aria-label="$t('nav.openMenu')"
          @click="mobileNavOpen = true"
        />
      </template>
    </AppHeader>
    <USlideover
      v-model:open="mobileNavOpen"
      side="left"
      :title="$t('app.title')"
      :description="$t('nav.label')"
      :ui="{
        content: 'max-w-72',
        header: 'min-h-14 py-0 px-4',
        description: 'sr-only',
        body: 'p-3',
        footer: 'justify-center px-3 py-3'
      }"
    >
      <template #title>
        <span class="flex items-center gap-2">
          <UIcon name="i-lucide-bike" class="size-6 shrink-0 text-primary" />
          <span class="text-base font-extrabold text-highlighted">{{ $t('app.title') }}</span>
        </span>
      </template>
      <template #body>
        <nav :aria-label="$t('nav.label')" class="flex flex-col gap-1">
          <NuxtLink
            v-for="item in navItems"
            :key="item.to"
            :to="item.to"
            class="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition-colors"
            :class="item.active
              ? 'bg-primary/15 font-bold text-highlighted'
              : 'font-semibold text-highlighted hover:bg-elevated'"
            @click="mobileNavOpen = false"
          >
            <UIcon
              :name="item.icon"
              class="size-5 shrink-0"
              :class="item.active ? 'text-primary' : 'text-highlighted'"
            />
            <span>{{ item.label }}</span>
          </NuxtLink>
        </nav>
      </template>
      <template #footer>
        <p class="flex items-center justify-center gap-1 text-xs text-muted">
          <span>{{ $t('nav.madeWith') }}</span>
          <svg viewBox="0 0 24 24" fill="currentColor" class="size-3.5 shrink-0 text-red-500" aria-hidden="true">
            <path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" />
          </svg>
          <span class="sr-only">{{ $t('nav.love') }}</span>
          <span>{{ $t('nav.madeBy') }}</span>
          <a
            href="https://github.com/kmilo8346"
            target="_blank"
            rel="noopener noreferrer"
            class="font-bold text-highlighted underline-offset-2 hover:text-primary hover:underline"
          >
            kmilo
          </a>
        </p>
      </template>
    </USlideover>
    <div class="flex min-h-0 flex-1">
      <aside class="hidden w-56 shrink-0 flex-col border-r border-default bg-elevated/40 md:flex">
        <nav :aria-label="$t('nav.label')" class="flex flex-1 flex-col gap-1 px-3 py-4">
          <NuxtLink
            v-for="item in navItems"
            :key="item.to"
            :to="item.to"
            class="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition-colors"
            :class="item.active
              ? 'bg-primary/15 font-bold text-highlighted'
              : 'font-semibold text-highlighted hover:bg-elevated'"
          >
            <UIcon
              :name="item.icon"
              class="size-5 shrink-0"
              :class="item.active ? 'text-primary' : 'text-highlighted'"
            />
            <span>{{ item.label }}</span>
          </NuxtLink>
        </nav>
        <div class="border-t border-default px-3 py-3">
          <p class="flex items-center justify-center gap-1 text-xs text-muted">
            <span>{{ $t('nav.madeWith') }}</span>
            <svg viewBox="0 0 24 24" fill="currentColor" class="size-3.5 shrink-0 text-red-500" aria-hidden="true">
            <path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" />
          </svg>
            <span class="sr-only">{{ $t('nav.love') }}</span>
            <span>{{ $t('nav.madeBy') }}</span>
            <a
              href="https://github.com/kmilo8346"
              target="_blank"
              rel="noopener noreferrer"
              class="font-bold text-highlighted underline-offset-2 hover:text-primary hover:underline"
            >
              kmilo
            </a>
          </p>
        </div>
      </aside>
      <main class="flex min-w-0 flex-1 flex-col overflow-y-auto">
        <slot />
      </main>
    </div>
  </div>
</template>
