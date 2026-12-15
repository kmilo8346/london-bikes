<script setup lang="ts">
import type { AddressSuggestion, Place, ResolvedAddress } from '#shared/types/place'
import type { TripPoint } from '#shared/types/trip'

const MIN_GOOGLE_QUERY_LENGTH = 3
const DEBOUNCE_MS = 300
const MAX_FAVORITES_SHOWN = 5

type Option =
  | { kind: 'favorite', key: string, place: Place }
  | { kind: 'google', key: string, suggestion: AddressSuggestion }
  | { kind: 'map', key: string }

const props = withDefaults(defineProps<{
  modelValue: TripPoint | null
  favorites: Place[]
  placeholder: string
  borderless?: boolean
}>(), {
  borderless: false,
})

const emit = defineEmits<{
  'update:modelValue': [value: TripPoint | null]
  'pickOnMap': []
}>()

const { locale, t } = useI18n()

function placeDisplayName(place: Place) {
  return place.isHome ? t('nearHome.form.defaultName') : place.name
}
const listboxId = useId()
const containerRef = useTemplateRef<HTMLElement>('containerRef')

const query = ref(props.modelValue?.label ?? '')
const isOpen = ref(false)
const suggestions = ref<AddressSuggestion[]>([])
const isSearching = ref(false)
const isResolving = ref(false)
const googleError = ref(false)
const highlighted = ref(0)
let sessionToken: string | null = null
let debounceTimer: ReturnType<typeof setTimeout> | null = null
let abortController: AbortController | null = null

let clearedByTyping = false

watch(() => props.modelValue, (value) => {
  if (!value && clearedByTyping) {
    clearedByTyping = false
    return
  }
  query.value = value?.label ?? ''
})

const trimmed = computed(() => query.value.trim())
const isShowingSelection = computed(() => !!props.modelValue && query.value === props.modelValue.label)

const favoriteMatches = computed(() => {
  const q = isShowingSelection.value ? '' : trimmed.value.toLowerCase()
  const list = q
    ? props.favorites.filter(p => placeDisplayName(p).toLowerCase().includes(q))
    : [...props.favorites].sort((a, b) => Number(b.isHome) - Number(a.isHome))
  return list.slice(0, MAX_FAVORITES_SHOWN)
})

const options = computed<Option[]>(() => [
  ...favoriteMatches.value.map(place => ({ kind: 'favorite' as const, key: `f-${place.id}`, place })),
  ...suggestions.value.map(suggestion => ({ kind: 'google' as const, key: `g-${suggestion.placeId}`, suggestion })),
  { kind: 'map' as const, key: 'map' },
])

const showGoogleSection = computed(() =>
  !isShowingSelection.value && trimmed.value.length >= MIN_GOOGLE_QUERY_LENGTH,
)

function optionId(index: number) {
  return `${listboxId}-${index}`
}

function indexOf(key: string) {
  return options.value.findIndex(o => o.key === key)
}

function cancelSearch() {
  if (debounceTimer) clearTimeout(debounceTimer)
  debounceTimer = null
  abortController?.abort()
  abortController = null
}

function ensureSessionToken() {
  sessionToken ??= typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`
  return sessionToken
}

async function fetchSuggestions(q: string) {
  abortController = new AbortController()
  isSearching.value = true
  googleError.value = false
  try {
    const res = await $fetch<{ suggestions: AddressSuggestion[] }>('/api/places/autocomplete', {
      query: { q, sessionToken: ensureSessionToken(), lang: locale.value },
      signal: abortController.signal,
    })
    suggestions.value = res.suggestions
  }
  catch (err) {
    if ((err as { name?: string })?.name === 'AbortError') return
    suggestions.value = []
    googleError.value = true
  }
  finally {
    isSearching.value = false
  }
}

function onInput(value: string) {
  query.value = value
  isOpen.value = true
  highlighted.value = 0
  if (props.modelValue) {
    clearedByTyping = true
    emit('update:modelValue', null)
  }
  cancelSearch()
  suggestions.value = []
  googleError.value = false
  const q = value.trim()
  if (q.length < MIN_GOOGLE_QUERY_LENGTH) {
    isSearching.value = false
    return
  }
  isSearching.value = true
  debounceTimer = setTimeout(() => fetchSuggestions(q), DEBOUNCE_MS)
}

function close() {
  isOpen.value = false
  if (!props.modelValue) return
  query.value = props.modelValue.label
}

async function choose(option: Option) {
  cancelSearch()
  if (option.kind === 'map') {
    isOpen.value = false
    emit('pickOnMap')
    return
  }
  if (option.kind === 'favorite') {
    const p = option.place
    emit('update:modelValue', { label: placeDisplayName(p), address: p.address, lat: p.lat, lng: p.lng, source: 'favorite', isHome: p.isHome })
    isOpen.value = false
    return
  }
  isResolving.value = true
  try {
    const resolved = await $fetch<ResolvedAddress>('/api/places/details', {
      query: { placeId: option.suggestion.placeId, sessionToken: sessionToken ?? undefined, lang: locale.value },
    })
    emit('update:modelValue', {
      label: option.suggestion.mainText,
      address: resolved.address,
      lat: resolved.lat,
      lng: resolved.lng,
      source: 'google',
    })
    sessionToken = null
    suggestions.value = []
    isOpen.value = false
  }
  catch {
    googleError.value = true
  }
  finally {
    isResolving.value = false
  }
}

function clear() {
  cancelSearch()
  query.value = ''
  suggestions.value = []
  emit('update:modelValue', null)
  isOpen.value = true
  containerRef.value?.querySelector('input')?.focus()
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    close()
    return
  }
  if (!isOpen.value) {
    if (event.key === 'ArrowDown') isOpen.value = true
    return
  }
  const count = options.value.length
  if (event.key === 'ArrowDown') {
    event.preventDefault()
    highlighted.value = (highlighted.value + 1) % count
  }
  else if (event.key === 'ArrowUp') {
    event.preventDefault()
    highlighted.value = (highlighted.value - 1 + count) % count
  }
  else if (event.key === 'Enter') {
    const option = options.value[highlighted.value]
    if (option) {
      event.preventDefault()
      choose(option)
    }
  }
}

function onFocus(event: FocusEvent) {
  isOpen.value = true
  highlighted.value = 0
  ;(event.target as HTMLInputElement | null)?.select()
}

function onDocumentPointerDown(event: PointerEvent) {
  const target = event.target as Node | null
  if (isOpen.value && containerRef.value && target && !containerRef.value.contains(target)) {
    close()
  }
}

onMounted(() => document.addEventListener('pointerdown', onDocumentPointerDown))
onBeforeUnmount(() => {
  cancelSearch()
  document.removeEventListener('pointerdown', onDocumentPointerDown)
})

const leadingIcon = computed(() => {
  if (props.modelValue?.isHome) return 'i-lucide-home'
  if (props.modelValue?.source === 'favorite') return 'i-lucide-bookmark'
  if (props.modelValue?.source === 'map') return 'i-lucide-map-pin'
  return props.modelValue ? 'i-lucide-map-pin' : 'i-lucide-search'
})
</script>

<template>
  <div ref="containerRef" class="relative w-full">
    <UInput
      :model-value="query"
      :placeholder="placeholder"
      :leading-icon="leadingIcon"
      :variant="borderless ? 'none' : 'outline'"
      size="lg"
      autocomplete="off"
      role="combobox"
      :aria-expanded="isOpen"
      :aria-controls="listboxId"
      :aria-activedescendant="isOpen ? optionId(highlighted) : undefined"
      aria-autocomplete="list"
      class="w-full"
      :ui="{ leadingIcon: modelValue ? 'text-primary' : '' }"
      @update:model-value="onInput"
      @focus="onFocus"
      @keydown="onKeydown"
    >
      <template #trailing>
        <UIcon v-if="isResolving" name="i-lucide-loader-circle" class="size-4 animate-spin text-muted" />
        <UButton
          v-else-if="query"
          variant="ghost"
          color="neutral"
          size="xs"
          icon="i-lucide-x"
          :aria-label="$t('plan.clear')"
          @click="clear"
        />
      </template>
    </UInput>

    <div
      v-if="isOpen"
      :id="listboxId"
      role="listbox"
      class="absolute inset-x-0 top-full z-50 mt-1.5 flex max-h-[min(24rem,60dvh)] flex-col overflow-hidden rounded-xl border border-default bg-default shadow-xl"
    >
      <div class="min-h-0 flex-1 overflow-y-auto py-1.5">
        <template v-if="favoriteMatches.length > 0">
        <p class="px-3.5 pb-1 pt-1.5 text-xs font-bold text-muted">
          {{ $t('plan.myPlaces') }}
        </p>
        <button
          v-for="place in favoriteMatches"
          :id="optionId(indexOf(`f-${place.id}`))"
          :key="place.id"
          type="button"
          role="option"
          :aria-selected="highlighted === indexOf(`f-${place.id}`)"
          class="mx-1.5 flex w-[calc(100%-0.75rem)] items-center gap-3 rounded-lg px-2.5 py-2 text-left transition-colors"
          :class="highlighted === indexOf(`f-${place.id}`) ? 'bg-primary/10' : 'hover:bg-elevated'"
          @mousedown.prevent
          @pointermove="highlighted = indexOf(`f-${place.id}`)"
          @click="choose({ kind: 'favorite', key: `f-${place.id}`, place })"
        >
          <UIcon :name="place.isHome ? 'i-lucide-home' : 'i-lucide-bookmark'" class="size-5 shrink-0" :class="place.isHome ? 'text-primary' : 'text-highlighted'" />
          <span class="min-w-0 flex-1">
            <span class="block truncate text-sm font-bold text-highlighted">{{ placeDisplayName(place) }}</span>
            <span class="block truncate text-xs text-muted">{{ place.address }}</span>
          </span>
        </button>
      </template>
      <p
        v-else-if="trimmed && !isShowingSelection && !showGoogleSection"
        class="px-3.5 py-2 text-xs text-muted"
      >
        {{ $t('plan.noFavoriteMatches') }}
      </p>

      <template v-if="showGoogleSection">
        <div class="mx-3.5 my-1.5 border-t border-default" />
        <p class="px-3.5 pb-1 pt-0.5 text-xs font-bold text-muted">
          {{ $t('plan.addresses') }}
        </p>
        <p v-if="isSearching && suggestions.length === 0" class="flex items-center gap-2 px-3.5 py-2 text-sm text-muted">
          <UIcon name="i-lucide-loader-circle" class="size-4 animate-spin" />
          {{ $t('places.form.addressSearching') }}
        </p>
        <p v-else-if="googleError" class="px-3.5 py-2 text-sm text-error">
          {{ $t('places.form.addressSearchError') }}
        </p>
        <p v-else-if="suggestions.length === 0" class="px-3.5 py-2 text-sm text-muted">
          {{ $t('places.form.addressNoResults') }}
        </p>
        <button
          v-for="s in suggestions"
          :id="optionId(indexOf(`g-${s.placeId}`))"
          :key="s.placeId"
          type="button"
          role="option"
          :aria-selected="highlighted === indexOf(`g-${s.placeId}`)"
          class="mx-1.5 flex w-[calc(100%-0.75rem)] items-center gap-3 rounded-lg px-2.5 py-2 text-left transition-colors"
          :class="highlighted === indexOf(`g-${s.placeId}`) ? 'bg-primary/10' : 'hover:bg-elevated'"
          @mousedown.prevent
          @pointermove="highlighted = indexOf(`g-${s.placeId}`)"
          @click="choose({ kind: 'google', key: `g-${s.placeId}`, suggestion: s })"
        >
          <UIcon name="i-lucide-map-pin" class="size-5 shrink-0 text-highlighted" />
          <span class="min-w-0 flex-1">
            <span class="block truncate text-sm font-bold text-highlighted">{{ s.mainText }}</span>
            <span v-if="s.secondaryText" class="block truncate text-xs text-muted">{{ s.secondaryText }}</span>
          </span>
        </button>
      </template>

      <div class="mx-3.5 my-1.5 border-t border-default" />
        <button
          :id="optionId(options.length - 1)"
          type="button"
          role="option"
          :aria-selected="highlighted === options.length - 1"
          class="mx-1.5 flex w-[calc(100%-0.75rem)] items-center gap-3 rounded-lg px-2.5 py-2.5 text-left text-sm font-bold text-primary transition-colors"
          :class="highlighted === options.length - 1 ? 'bg-primary/10' : 'hover:bg-elevated'"
          @mousedown.prevent
          @pointermove="highlighted = options.length - 1"
          @click="choose({ kind: 'map', key: 'map' })"
        >
          <UIcon name="i-lucide-locate" class="size-5 shrink-0" />
          {{ $t('plan.pickOnMap') }}
        </button>
      </div>

      <GoogleMapsAttribution v-if="showGoogleSection" />
    </div>
  </div>
</template>
