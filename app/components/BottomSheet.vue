<script setup lang="ts">
export type SheetSnap = 'peek' | 'half' | 'full'

const snap = defineModel<SheetSnap>('snap', { default: 'half' })

defineProps<{
  label: string
}>()

const dragStartY = ref<number | null>(null)
const dragDeltaY = ref(0)

const heightClass = computed(() => {
  if (snap.value === 'peek') return 'h-[118px]'
  if (snap.value === 'full') return 'h-[82%]'
  return 'h-[46%]'
})

function toggle() {
  snap.value = snap.value === 'peek' ? 'half' : snap.value === 'half' ? 'full' : 'peek'
}

function onPointerDown(event: PointerEvent) {
  dragStartY.value = event.clientY
  dragDeltaY.value = 0
  ;(event.currentTarget as HTMLElement | null)?.setPointerCapture?.(event.pointerId)
}

function onPointerMove(event: PointerEvent) {
  if (dragStartY.value === null) return
  dragDeltaY.value = event.clientY - dragStartY.value
}

function onPointerUp() {
  if (dragStartY.value === null) return
  const delta = dragDeltaY.value
  dragStartY.value = null
  dragDeltaY.value = 0
  if (Math.abs(delta) < 10) {
    toggle()
  }
  else if (delta < -35) {
    snap.value = snap.value === 'peek' ? 'half' : 'full'
  }
  else if (delta > 35) {
    snap.value = snap.value === 'full' ? 'half' : 'peek'
  }
}
</script>

<template>
  <section
    class="absolute inset-x-0 bottom-0 z-20 flex flex-col rounded-t-2xl border-t border-default bg-default shadow-[0_-8px_24px_rgb(15_23_42/0.14)] transition-[height] duration-200 ease-out md:hidden"
    :class="heightClass"
    :aria-label="label"
  >
    <div
      class="shrink-0 touch-none select-none border-b border-default px-4 pb-3 pt-2"
      @pointerdown="onPointerDown"
      @pointermove="onPointerMove"
      @pointerup="onPointerUp"
      @pointercancel="onPointerUp"
    >
      <div class="mx-auto mb-2.5 h-1.5 w-10 rounded-full bg-accented" />
      <div class="flex items-center justify-between gap-2">
        <div class="min-w-0 flex-1">
          <slot name="header" />
        </div>
        <UButton
          variant="ghost"
          color="neutral"
          size="xs"
          :icon="snap === 'full' ? 'i-lucide-chevron-down' : 'i-lucide-chevron-up'"
          :aria-label="snap === 'full' ? $t('plan.collapseList') : $t('plan.expandList')"
          @pointerdown.stop
          @click.stop="toggle"
        />
      </div>
    </div>
    <div class="flex-1 overflow-y-auto px-4 pb-5 pt-3">
      <slot />
    </div>
  </section>
</template>
