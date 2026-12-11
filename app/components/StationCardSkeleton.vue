<template>
  <div class="flex w-full items-center gap-4 rounded-xl border border-default bg-elevated p-4" aria-hidden="true">
    <USkeleton class="size-9 shrink-0 rounded-full" />
    <USkeleton class="h-14 w-px shrink-0" />
    <div class="min-w-0 flex-1 space-y-2.5">
      <USkeleton class="h-4 w-2/5" />
      <USkeleton class="h-3 w-4/5" />
      <USkeleton class="h-3 w-3/5" />
    </div>
    <USkeleton class="size-5 shrink-0 rounded" />
  </div>
</template>
