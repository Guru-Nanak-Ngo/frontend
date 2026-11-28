<script setup lang="ts">
import { RouterLink } from 'vue-router'
import { t } from '@/i18n'
</script>

<template>
  <section>
    <h1>{{ t('notFound.heading') }}</h1>
    <RouterLink to="/">{{ t('notFound.backHome') }}</RouterLink>
  </section>
</template>
