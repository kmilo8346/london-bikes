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

const menuItems = computed<DropdownMenuItem[][]>(() => [[
  ...(auth.user?.email
    ? [{
        label: auth.user.email,
        type: 'label' as const,
        class: 'sm:hidden text-muted truncate'
      }]
    : []),
  {
    label: t('header.logout'),
    icon: 'i-lucide-log-out',
    onSelect: () => auth.logout()
  }
]])
</script>

<template>
  <header class="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-default bg-default px-3 sm:h-16 sm:px-6">
    <div class="flex min-w-0 items-center gap-2 sm:gap-3">
      <slot name="leading" />
      <NuxtLink :to="logoTarget" class="flex min-w-0 items-center gap-2 sm:gap-3">
        <UIcon name="i-lucide-bike" class="size-6 shrink-0 text-primary sm:size-8" />
        <div class="h-6 w-px shrink-0 bg-accented sm:h-8" />
        <span class="truncate text-base font-extrabold text-highlighted sm:text-xl">{{ $t('app.title') }}</span>
      </NuxtLink>
    </div>
    <div v-if="!hideAuth" class="flex shrink-0 items-center gap-2 sm:gap-3">
      <UDropdownMenu v-if="auth.isAuthenticated" :items="menuItems" :content="{ align: 'end' }">
        <UButton
          variant="ghost"
          color="neutral"
          trailing-icon="i-lucide-chevron-down"
          class="gap-1.5 px-1.5 font-semibold text-highlighted sm:gap-2.5 sm:px-2.5"
        >
          <UAvatar
            :text="userInitial"
            size="sm"
            :ui="{ root: 'bg-primary/15', fallback: 'font-bold text-primary' }"
          />
          <span class="hidden max-w-48 truncate sm:inline">{{ auth.user?.email }}</span>
        </UButton>
      </UDropdownMenu>
      <template v-else>
        <UButton to="/auth" variant="outline" color="primary" size="sm" class="sm:hidden">
          {{ $t('header.enter') }}
        </UButton>
        <div class="hidden items-center gap-3 sm:flex">
          <UButton to="/auth" variant="link" color="neutral" class="font-semibold text-highlighted">
            {{ $t('header.login') }}
          </UButton>
          <UButton :to="{ path: '/auth', query: { mode: 'signup' } }" variant="outline" color="primary">
            {{ $t('header.signup') }}
          </UButton>
        </div>
      </template>
    </div>
  </header>
</template>
