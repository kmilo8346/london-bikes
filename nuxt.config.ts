// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  modules: ['@pinia/nuxt', '@nuxt/eslint', '@nuxt/ui', '@nuxtjs/i18n'],
  i18n: {
    defaultLocale: 'es',
    strategy: 'no_prefix',
    locales: [
      { code: 'es', name: 'Español', file: 'es.json' },
      { code: 'en', name: 'English', file: 'en.json' }
    ],
    detectBrowserLanguage: {
      useCookie: true,
      fallbackLocale: 'es'
    }
  },
  css: ['~/assets/css/main.css'],
  fonts: {
    families: [{ name: 'Nunito', provider: 'google', weights: [400, 500, 600, 700, 800, 900] }]
  },
  compatibilityDate: '2025-07-15',
  devtools: { enabled: true }
})
