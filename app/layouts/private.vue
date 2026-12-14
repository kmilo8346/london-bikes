<script setup lang="ts">
const route = useRoute()
const { t } = useI18n()

const mobileNavOpen = ref(false)

watch(() => route.fullPath, () => {
  mobileNavOpen.value = false
})

const navItems = computed(() => [
  {
    label: t('nav.nearHome'),
    icon: 'i-lucide-home',
    to: '/near-home',
    active: route.path === '/near-home' || route.path.startsWith('/near-home/')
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
  <div class="flex h-dvh flex-col bg-default">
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
        body: 'p-3'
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
    </USlideover>
    <div class="flex min-h-0 flex-1">
      <aside class="hidden w-56 shrink-0 border-r border-default bg-elevated/40 px-3 py-4 md:block">
        <nav :aria-label="$t('nav.label')" class="flex flex-col gap-1">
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
      </aside>
      <main class="flex min-w-0 flex-1 flex-col overflow-y-auto">
        <slot />
      </main>
    </div>
  </div>
</template>
