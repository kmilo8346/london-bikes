<script setup lang="ts">
import type { FormError } from '@nuxt/ui'

definePageMeta({
  middleware: 'guest'
})

const route = useRoute()
const auth = useAuthStore()
const { t } = useI18n()

const email = computed(() => String(route.query.email ?? ''))

const verify = reactive({ code: [] as (number | undefined)[] })
const toast = useToast()
const verifyForm = useTemplateRef('verifyForm')

function validateVerify(state: typeof verify): FormError[] {
  return state.code.join('').length === 6
    ? []
    : [{ name: 'code', message: t('verify.errors.codeRequired') }]
}

async function onSubmit() {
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
  }
  await navigateTo(resolveAuthRedirect(route.query.redirect))
}

function resend() {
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
        to="/"
        variant="link"
        color="neutral"
        icon="i-lucide-arrow-left"
        class="-ml-2 font-semibold text-highlighted"
      >
        {{ $t('common.backToMap') }}
      </UButton>
    </div>

    <div class="flex flex-1 items-center justify-center px-4 py-10">
      <div class="w-full max-w-sm">
        <div class="text-center">
          <div class="mx-auto flex size-14 items-center justify-center rounded-full bg-primary/10">
            <UIcon name="i-lucide-mail-check" class="size-7 text-primary" />
          </div>
          <h1 class="mt-4 text-3xl font-extrabold text-highlighted">{{ $t('verify.title') }}</h1>
          <p class="mt-2 text-sm text-muted">
            {{ $t('verify.subtitle') }}
            <span v-if="email" class="font-bold text-highlighted">{{ email }}</span>
          </p>
        </div>

        <UForm ref="verifyForm" :state="verify" :validate="validateVerify" class="mt-8 space-y-6" @submit="onSubmit">
          <UFormField name="code" :ui="{ root: 'flex justify-center', error: 'text-center' }">
            <UPinInput v-model="verify.code" :length="6" type="number" otp autofocus size="xl" />
          </UFormField>
          <UButton type="submit" block size="lg" color="primary" loading-auto>
            {{ $t('verify.submit') }}
          </UButton>
        </UForm>

        <p class="mt-6 text-center text-sm text-highlighted">
          {{ $t('verify.noCode') }}
          <button type="button" class="font-bold text-primary underline" @click="resend">
            {{ $t('verify.resend') }}
          </button>
        </p>
      </div>
    </div>
  </div>
</template>
