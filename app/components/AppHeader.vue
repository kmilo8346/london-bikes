<script setup lang="ts">
import type { DropdownMenuItem } from '@nuxt/ui'

withDefaults(defineProps<{
  hideAuth?: boolean
}>(), {
  hideAuth: false
})

const auth = useAuthStore()
const { t } = useI18n()

const userInitial = computed(() => auth.user?.email.charAt(0).toUpperCase() ?? '?')
const logoTarget = computed(() => (auth.isAuthenticated ? '/near-home' : '/'))

const menuItems = computed<DropdownMenuItem[][]>(() => [[{
  label: t('header.logout'),
  icon: 'i-lucide-log-out',
  onSelect: () => auth.logout()
}]])
</script>

<template>
  <header class="flex h-16 shrink-0 items-center justify-between border-b border-default bg-default px-6">
    <NuxtLink :to="logoTarget" class="flex items-center gap-3">
      <UIcon name="i-lucide-bike" class="size-8 text-primary" />
      <div class="h-8 w-px bg-accented" />
      <span class="text-xl font-extrabold text-highlighted">{{ $t('app.title') }}</span>
    </NuxtLink>
    <div v-if="!hideAuth" class="flex items-center gap-3">
      <UDropdownMenu v-if="auth.isAuthenticated" :items="menuItems" :content="{ align: 'end' }">
        <UButton
          variant="ghost"
          color="neutral"
          trailing-icon="i-lucide-chevron-down"
          class="gap-2.5 font-semibold text-highlighted"
        >
          <UAvatar
            :text="userInitial"
            size="sm"
            :ui="{ root: 'bg-primary/15', fallback: 'font-bold text-primary' }"
          />
          <span class="max-w-48 truncate">{{ auth.user?.email }}</span>
        </UButton>
      </UDropdownMenu>
      <template v-else>
        <UButton to="/auth" variant="link" color="neutral" class="font-semibold text-highlighted">
          {{ $t('header.login') }}
        </UButton>
        <UButton :to="{ path: '/auth', query: { mode: 'signup' } }" variant="outline" color="primary">
          {{ $t('header.signup') }}
        </UButton>
      </template>
    </div>
  </header>
</template>
