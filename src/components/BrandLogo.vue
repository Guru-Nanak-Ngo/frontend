<script setup lang="ts">
/**
 * Hospital logo, bundled locally (closed network).
 * `full` = logo with dark text, `light` = logo with white text (for brand-blue
 * backgrounds), `emblem` = round mark only.
 */
import emblemUrl from '@/assets/brand/emblem.svg'
import logoLightUrl from '@/assets/brand/logo-light.png'
import logoUrl from '@/assets/brand/logo.png'
import { t } from '@/i18n'

withDefaults(defineProps<{ variant?: 'full' | 'light' | 'emblem'; size?: string }>(), {
  variant: 'full',
  size: undefined,
})
</script>

<template>
  <img
    v-if="variant === 'emblem'"
    :src="emblemUrl"
    :alt="t('brand.logoAlt')"
    class="brand-emblem"
    :style="size ? { width: size, height: size } : undefined"
  />
  <img
    v-else
    :src="variant === 'light' ? logoLightUrl : logoUrl"
    :alt="t('brand.logoAlt')"
    class="brand-logo"
    :style="size ? { height: size } : undefined"
  />
</template>

<style scoped>
.brand-emblem {
  width: 2.5rem;
  height: 2.5rem;
  flex: none;
}

.brand-logo {
  height: 4.5rem;
  width: auto;
  max-width: 100%;
  object-fit: contain;
}
</style>
