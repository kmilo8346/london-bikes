// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  modules: ['@pinia/nuxt', '@nuxt/eslint', '@nuxt/ui', '@nuxtjs/i18n'],
  runtimeConfig: {
    public: {
      siteUrl: process.env.NUXT_PUBLIC_SITE_URL || ''
    }
  },
  app: {
    head: {
      charset: 'utf-8',
      viewport: 'width=device-width, initial-scale=1',
      meta: [
        { name: 'theme-color', content: '#0d9488' },
        { name: 'application-name', content: 'London en bici' },
        { name: 'apple-mobile-web-app-title', content: 'London en bici' }
      ],
      link: [
        { rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' },
        { rel: 'icon', type: 'image/png', sizes: '32x32', href: '/favicon-32x32.png' },
        { rel: 'icon', type: 'image/x-icon', href: '/favicon.ico' },
        { rel: 'apple-touch-icon', sizes: '180x180', href: '/apple-touch-icon.png' },
        { rel: 'manifest', href: '/site.webmanifest' }
      ]
    }
  },
  i18n: {
    defaultLocale: 'es',
    strategy: 'no_prefix',
    locales: [
      { code: 'es', name: 'Español', file: 'es.json' },
      { code: 'en', name: 'English', file: 'en.json' }
    ],
    detectBrowserLanguage: {
      useCookie: false,
      // @nuxtjs/i18n v10 still reads cookieKey when useCookie is false;
      // use an unused key so stale i18n_redirected cookies don't override Accept-Language.
      cookieKey: 'i18n_unused',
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
