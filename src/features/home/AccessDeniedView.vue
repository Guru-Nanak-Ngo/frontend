<script setup lang="ts">
import { RouterLink } from 'vue-router'
import { t } from '@/i18n'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()
</script>

<template>
  <section>
    <h1>{{ t('accessDenied.heading') }}</h1>
    <p v-if="auth.isWebUser">{{ t('accessDenied.body') }}</p>
    <p v-else>{{ t('accessDenied.patientAccount') }}</p>
    <RouterLink v-if="auth.isWebUser" to="/">{{ t('accessDenied.backHome') }}</RouterLink>
  </section>
</template>
