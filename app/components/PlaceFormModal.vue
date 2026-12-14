<script setup lang="ts">
import type { FormError } from '@nuxt/ui'
import type { Place, PlaceType } from '#shared/types/place'

export interface PlaceFormPayload {
  type: PlaceType
  name: string
  address: string
}

const props = defineProps<{
  place: Place | null
  hasHome: boolean
  hasWork: boolean
}>()

const open = defineModel<boolean>('open', { required: true })

const emit = defineEmits<{
  save: [payload: PlaceFormPayload]
}>()

const { t } = useI18n()

const formRef = useTemplateRef('formRef')
const state = reactive<PlaceFormPayload>({
  type: 'favorite',
  name: '',
  address: ''
})

const isEditing = computed(() => props.place !== null)

const typeOptions = computed(() => [
  {
    value: 'home' as const,
    label: t('places.types.home'),
    icon: 'i-lucide-home',
    disabled: props.hasHome && props.place?.type !== 'home'
  },
  {
    value: 'work' as const,
    label: t('places.types.work'),
    icon: 'i-lucide-briefcase',
    disabled: props.hasWork && props.place?.type !== 'work'
  },
  {
    value: 'favorite' as const,
    label: t('places.types.favorite'),
    icon: 'i-lucide-star',
    disabled: false
  }
])

function defaultNameForType(type: PlaceType): string {
  if (type === 'home') return t('places.types.home')
  if (type === 'work') return t('places.types.work')
  return ''
}

watch(open, (isOpen) => {
  if (!isOpen) return
  if (props.place) {
    state.type = props.place.type
    state.name = props.place.name
    state.address = props.place.address
  } else {
    state.type = 'favorite'
    state.name = ''
    state.address = ''
  }
  formRef.value?.clear()
})

function selectType(nextType: PlaceType) {
  const prevDefault = defaultNameForType(state.type)
  state.type = nextType
  if (!state.name.trim() || state.name.trim() === prevDefault) {
    state.name = defaultNameForType(nextType)
  }
}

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
    type: state.type,
    name: state.name.trim(),
    address: state.address.trim()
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
        <UFormField :label="$t('places.form.typeLabel')" name="type">
          <div
            role="group"
            :aria-label="$t('places.form.typeLabel')"
            class="grid grid-cols-3 gap-2"
          >
            <button
              v-for="option in typeOptions"
              :key="option.value"
              type="button"
              :disabled="option.disabled"
              :aria-pressed="state.type === option.value"
              class="flex flex-col items-center justify-center gap-1.5 rounded-xl border px-3 py-3 text-sm font-bold transition-colors"
              :class="[
                state.type === option.value
                  ? 'border-primary bg-primary/10 text-primary'
                  : 'border-default bg-default text-highlighted hover:border-accented',
                option.disabled && 'cursor-not-allowed opacity-45 hover:border-default'
              ]"
              @click="selectType(option.value)"
            >
              <UIcon
                :name="option.icon"
                class="size-5 shrink-0"
                :class="state.type === option.value ? 'text-primary' : 'text-muted'"
              />
              <span>{{ option.label }}</span>
            </button>
          </div>
        </UFormField>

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
