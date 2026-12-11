<script setup lang="ts">
defineProps<{
  selected?: boolean
}>()
</script>

<template>
  <span class="station-pin-card" :class="{ 'is-selected': selected }" aria-hidden="true">
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="18.5" cy="17.5" r="3.5" /><circle cx="5.5" cy="17.5" r="3.5" /><circle cx="15" cy="5" r="1" /><path d="M12 17.5V14l-3-3 4-3 2 3h2" /></svg>
  </span>
</template>

<style scoped>
.station-pin-card {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  border-radius: 50% 50% 50% 0;
  background: #0d9488;
  box-shadow: 0 2px 6px rgb(15 23 42 / 0.35);
  transform: rotate(-45deg);
  transition: background-color 0.15s ease;
}

.station-pin-card.is-selected {
  background: #ef4444;
}

.station-pin-card svg {
  width: 15px;
  height: 15px;
  color: #ffffff;
  transform: rotate(45deg);
}
</style>
