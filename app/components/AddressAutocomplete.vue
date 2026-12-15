<script setup lang="ts">
import type { AddressSuggestion, ResolvedAddress } from '#shared/types/place'

const MIN_QUERY_LENGTH = 3
const DEBOUNCE_MS = 300

const props = withDefaults(
  defineProps<{
    modelValue: string
    placeholder?: string
    disabled?: boolean
  }>(),
  {
    placeholder: '',
    disabled: false,
  },
)

const emit = defineEmits<{
  'update:modelValue': [value: string]
  'select': [resolved: ResolvedAddress]
  'clear-selection': []
}>()

const { locale, t } = useI18n()
const listboxId = useId()

const containerRef = useTemplateRef<HTMLElement>('containerRef')
const suggestions = ref<AddressSuggestion[]>([])
const isOpen = ref(false)
const isSearching = ref(false)
const isResolving = ref(false)
const searchError = ref<string | null>(null)
const hasSearched = ref(false)
const highlightedIndex = ref(-1)
const sessionToken = ref<string | null>(null)

let debounceTimer: ReturnType<typeof setTimeout> | null = null
let abortController: AbortController | null = null

const isBusy = computed(() => isSearching.value || isResolving.value)
const showDropdown = computed(
  () =>
    isOpen.value &&
    (isSearching.value || suggestions.value.length > 0 || searchError.value !== null || hasSearched.value),
)
const activeOptionId = computed(() =>
  showDropdown.value && highlightedIndex.value >= 0 && highlightedIndex.value < suggestions.value.length
    ? optionId(highlightedIndex.value)
    : undefined,
)

function optionId(index: number): string {
  return `${listboxId}-option-${index}`
}

function ensureSessionToken(): string {
  if (!sessionToken.value) {
    sessionToken.value =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2)}`
  }
  return sessionToken.value
}

function cancelPendingSearch() {
  if (debounceTimer) {
    clearTimeout(debounceTimer)
    debounceTimer = null
  }
  if (abortController) {
    abortController.abort()
    abortController = null
  }
}

function reset() {
  cancelPendingSearch()
  suggestions.value = []
  isOpen.value = false
  isSearching.value = false
  isResolving.value = false
  searchError.value = null
  hasSearched.value = false
  highlightedIndex.value = -1
  sessionToken.value = null
}

defineExpose({ reset })

async function fetchSuggestions(query: string) {
  abortController = new AbortController()
  isSearching.value = true
  searchError.value = null

  try {
    const response = await $fetch<{ suggestions: AddressSuggestion[] }>('/api/places/autocomplete', {
      query: {
        q: query,
        sessionToken: ensureSessionToken(),
        lang: locale.value,
      },
      signal: abortController.signal,
    })
    suggestions.value = response.suggestions
    hasSearched.value = true
    highlightedIndex.value = response.suggestions.length > 0 ? 0 : -1
    isOpen.value = true
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') return
    if (typeof err === 'object' && err !== null && 'cause' in err) {
      const cause = (err as { cause?: unknown }).cause
      if (cause instanceof Error && cause.name === 'AbortError') return
    }
    suggestions.value = []
    hasSearched.value = false
    highlightedIndex.value = -1
    searchError.value = t('places.form.addressSearchError')
    isOpen.value = true
  } finally {
    isSearching.value = false
  }
}

function onInput(value: string) {
  emit('update:modelValue', value)
  emit('clear-selection')
  cancelPendingSearch()
  suggestions.value = []
  highlightedIndex.value = -1
  searchError.value = null
  hasSearched.value = false

  const trimmed = value.trim()
  if (trimmed.length < MIN_QUERY_LENGTH) {
    isOpen.value = false
    isSearching.value = false
    return
  }

  isOpen.value = true
  isSearching.value = true
  debounceTimer = setTimeout(() => {
    debounceTimer = null
    fetchSuggestions(trimmed)
  }, DEBOUNCE_MS)
}

async function selectSuggestion(suggestion: AddressSuggestion) {
  cancelPendingSearch()
  isResolving.value = true
  searchError.value = null

  try {
    const resolved = await $fetch<ResolvedAddress>('/api/places/details', {
      query: {
        placeId: suggestion.placeId,
        sessionToken: sessionToken.value ?? undefined,
        lang: locale.value,
      },
    })
    emit('update:modelValue', resolved.address)
    emit('select', resolved)
    suggestions.value = []
    isOpen.value = false
    hasSearched.value = false
    highlightedIndex.value = -1
    sessionToken.value = null
  } catch {
    searchError.value = t('places.form.addressSearchError')
    isOpen.value = true
  } finally {
    isResolving.value = false
  }
}

function scrollActiveOptionIntoView() {
  if (highlightedIndex.value < 0) return
  nextTick(() => {
    document.getElementById(optionId(highlightedIndex.value))?.scrollIntoView({ block: 'nearest' })
  })
}

function onKeydown(event: KeyboardEvent) {
  if (!isOpen.value) return

  if (event.key === 'Escape') {
    event.preventDefault()
    isOpen.value = false
    return
  }

  if (suggestions.value.length === 0) return

  if (event.key === 'ArrowDown') {
    event.preventDefault()
    highlightedIndex.value = (highlightedIndex.value + 1) % suggestions.value.length
    scrollActiveOptionIntoView()
  } else if (event.key === 'ArrowUp') {
    event.preventDefault()
    highlightedIndex.value =
      highlightedIndex.value <= 0 ? suggestions.value.length - 1 : highlightedIndex.value - 1
    scrollActiveOptionIntoView()
  } else if (event.key === 'Enter' && highlightedIndex.value >= 0) {
    const selected = suggestions.value[highlightedIndex.value]
    if (selected) {
      event.preventDefault()
      selectSuggestion(selected)
    }
  }
}

function onFocus() {
  if (suggestions.value.length > 0 || searchError.value) {
    isOpen.value = true
  }
}

function onDocumentClick(event: MouseEvent) {
  const target = event.target as Node | null
  if (containerRef.value && target && !containerRef.value.contains(target)) {
    isOpen.value = false
  }
}

onMounted(() => {
  document.addEventListener('click', onDocumentClick)
})

onBeforeUnmount(() => {
  cancelPendingSearch()
  document.removeEventListener('click', onDocumentClick)
})
</script>

<template>
  <div ref="containerRef" class="relative w-full">
    <UInput
      :model-value="props.modelValue"
      :placeholder="props.placeholder"
      :disabled="props.disabled || isResolving"
      size="lg"
      autocomplete="off"
      role="combobox"
      :aria-expanded="showDropdown"
      :aria-controls="showDropdown ? listboxId : undefined"
      :aria-activedescendant="activeOptionId"
      aria-autocomplete="list"
      class="w-full"
      @update:model-value="onInput"
      @keydown="onKeydown"
      @focus="onFocus"
    >
      <template v-if="isBusy" #trailing>
        <UIcon name="i-lucide-loader-circle" class="size-4 animate-spin text-muted" />
      </template>
    </UInput>

    <div
      v-if="showDropdown"
      :id="listboxId"
      role="listbox"
      class="mt-1.5 flex max-h-56 w-full flex-col overflow-hidden rounded-xl border border-default bg-default shadow-lg"
    >
      <div class="min-h-0 flex-1 overflow-y-auto">
        <div
          v-if="isSearching && suggestions.length === 0"
          class="px-3.5 py-3 text-sm text-muted"
        >
          {{ $t('places.form.addressSearching') }}
        </div>

      <div
        v-else-if="searchError"
        class="px-3.5 py-3 text-sm text-error"
      >
        {{ searchError }}
      </div>

      <ul v-else-if="suggestions.length > 0" class="divide-y divide-default py-1">
        <li
          v-for="(suggestion, index) in suggestions"
          :id="optionId(index)"
          :key="suggestion.placeId"
          role="option"
          :aria-selected="index === highlightedIndex"
        >
          <button
            type="button"
            class="flex w-full items-start gap-2.5 px-3.5 py-2.5 text-left transition-colors hover:bg-elevated"
            :class="index === highlightedIndex ? 'bg-elevated' : ''"
            @mousedown.prevent
            @pointermove="highlightedIndex = index"
            @click="selectSuggestion(suggestion)"
          >
            <UIcon name="i-lucide-map-pin" class="mt-0.5 size-4 shrink-0 text-primary" />
            <span class="min-w-0 flex-1">
              <span class="block truncate text-sm font-bold text-highlighted">
                {{ suggestion.mainText }}
              </span>
              <span
                v-if="suggestion.secondaryText"
                class="block truncate text-xs text-muted"
              >
                {{ suggestion.secondaryText }}
              </span>
            </span>
          </button>
        </li>
      </ul>

        <div
          v-else-if="hasSearched"
          class="px-3.5 py-3 text-sm text-muted"
        >
          {{ $t('places.form.addressNoResults') }}
        </div>
      </div>

      <GoogleMapsAttribution v-if="suggestions.length > 0" />
    </div>
  </div>
</template>
