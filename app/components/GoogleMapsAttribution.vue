<template>
  <div
    class="sticky bottom-0 flex items-center justify-end gap-1.5 border-t border-default bg-default px-3.5 py-2 text-[11px] text-dimmed select-none"
    :aria-label="$t('plan.poweredByGoogle')"
  >
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      class="size-3.5 shrink-0"
      aria-hidden="true"
    >
      <path
        fill="#EA4335"
        d="M12 2C8.74 2 6.01 4.11 5.04 7.04l4.18 3.51C9.88 9.29 10.86 8.5 12 8.5c1.66 0 3 1.34 3 3 0 .74-.27 1.42-.72 1.94l4.19 3.52C19.44 15.27 20 13.45 20 11.5 20 6.25 16.42 2 12 2z"
      />
      <path
        fill="#4285F4"
        d="M12 2c2.22 0 4.22.91 5.66 2.38l-3.92 4.65A2.98 2.98 0 0 0 12 8.5c-1.14 0-2.12.79-2.78 2.05L5.04 7.04C6.01 4.11 8.74 2 12 2z"
      />
      <path
        fill="#FBBC04"
        d="M5.04 7.04A9.47 9.47 0 0 0 4 11.5c0 2.27.82 4.38 2.15 6.06l3.9-4.63A2.98 2.98 0 0 1 9 11.5c0-.34.08-.66.22-.95L5.04 7.04z"
      />
      <path
        fill="#34A853"
        d="M14.28 13.44A2.98 2.98 0 0 1 12 14.5c-.75 0-1.43-.28-1.95-.73l-3.9 4.63C8.1 20.68 10.67 22.34 12 23c1.33-.66 3.9-2.32 5.85-4.6.23-.27.43-.56.62-.84l-4.19-4.12z"
      />
      <circle cx="12" cy="11.5" r="2.75" fill="#ffffff" />
    </svg>
    <span>{{ $t('places.poweredByPrefix') }}</span>
    <span class="inline-flex items-baseline font-semibold tracking-tight text-xs leading-none">
      <span class="text-[#4285F4] dark:text-white">G</span>
      <span class="text-[#EA4335] dark:text-white">o</span>
      <span class="text-[#FBBC04] dark:text-white">o</span>
      <span class="text-[#4285F4] dark:text-white">g</span>
      <span class="text-[#34A853] dark:text-white">l</span>
      <span class="text-[#EA4335] dark:text-white">e</span>
      <span class="ml-1 font-medium text-muted">Maps</span>
    </span>
  </div>
</template>
