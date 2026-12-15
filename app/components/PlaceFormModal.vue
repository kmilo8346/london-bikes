<script setup lang="ts">
import type { FormError } from '@nuxt/ui'
import type { Place, ResolvedAddress } from '#shared/types/place'

export interface PlaceFormPayload {
  name: string
  address: string
  isHome: boolean
  lat: number
  lng: number
}

interface PlaceFormState {
  name: string
  address: string
  isHome: boolean
  lat: number | null
  lng: number | null
}

const props = withDefaults(
  defineProps<{
    place: Place | null
    homeOnly?: boolean
  }>(),
  {
    homeOnly: false,
  },
)

const open = defineModel<boolean>('open', { required: true })

const emit = defineEmits<{
  save: [payload: PlaceFormPayload]
}>()

const { t } = useI18n()

const formRef = useTemplateRef('formRef')
const addressInputRef = useTemplateRef('addressInputRef')
const state = reactive<PlaceFormState>({
  name: '',
  address: '',
  isHome: false,
  lat: null,
  lng: null,
})

const isEditing = computed(() => props.place !== null)
const modalTitle = computed(() => {
  if (props.homeOnly) {
    return isEditing.value ? t('nearHome.form.editTitle') : t('nearHome.form.addTitle')
  }
  return isEditing.value ? t('places.form.editTitle') : t('places.form.addTitle')
})
const modalDescription = computed(() =>
  props.homeOnly ? t('nearHome.form.description') : t('places.form.description'),
)

watch(open, (isOpen) => {
  addressInputRef.value?.reset()
  if (!isOpen) return
  if (props.place) {
    state.name = props.place.name
    state.address = props.place.address
    state.isHome = props.homeOnly ? true : props.place.isHome
    state.lat = props.place.lat
    state.lng = props.place.lng
  } else {
    state.name = props.homeOnly ? t('nearHome.form.defaultName') : ''
    state.address = ''
    state.isHome = props.homeOnly
    state.lat = null
    state.lng = null
  }
  formRef.value?.clear()
})

function onAddressSelect(resolved: ResolvedAddress) {
  state.address = resolved.address
  state.lat = resolved.lat
  state.lng = resolved.lng
  formRef.value?.clear('address')
}

function onAddressClearSelection() {
  state.lat = null
  state.lng = null
  formRef.value?.clear('address')
}

function validate(formState: PlaceFormState): FormError[] {
  const errors: FormError[] = []
  if (!formState.name.trim()) {
    errors.push({ name: 'name', message: t('places.form.errors.nameRequired') })
  }
  if (!formState.address.trim()) {
    errors.push({ name: 'address', message: t('places.form.errors.addressRequired') })
  } else if (formState.lat === null || formState.lng === null) {
    errors.push({ name: 'address', message: t('places.form.errors.addressSelectRequired') })
  }
  return errors
}

function onSubmit() {
  if (state.lat === null || state.lng === null) return
  emit('save', {
    name: state.name.trim(),
    address: state.address.trim(),
    isHome: props.homeOnly ? true : state.isHome,
    lat: state.lat,
    lng: state.lng,
  })
  open.value = false
}
</script>

<template>
  <UModal
    v-model:open="open"
    :title="modalTitle"
    :description="modalDescription"
    :ui="{ title: 'text-lg font-extrabold text-highlighted', description: 'sr-only' }"
  >
    <template #body>
      <UForm
        ref="formRef"
        :state="state"
        :validate="validate"
        :validate-on="[]"
        class="flex flex-col gap-4"
        @submit="onSubmit"
      >
        <UFormField :label="$t('places.form.nameLabel')" name="name">
          <UInput
            v-model="state.name"
            :placeholder="$t('places.form.namePlaceholder')"
            size="lg"
            class="w-full"
            @update:model-value="formRef?.clear('name')"
          />
        </UFormField>

        <UFormField :label="$t('places.form.addressLabel')" name="address">
          <AddressAutocomplete
            ref="addressInputRef"
            v-model="state.address"
            :placeholder="$t('places.form.addressPlaceholder')"
            @select="onAddressSelect"
            @clear-selection="onAddressClearSelection"
          />
        </UFormField>

        <UCheckbox
          v-if="!homeOnly"
          v-model="state.isHome"
          :label="$t('places.form.useAsHome')"
          size="sm"
        />

        <div class="mt-2 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <UButton
            type="button"
            variant="outline"
            color="neutral"
            class="w-full justify-center sm:w-auto"
            @click="open = false"
          >
            {{ $t('places.form.cancel') }}
          </UButton>
          <UButton
            type="submit"
            color="primary"
            class="w-full justify-center sm:w-auto"
          >
            {{ $t('places.form.save') }}
          </UButton>
        </div>
      </UForm>
    </template>
  </UModal>
</template>
