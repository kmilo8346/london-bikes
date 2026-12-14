<script setup lang="ts">
import type { Place } from '#shared/types/place'
import type { PlaceFormPayload } from '~/components/PlaceFormModal.vue'

definePageMeta({
  layout: 'private',
  middleware: 'auth'
})

// Mockup data (frontend-only, no backend calls yet).
const places = ref<Place[]>([
  {
    id: 'mock-home',
    type: 'home',
    name: 'Casa',
    address: '24 Camden High Street, Londres',
    lat: 51.539,
    lng: -0.1426
  },
  {
    id: 'mock-work',
    type: 'work',
    name: 'Trabajo',
    address: '10 Finsbury Square, Londres',
    lat: 51.5215,
    lng: -0.0856
  },
  {
    id: 'mock-gym',
    type: 'favorite',
    name: 'Gimnasio',
    address: '80 Goswell Road, Londres',
    lat: 51.5246,
    lng: -0.0984
  }
])

const formOpen = ref(false)
const editingPlace = ref<Place | null>(null)
const pendingDelete = ref<Place | null>(null)

const deleteOpen = computed({
  get: () => pendingDelete.value !== null,
  set: (value: boolean) => {
    if (!value) pendingDelete.value = null
  }
})

const hasHome = computed(() => places.value.some(p => p.type === 'home'))
const hasWork = computed(() => places.value.some(p => p.type === 'work'))

function openAddModal() {
  editingPlace.value = null
  formOpen.value = true
}

function openEditModal(place: Place) {
  editingPlace.value = place
  formOpen.value = true
}

function handleSave(payload: PlaceFormPayload) {
  if (editingPlace.value) {
    const id = editingPlace.value.id
    places.value = places.value.map(item =>
      item.id === id ? { ...item, ...payload } : item
    )
    return
  }

  places.value = [
    ...places.value,
    {
      id: `mock-${Date.now()}`,
      ...payload,
      lat: 51.5074,
      lng: -0.1278
    }
  ]
}

function requestDelete(place: Place) {
  pendingDelete.value = place
}

function confirmDelete() {
  if (!pendingDelete.value) return
  const id = pendingDelete.value.id
  places.value = places.value.filter(item => item.id !== id)
  pendingDelete.value = null
}
</script>

<template>
  <div class="flex w-full max-w-3xl flex-1 flex-col px-4 py-5 md:px-8 md:py-8">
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

    <div v-if="places.length" class="mt-5 flex flex-col gap-3.5 md:mt-6 md:gap-4">
      <PlaceCard
        v-for="place in places"
        :key="place.id"
        :place="place"
        @edit="openEditModal"
        @delete="requestDelete"
      />
    </div>

    <div v-else class="flex flex-1 items-center justify-center py-12">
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

    <PlaceFormModal
      v-model:open="formOpen"
      :place="editingPlace"
      :has-home="hasHome"
      :has-work="hasWork"
      @save="handleSave"
    />

    <UModal
      v-model:open="deleteOpen"
      :title="$t('places.deleteConfirm.title', { name: pendingDelete?.name ?? '' })"
      :description="$t('places.deleteConfirm.message')"
      :ui="{ title: 'text-lg font-extrabold text-highlighted' }"
    >
      <template #footer>
        <div class="flex w-full flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <UButton
            variant="outline"
            color="neutral"
            class="w-full justify-center sm:w-auto"
            @click="deleteOpen = false"
          >
            {{ $t('places.form.cancel') }}
          </UButton>
          <UButton
            color="error"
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
