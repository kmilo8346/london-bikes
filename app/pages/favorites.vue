<script setup lang="ts">
import type { FavoritesEnvelope, Place } from '#shared/types/place'
import type { PlaceFormPayload } from '~/components/PlaceFormModal.vue'

definePageMeta({
  layout: 'private',
  middleware: 'auth',
})

const PAGE_LIMIT = 10
const ERROR_TOAST_DURATION_MS = 5000
const HIGHLIGHT_DURATION_MS = 1600

const { t } = useI18n()
const toast = useToast()

const home = ref<Place | null>(null)
const places = ref<Place[]>([])
const nextCursor = ref<string | null>(null)
const hasMore = ref(false)
const isInitialLoading = ref(true)
const initialLoadError = ref(false)
const isLoadingMore = ref(false)

const formOpen = ref(false)
const formHomeOnly = ref(false)
const isSaving = ref(false)
const editingPlace = ref<Place | null>(null)

const pendingDelete = ref<Place | null>(null)
const isDeleting = ref(false)
const highlightedId = ref<string | null>(null)
let highlightTimer: ReturnType<typeof setTimeout> | null = null

const sentinelRef = useTemplateRef<HTMLElement>('sentinelRef')
let observer: IntersectionObserver | null = null

const deleteOpen = computed({
  get: () => pendingDelete.value !== null,
  set: (value: boolean) => {
    if (!value && !isDeleting.value) {
      pendingDelete.value = null
    }
  },
})

const pendingDeleteName = computed(() => {
  if (!pendingDelete.value) return ''
  return pendingDelete.value.isHome ? t('nearHome.form.defaultName') : pendingDelete.value.name
})

const pendingDeleteMessage = computed(() =>
  pendingDelete.value?.isHome
    ? t('places.deleteConfirm.homeMessage')
    : t('places.deleteConfirm.message'),
)

function onBeforeLeave(el: Element) {
  const htmlEl = el as HTMLElement
  htmlEl.style.top = `${htmlEl.offsetTop}px`
  htmlEl.style.width = `${htmlEl.offsetWidth}px`
}

function flashHighlight(id: string) {
  if (highlightTimer) {
    clearTimeout(highlightTimer)
  }
  highlightedId.value = id
  highlightTimer = setTimeout(() => {
    highlightedId.value = null
    highlightTimer = null
  }, HIGHLIGHT_DURATION_MS)
}

function showErrorToast(title: string) {
  toast.add({
    title,
    description: t('places.errors.tryAgainHint'),
    icon: 'i-lucide-circle-alert',
    color: 'error',
    duration: ERROR_TOAST_DURATION_MS,
  })
}

function appendUniquePlaces(incoming: Place[]) {
  const existingIds = new Set(places.value.map(item => item.id))
  const fresh = incoming.filter(item => !existingIds.has(item.id))
  if (fresh.length > 0) {
    places.value = [...places.value, ...fresh]
  }
}

async function fetchInitialPlaces() {
  isInitialLoading.value = true
  initialLoadError.value = false

  try {
    const response = await $fetch<FavoritesEnvelope>('/api/favorites', {
      query: { limit: PAGE_LIMIT },
    })
    home.value = response.home
    places.value = response.data
    hasMore.value = response.metaData.hasMore
    nextCursor.value = response.metaData.nextCursor
  }
  catch {
    initialLoadError.value = true
  }
  finally {
    isInitialLoading.value = false
  }

  await nextTick()
  setupObserver()
  checkLoadMoreIfVisible()
}

async function loadMore() {
  if (isInitialLoading.value || isLoadingMore.value || !hasMore.value || !nextCursor.value) {
    return
  }

  isLoadingMore.value = true
  let succeeded = false
  try {
    const response = await $fetch<FavoritesEnvelope>('/api/favorites', {
      query: {
        limit: PAGE_LIMIT,
        cursor: nextCursor.value,
      },
    })
    appendUniquePlaces(response.data)
    hasMore.value = response.metaData.hasMore
    nextCursor.value = response.metaData.nextCursor
    succeeded = true
  }
  catch {
    showErrorToast(t('places.errors.loadMoreFailed'))
  }
  finally {
    isLoadingMore.value = false
  }

  if (succeeded) {
    await nextTick()
    checkLoadMoreIfVisible()
  }
}

function checkLoadMoreIfVisible() {
  if (!hasMore.value || isLoadingMore.value || !sentinelRef.value) return
  const rect = sentinelRef.value.getBoundingClientRect()
  if (rect.top <= window.innerHeight + 120) {
    loadMore()
  }
}

function setupObserver() {
  observer?.disconnect()
  observer = null

  if (!sentinelRef.value || typeof IntersectionObserver === 'undefined') return

  observer = new IntersectionObserver(
    (entries) => {
      if (entries.some(entry => entry.isIntersecting)) {
        loadMore()
      }
    },
    { rootMargin: '120px 0px' },
  )
  observer.observe(sentinelRef.value)
}

watch(sentinelRef, () => {
  setupObserver()
})

onMounted(() => {
  fetchInitialPlaces()
})

onBeforeUnmount(() => {
  observer?.disconnect()
  observer = null
  if (highlightTimer) {
    clearTimeout(highlightTimer)
    highlightTimer = null
  }
})

function openHomeModal() {
  editingPlace.value = home.value
  formHomeOnly.value = true
  formOpen.value = true
}

function openAddModal() {
  editingPlace.value = null
  formHomeOnly.value = false
  formOpen.value = true
}

function openEditModal(place: Place) {
  editingPlace.value = place
  formHomeOnly.value = place.isHome
  formOpen.value = true
}

async function handleSave(payload: PlaceFormPayload) {
  if (isSaving.value) return
  isSaving.value = true

  const target = editingPlace.value
  const isHomeSave = formHomeOnly.value

  try {
    if (isHomeSave) {
      const saved = target
        ? await $fetch<Place>(`/api/favorites/${target.id}`, {
            method: 'PATCH',
            body: payload,
          })
        : await $fetch<Place>('/api/favorites', {
            method: 'POST',
            body: payload,
          })
      home.value = saved
      flashHighlight(saved.id)
    }
    else if (target) {
      const updated = await $fetch<Place>(`/api/favorites/${target.id}`, {
        method: 'PATCH',
        body: payload,
      })
      places.value = places.value.map(item => (item.id === updated.id ? updated : item))
      flashHighlight(updated.id)
    }
    else {
      const created = await $fetch<Place>('/api/favorites', {
        method: 'POST',
        body: payload,
      })
      places.value = [created, ...places.value]
      flashHighlight(created.id)
    }
    formOpen.value = false
  }
  catch {
    showErrorToast(target ? t('places.errors.updateFailed') : t('places.errors.createFailed'))
  }
  finally {
    isSaving.value = false
  }
}

function requestDelete(place: Place) {
  pendingDelete.value = place
}

async function confirmDelete() {
  if (!pendingDelete.value || isDeleting.value) return
  const target = pendingDelete.value
  isDeleting.value = true

  try {
    await $fetch(`/api/favorites/${target.id}`, {
      method: 'DELETE',
    })
    if (target.isHome) {
      home.value = null
    }
    else {
      places.value = places.value.filter(item => item.id !== target.id)
    }
    pendingDelete.value = null
  }
  catch {
    showErrorToast(t('places.errors.deleteFailed'))
  }
  finally {
    isDeleting.value = false
  }

  await nextTick()
  checkLoadMoreIfVisible()
}
</script>

<template>
  <div class="mx-auto flex w-full max-w-3xl flex-1 flex-col px-4 py-5 md:px-8 md:py-8">
    <div class="flex flex-col gap-3 md:flex-row md:items-start md:justify-between md:gap-4">
      <div>
        <h1 class="text-2xl font-extrabold text-highlighted md:text-3xl">
          {{ $t('places.title') }}
        </h1>
        <p class="mt-1 text-sm text-muted md:hidden">
          {{ $t('places.mobileSubtitle') }}
        </p>
        <p class="mt-1 hidden text-base text-muted md:block">
          {{ $t('places.subtitle') }}
        </p>
      </div>
      <UButton
        icon="i-lucide-plus"
        color="primary"
        size="lg"
        class="w-full justify-center md:w-auto md:shrink-0"
        @click="openAddModal"
      >
        {{ $t('places.add') }}
      </UButton>
    </div>

    <div v-if="isInitialLoading" class="flex flex-1 items-center justify-center py-12">
      <AppLoading :label="$t('places.loading')" />
    </div>

    <div v-else-if="initialLoadError" class="flex flex-1 items-center justify-center py-12">
      <AppError
        :title="$t('places.loadErrorTitle')"
        :message="$t('places.loadErrorMessage')"
        @retry="fetchInitialPlaces"
      />
    </div>

    <div v-else class="mt-5 flex flex-1 flex-col gap-3.5 md:mt-6 md:gap-4">
      <Transition name="home-slot" mode="out-in">
        <PlaceCard
          v-if="home"
          :key="home.id"
          :place="home"
          :highlighted="highlightedId === home.id"
          @edit="openEditModal"
          @delete="requestDelete"
        />
        <article
          v-else
          key="home-empty"
          class="rounded-xl border border-dashed border-default bg-default transition-colors hover:border-accented"
        >
          <div class="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:gap-4 md:px-5 md:py-4">
            <div class="flex items-start gap-3.5 sm:min-w-0 sm:flex-1 sm:items-center md:gap-4">
              <UIcon
                name="i-lucide-home"
                class="mt-0.5 size-6 shrink-0 text-primary sm:mt-0 md:size-7"
              />
              <div class="min-w-0 flex-1">
                <h2 class="truncate text-base font-bold text-highlighted md:text-lg">
                  {{ $t('nearHome.form.defaultName') }}
                </h2>
                <p class="mt-0.5 text-sm text-muted md:text-base">
                  {{ $t('places.homeEmptyHint') }}
                </p>
              </div>
            </div>
            <UButton
              icon="i-lucide-plus"
              variant="outline"
              color="primary"
              size="md"
              class="w-full justify-center sm:w-auto sm:shrink-0"
              @click="openHomeModal"
            >
              {{ $t('places.homeSetupAction') }}
            </UButton>
          </div>
        </article>
      </Transition>

      <div class="relative flex flex-1 flex-col">
        <TransitionGroup
          name="place-list"
          tag="div"
          class="relative flex flex-col gap-3.5 md:gap-4"
          @before-leave="onBeforeLeave"
        >
          <PlaceCard
            v-for="place in places"
            :key="place.id"
            :place="place"
            :highlighted="highlightedId === place.id"
            @edit="openEditModal"
            @delete="requestDelete"
          />
        </TransitionGroup>

        <div
          v-if="isLoadingMore"
          class="flex items-center justify-center gap-2 py-4 text-sm text-muted"
          role="status"
          aria-live="polite"
        >
          <UIcon name="i-lucide-loader-circle" class="size-4 animate-spin text-primary" />
          <span>{{ $t('places.loadingMore') }}</span>
        </div>

        <div
          v-if="hasMore"
          ref="sentinelRef"
          aria-hidden="true"
          class="h-1 w-full"
        />

        <Transition name="home-slot">
          <div v-if="!places.length" class="flex flex-1 items-center justify-center">
            <AppEmpty
              icon="i-lucide-bookmark"
              :title="$t('places.emptyTitle')"
              :message="$t('places.emptyMessage')"
            >
              <UButton icon="i-lucide-plus" color="primary" @click="openAddModal">
                {{ $t('places.add') }}
              </UButton>
            </AppEmpty>
          </div>
        </Transition>
      </div>
    </div>

    <PlaceFormModal
      v-model:open="formOpen"
      :place="editingPlace"
      :saving="isSaving"
      :home-only="formHomeOnly"
      @save="handleSave"
    />

    <UModal
      v-model:open="deleteOpen"
      :dismissible="!isDeleting"
      :close="!isDeleting"
      :title="$t('places.deleteConfirm.title', { name: pendingDeleteName })"
      :description="pendingDeleteMessage"
      :ui="{ title: 'text-lg font-extrabold text-highlighted' }"
    >
      <template #footer>
        <div class="flex w-full flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <UButton
            variant="outline"
            color="neutral"
            :disabled="isDeleting"
            class="w-full justify-center sm:w-auto"
            @click="deleteOpen = false"
          >
            {{ $t('places.form.cancel') }}
          </UButton>
          <UButton
            color="error"
            :loading="isDeleting"
            :disabled="isDeleting"
            class="w-full justify-center sm:w-auto"
            @click="confirmDelete"
          >
            {{ $t('places.delete') }}
          </UButton>
        </div>
      </template>
    </UModal>
  </div>
</template>

<style scoped>
.home-slot-enter-active,
.home-slot-leave-active {
  transition: opacity 220ms cubic-bezier(0.22, 1, 0.36, 1),
    transform 220ms cubic-bezier(0.22, 1, 0.36, 1);
}

.home-slot-enter-from,
.home-slot-leave-to {
  opacity: 0;
  transform: scale(0.99);
}

.place-list-move {
  transition: transform 280ms cubic-bezier(0.22, 1, 0.36, 1);
}

.place-list-enter-active {
  transition: opacity 280ms cubic-bezier(0.22, 1, 0.36, 1),
    transform 280ms cubic-bezier(0.22, 1, 0.36, 1);
}

.place-list-enter-from {
  opacity: 0;
  transform: translateY(-10px) scale(0.985);
}

.place-list-leave-active {
  position: absolute;
  left: 0;
  right: 0;
  pointer-events: none;
  transition: opacity 240ms ease-in, transform 240ms ease-in;
}

.place-list-leave-to {
  opacity: 0;
  transform: translateX(12px) scale(0.97);
}

@media (prefers-reduced-motion: reduce) {
  .home-slot-enter-active,
  .home-slot-leave-active,
  .place-list-move,
  .place-list-enter-active,
  .place-list-leave-active {
    transition: none;
  }
}
</style>
