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
      useCookie: false,
      fallbackLocale: 'es'
    }
  },
  css: ['~/assets/css/main.css'],
  nitro: {
    experimental: { tasks: true },
    scheduledTasks: {
      '* * * * *': ['feed:sync'],
      '17 3 * * *': ['snapshots:prune']
    }
  },
  fonts: {
    families: [{ name: 'Nunito', provider: 'google', weights: [400, 500, 600, 700, 800, 900] }]
  },
  compatibilityDate: '2025-07-15',
  devtools: { enabled: true }
})
