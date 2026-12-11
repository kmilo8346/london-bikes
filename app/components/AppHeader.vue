<template>
  <header class="flex h-16 shrink-0 items-center justify-between border-b border-default bg-default px-6">
    <div class="flex items-center gap-3">
      <UIcon name="i-lucide-bike" class="size-8 text-primary" />
      <div class="h-8 w-px bg-accented" />
      <span class="text-xl font-extrabold text-highlighted">London en bici</span>
    </div>
    <div class="flex items-center gap-3">
      <UButton variant="link" color="neutral" class="font-medium text-muted">
        Iniciar sesión
      </UButton>
      <UButton variant="outline" color="primary">
        Crear cuenta
      </UButton>
    </div>
  </header>
</template>
