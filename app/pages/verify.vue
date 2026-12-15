<script setup lang="ts">
import type { FormError } from '@nuxt/ui'

definePageMeta({
  middleware: 'guest'
})

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const route = useRoute()
const auth = useAuthStore()
const { locale, t } = useI18n()

useHead({
  title: () => t('seo.pages.verify'),
})

useSeoMeta({
  robots: 'noindex, nofollow',
})

const email = computed(() => String(route.query.email ?? '').trim())
const hasValidEmail = computed(() => EMAIL_RE.test(email.value))
const authBackTo = computed(() => {
  const query: Record<string, string> = {}
  if (route.query.mode === 'signup') query.mode = 'signup'
  if (typeof route.query.redirect === 'string' && route.query.redirect) {
    query.redirect = route.query.redirect
  }
  return Object.keys(query).length ? { path: '/auth', query } : '/auth'
})

const verify = reactive({ code: [] as (number | undefined)[] })
const toast = useToast()
const verifyForm = useTemplateRef('verifyForm')

const isVerifying = ref(false)
const isResending = ref(false)
const cooldownSeconds = ref(0)
let cooldownTimer: ReturnType<typeof setInterval> | null = null

function clearCooldownTimer() {
  if (cooldownTimer !== null) {
    clearInterval(cooldownTimer)
    cooldownTimer = null
  }
}

function startCooldown(seconds = DEFAULT_RESEND_COOLDOWN_SECONDS) {
  clearCooldownTimer()
  cooldownSeconds.value = Math.max(0, Math.ceil(seconds))
  if (cooldownSeconds.value === 0) return
  cooldownTimer = setInterval(() => {
    cooldownSeconds.value = Math.max(0, cooldownSeconds.value - 1)
    if (cooldownSeconds.value === 0) {
      clearCooldownTimer()
    }
  }, 1000)
}

onUnmounted(clearCooldownTimer)

function validateVerify(state: typeof verify): FormError[] {
  return state.code.join('').length === 6
    ? []
    : [{ name: 'code', message: t('verify.errors.codeRequired') }]
}

async function onSubmit() {
  if (isVerifying.value || isResending.value || !hasValidEmail.value) return
  isVerifying.value = true
  try {
    const user = await $fetch<AuthUser>('/api/auth/verify-email', {
      method: 'POST',
      body: { email: email.value, code: verify.code.join('') }
    })
    auth.setUser(user)
  } catch (error) {
    if ((error as { statusCode?: number } | undefined)?.statusCode === 400) {
      verifyForm.value?.setErrors([{ name: 'code', message: t('verify.errors.invalidCode') }], 'code')
    } else {
      toast.add({
        title: t('auth.errors.submitFailed'),
        description: t('auth.errors.submitFailedHint'),
        icon: 'i-lucide-circle-alert',
        color: 'error'
      })
    }
    return
  } finally {
    isVerifying.value = false
  }
  await navigateTo(resolveAuthRedirect(route.query.redirect))
}

async function resend() {
  if (isResending.value || isVerifying.value || cooldownSeconds.value > 0 || !hasValidEmail.value) return
  isResending.value = true
  try {
    await $fetch('/api/auth/resend-verification', { method: 'POST', body: { email: email.value, locale: locale.value } })
  } catch (error) {
    const action = resolveResendError(error)
    if (action.type === 'rateLimited') {
      startCooldown(action.retryAfter)
      toast.add({
        title: t('verify.errors.tooManyRequests'),
        description: t('verify.errors.tooManyRequestsHint'),
        icon: 'i-lucide-clock',
        color: 'warning'
      })
    } else if (action.type === 'invalidEmail') {
      toast.add({
        title: t('verify.errors.invalidEmail'),
        description: t('verify.errors.invalidEmailHint'),
        icon: 'i-lucide-circle-alert',
        color: 'error'
      })
    } else {
      toast.add({
        title: t('auth.errors.submitFailed'),
        description: t('auth.errors.submitFailedHint'),
        icon: 'i-lucide-circle-alert',
        color: 'error'
      })
    }
    return
  } finally {
    isResending.value = false
  }

  verify.code = []
  verifyForm.value?.clear('code')
  startCooldown(DEFAULT_RESEND_COOLDOWN_SECONDS)
  toast.add({
    title: t('verify.resent'),
    description: t('verify.resentHint'),
    icon: 'i-lucide-mail-check',
    color: 'success'
  })
}
</script>

<template>
  <div class="flex min-h-dvh flex-col bg-default">
    <AppHeader hide-auth />
    <div class="px-6 pt-6">
      <UButton
        :to="authBackTo"
        variant="link"
        color="neutral"
        icon="i-lucide-arrow-left"
        class="-ml-2 font-semibold text-highlighted"
      >
        {{ $t('common.back') }}
      </UButton>
    </div>

    <div class="flex flex-1 items-center justify-center px-4 py-10">
      <div v-if="!hasValidEmail" class="w-full max-w-sm text-center">
        <div class="mx-auto flex size-14 items-center justify-center rounded-full bg-primary/10">
          <UIcon name="i-lucide-mail-warning" class="size-7 text-primary" />
        </div>
        <h1 class="mt-4 text-3xl font-extrabold text-highlighted">{{ $t('verify.missingEmailTitle') }}</h1>
        <p class="mt-2 text-sm text-muted">
          {{ $t('verify.missingEmailHint') }}
        </p>
        <UButton :to="authBackTo" block size="lg" color="primary" class="mt-8">
          {{ $t('verify.backToAuth') }}
        </UButton>
      </div>

      <div v-else class="w-full max-w-sm">
        <div class="text-center">
          <div class="mx-auto flex size-14 items-center justify-center rounded-full bg-primary/10">
            <UIcon name="i-lucide-mail-check" class="size-7 text-primary" />
          </div>
          <h1 class="mt-4 text-3xl font-extrabold text-highlighted">{{ $t('verify.title') }}</h1>
          <p class="mt-2 text-sm text-muted">
            {{ $t('verify.subtitle') }}
            <span class="font-bold text-highlighted">{{ email }}</span>
          </p>
        </div>

        <UForm ref="verifyForm" :state="verify" :validate="validateVerify" :validate-on="[]" class="mt-8 space-y-6" @submit="onSubmit">
          <UFormField name="code" :ui="{ root: 'flex justify-center', error: 'text-center' }">
            <UPinInput
              v-model="verify.code"
              :length="6"
              type="number"
              otp
              autofocus
              size="xl"
              @update:model-value="verifyForm?.clear('code')"
            />
          </UFormField>
          <UButton type="submit" block size="lg" color="primary" :loading="isVerifying" :disabled="isResending">
            {{ $t('verify.submit') }}
          </UButton>
        </UForm>

        <p class="mt-6 text-center text-sm text-highlighted">
          {{ $t('verify.noCode') }}
          <button
            type="button"
            :disabled="isResending || isVerifying || cooldownSeconds > 0"
            class="font-bold text-primary underline disabled:cursor-not-allowed disabled:opacity-50 disabled:no-underline"
            @click="resend"
          >
            <template v-if="isResending">{{ $t('verify.resending') }}</template>
            <template v-else-if="cooldownSeconds > 0">{{ $t('verify.resendIn', { seconds: cooldownSeconds }) }}</template>
            <template v-else>{{ $t('verify.resend') }}</template>
          </button>
        </p>
      </div>
    </div>
  </div>
</template>
