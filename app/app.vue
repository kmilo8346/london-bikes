<script setup lang="ts">
const { locale, t } = useI18n()
const route = useRoute()
const requestUrl = useRequestURL({ xForwardedHost: true, xForwardedProto: true })
const runtimeConfig = useRuntimeConfig()

const siteOrigin = computed(() => {
  const configured = runtimeConfig.public.siteUrl?.trim().replace(/\/+$/, '')
  if (configured) return configured

  const isLocal = requestUrl.hostname === 'localhost' || requestUrl.hostname === '127.0.0.1'
  const protocol = isLocal ? requestUrl.protocol : 'https:'
  return `${protocol}//${requestUrl.host}`
})

const canonicalUrl = computed(() => `${siteOrigin.value}${route.path}`)
const ogImagePath = computed(() => (locale.value === 'en' ? '/og-image-en.png' : '/og-image.png'))
const ogImageUrl = computed(() => `${siteOrigin.value}${ogImagePath.value}`)

useHead({
  htmlAttrs: {
    lang: () => locale.value
  },
  titleTemplate: titleChunk => (titleChunk ? `${titleChunk} · ${t('app.title')}` : t('seo.defaultTitle')),
  link: [
    { rel: 'canonical', href: canonicalUrl }
  ]
})

useSeoMeta({
  description: () => t('seo.description'),
  ogType: 'website',
  ogSiteName: () => t('app.title'),
  ogTitle: () => t('seo.defaultTitle'),
  ogDescription: () => t('seo.description'),
  ogUrl: canonicalUrl,
  ogLocale: () => (locale.value === 'en' ? 'en_GB' : 'es_ES'),
  ogLocaleAlternate: () => (locale.value === 'en' ? 'es_ES' : 'en_GB'),
  ogImage: ogImageUrl,
  ogImageSecureUrl: ogImageUrl,
  ogImageType: 'image/png',
  ogImageWidth: 1200,
  ogImageHeight: 630,
  ogImageAlt: () => t('seo.imageAlt'),
  twitterCard: 'summary_large_image',
  twitterTitle: () => t('seo.defaultTitle'),
  twitterDescription: () => t('seo.description'),
  twitterImage: ogImageUrl,
  twitterImageAlt: () => t('seo.imageAlt')
})
</script>

<template>
  <UApp :toaster="{ position: 'top-right' }">
    <NuxtRouteAnnouncer />
    <NuxtLayout>
      <NuxtPage />
    </NuxtLayout>
  </UApp>
</template>
