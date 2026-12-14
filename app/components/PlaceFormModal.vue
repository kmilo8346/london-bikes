<script setup lang="ts">
import type { FormError } from '@nuxt/ui'
import type { Place } from '#shared/types/place'

export interface PlaceFormPayload {
  name: string
  address: string
  isHome: boolean
}

const props = defineProps<{
  place: Place | null
}>()

const open = defineModel<boolean>('open', { required: true })

const emit = defineEmits<{
  save: [payload: PlaceFormPayload]
}>()

const { t } = useI18n()

const formRef = useTemplateRef('formRef')
const state = reactive<PlaceFormPayload>({
  name: '',
  address: '',
  isHome: false
})

const isEditing = computed(() => props.place !== null)

watch(open, (isOpen) => {
  if (!isOpen) return
  if (props.place) {
    state.name = props.place.name
    state.address = props.place.address
    state.isHome = props.place.isHome
  } else {
    state.name = ''
    state.address = ''
    state.isHome = false
  }
  formRef.value?.clear()
})

function validate(formState: PlaceFormPayload): FormError[] {
  const errors: FormError[] = []
  if (!formState.name.trim()) {
    errors.push({ name: 'name', message: t('places.form.errors.nameRequired') })
  }
  if (!formState.address.trim()) {
    errors.push({ name: 'address', message: t('places.form.errors.addressRequired') })
  }
  return errors
}

function onSubmit() {
  emit('save', {
    name: state.name.trim(),
    address: state.address.trim(),
    isHome: state.isHome
  })
  open.value = false
}
</script>

<template>
  <UModal
    v-model:open="open"
    :title="isEditing ? $t('places.form.editTitle') : $t('places.form.addTitle')"
    :description="$t('places.form.description')"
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
          <UInput
            v-model="state.address"
            :placeholder="$t('places.form.addressPlaceholder')"
            size="lg"
            class="w-full"
            @update:model-value="formRef?.clear('address')"
          />
        </UFormField>

        <UCheckbox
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
