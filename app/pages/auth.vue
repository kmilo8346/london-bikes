<script setup lang="ts">
import type { FormError } from '@nuxt/ui'

definePageMeta({
  middleware: 'guest'
})

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const { locale, t } = useI18n()

const tabItems = computed(() => [
  { label: t('auth.login.tab'), value: 'login', slot: 'login' as const },
  { label: t('auth.signup.tab'), value: 'signup', slot: 'signup' as const }
])

const mode = computed<string>({
  get: () => (route.query.mode === 'signup' ? 'signup' : 'login'),
  set: (value) => {
    const query = { ...route.query }
    if (value === 'signup') query.mode = 'signup'
    else delete query.mode
    router.replace({ query })
  }
})

useHead({
  title: () => t(mode.value === 'signup' ? 'seo.pages.signup' : 'seo.pages.login'),
})

const login = reactive({ email: '', password: '' })
const signup = reactive({ email: '', password: '', confirmPassword: '' })
const showPassword = reactive({ login: false, signup: false, confirm: false })

const toast = useToast()
const loginForm = useTemplateRef('loginForm')
const signupForm = useTemplateRef('signupForm')

function clearSignupPasswordErrors() {
  signupForm.value?.clear('password')
  signupForm.value?.clear('confirmPassword')
}

function showErrorToast(title: string, description: string) {
  toast.add({ title, description, icon: 'i-lucide-circle-alert', color: 'error' })
}

async function onSubmit(kind: 'login' | 'signup') {
  const body = kind === 'login'
    ? { email: login.email, password: login.password, locale: locale.value }
    : { email: signup.email, password: signup.password, locale: locale.value }
  let verificationRequired = kind === 'signup'
  try {
    if (kind === 'login') {
      const res = await $fetch('/api/auth/login', { method: 'POST', body })
      if ('verificationRequired' in res && res.verificationRequired) {
        verificationRequired = true
      } else if ('id' in res && 'email' in res) {
        verificationRequired = false
        auth.setUser({ id: res.id, email: res.email })
      }
    } else {
      await $fetch('/api/auth/signup', { method: 'POST', body })
    }
  } catch (error) {
    const action = resolveAuthError(kind, error)
    if (action.type === 'invalidCredentials') {
      showErrorToast(t('auth.errors.invalidCredentials'), t('auth.errors.invalidCredentialsHint'))
    } else if (action.type === 'emailTaken') {
      signupForm.value?.setErrors([{ name: 'email', message: t('auth.errors.emailTaken') }], 'email')
    } else {
      showErrorToast(t('auth.errors.submitFailed'), t('auth.errors.submitFailedHint'))
    }
    return
  }
  if (verificationRequired) {
    const query: Record<string, string> = { email: body.email }
    if (kind === 'signup') query.mode = 'signup'
    if (typeof route.query.redirect === 'string' && route.query.redirect) {
      query.redirect = route.query.redirect
    }
    await navigateTo({ path: '/verify', query })
    return
  }
  await navigateTo(resolveAuthRedirect(route.query.redirect))
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const MIN_PASSWORD_LENGTH = 8

function validateAuth(state: { email: string; password: string }): FormError[] {
  const errors: FormError[] = []
  if (!state.email) errors.push({ name: 'email', message: t('auth.errors.emailRequired') })
  else if (!EMAIL_RE.test(state.email)) errors.push({ name: 'email', message: t('auth.errors.emailInvalid') })
  if (!state.password) errors.push({ name: 'password', message: t('auth.errors.passwordRequired') })
  return errors
}

function validateSignup(state: typeof signup): FormError[] {
  const errors = validateAuth(state)
  if (state.password && state.password.length < MIN_PASSWORD_LENGTH) {
    errors.push({ name: 'password', message: t('auth.errors.passwordTooShort', { min: MIN_PASSWORD_LENGTH }) })
  }
  if (!state.confirmPassword) {
    errors.push({ name: 'confirmPassword', message: t('auth.errors.confirmRequired') })
  } else if (state.confirmPassword !== state.password) {
    errors.push({ name: 'confirmPassword', message: t('auth.errors.passwordMismatch') })
  }
  return errors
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
        <h1 class="text-center text-3xl font-extrabold text-highlighted">{{ $t('auth.welcome') }}</h1>

        <UTabs
          v-model="mode"
          :items="tabItems"
          variant="link"
          :unmount-on-hide="false"
          :ui="{ trigger: 'grow data-[state=inactive]:font-semibold data-[state=inactive]:text-highlighted in-[[data-slot=list]:not(:has([data-slot=indicator]))]:data-[state=active]:after:h-[3px]', indicator: 'h-[3px]', content: 'mt-8' }"
          class="mt-8 w-full"
        >
          <template #login>
            <UForm ref="loginForm" :state="login" :validate="validateAuth" :validate-on="[]" class="space-y-4" @submit="onSubmit('login')">
              <UFormField :label="$t('auth.email')" name="email">
                <UInput
                  v-model="login.email"
                  type="email"
                  autocomplete="email"
                  :placeholder="$t('auth.emailPlaceholder')"
                  class="w-full"
                  @update:model-value="loginForm?.clear('email')"
                />
              </UFormField>
              <UFormField :label="$t('auth.password')" name="password">
                <UInput
                  v-model="login.password"
                  :type="showPassword.login ? 'text' : 'password'"
                  autocomplete="current-password"
                  :placeholder="$t('auth.login.passwordPlaceholder')"
                  class="w-full"
                  @update:model-value="loginForm?.clear('password')"
                >
                  <template #trailing>
                    <UButton
                      color="neutral"
                      variant="link"
                      size="sm"
                      tabindex="-1"
                      :icon="showPassword.login ? 'i-lucide-eye-off' : 'i-lucide-eye'"
                      :aria-label="showPassword.login ? $t('auth.hidePassword') : $t('auth.showPassword')"
                      @click="showPassword.login = !showPassword.login"
                    />
                  </template>
                </UInput>
              </UFormField>
              <UButton type="submit" block size="lg" color="primary" loading-auto class="mt-6">
                {{ $t('auth.login.submit') }}
              </UButton>
            </UForm>
            <p class="mt-6 text-center text-sm text-highlighted">
              {{ $t('auth.login.footer') }}
              <button type="button" class="font-bold text-primary underline" @click="mode = 'signup'">
                {{ $t('auth.signup.tab') }}
              </button>
            </p>
          </template>

          <template #signup>
            <UForm ref="signupForm" :state="signup" :validate="validateSignup" :validate-on="[]" class="space-y-4" @submit="onSubmit('signup')">
              <UFormField :label="$t('auth.email')" name="email">
                <UInput
                  v-model="signup.email"
                  type="email"
                  autocomplete="email"
                  :placeholder="$t('auth.emailPlaceholder')"
                  class="w-full"
                  @update:model-value="signupForm?.clear('email')"
                />
              </UFormField>
              <UFormField :label="$t('auth.password')" name="password">
                <UInput
                  v-model="signup.password"
                  :type="showPassword.signup ? 'text' : 'password'"
                  autocomplete="new-password"
                  :placeholder="$t('auth.signup.passwordPlaceholder', { min: MIN_PASSWORD_LENGTH })"
                  class="w-full"
                  @update:model-value="clearSignupPasswordErrors"
                >
                  <template #trailing>
                    <UButton
                      color="neutral"
                      variant="link"
                      size="sm"
                      tabindex="-1"
                      :icon="showPassword.signup ? 'i-lucide-eye-off' : 'i-lucide-eye'"
                      :aria-label="showPassword.signup ? $t('auth.hidePassword') : $t('auth.showPassword')"
                      @click="showPassword.signup = !showPassword.signup"
                    />
                  </template>
                </UInput>
              </UFormField>
              <UFormField :label="$t('auth.confirmPassword')" name="confirmPassword">
                <UInput
                  v-model="signup.confirmPassword"
                  :type="showPassword.confirm ? 'text' : 'password'"
                  autocomplete="new-password"
                  :placeholder="$t('auth.signup.confirmPasswordPlaceholder')"
                  class="w-full"
                  @update:model-value="signupForm?.clear('confirmPassword')"
                >
                  <template #trailing>
                    <UButton
                      color="neutral"
                      variant="link"
                      size="sm"
                      tabindex="-1"
                      :icon="showPassword.confirm ? 'i-lucide-eye-off' : 'i-lucide-eye'"
                      :aria-label="showPassword.confirm ? $t('auth.hidePassword') : $t('auth.showPassword')"
                      @click="showPassword.confirm = !showPassword.confirm"
                    />
                  </template>
                </UInput>
              </UFormField>
              <UButton type="submit" block size="lg" color="primary" loading-auto class="mt-6">
                {{ $t('auth.signup.submit') }}
              </UButton>
            </UForm>
            <p class="mt-6 text-center text-sm text-highlighted">
              {{ $t('auth.signup.footer') }}
              <button type="button" class="font-bold text-primary underline" @click="mode = 'login'">
                {{ $t('auth.login.tab') }}
              </button>
            </p>
          </template>
        </UTabs>
      </div>
    </div>
  </div>
</template>
