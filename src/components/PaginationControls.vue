<script setup lang="ts">
import type { Pagination } from '@/api/client'
import { t } from '@/i18n'

const props = defineProps<{ pagination: Pagination; disabled?: boolean }>()
const emit = defineEmits<{ change: [page: number] }>()

function go(page: number) {
  if (page >= 1 && (props.pagination.last_page === null || page <= props.pagination.last_page)) emit('change', page)
}
</script>

<template>
  <nav class="pagination" :aria-label="t('common.pagination')">
    <button
      type="button"
      :disabled="disabled || pagination.current_page <= 1"
      @click="go(pagination.current_page - 1)"
    >
      {{ t('common.previous') }}
    </button>
    <span aria-live="polite">
      {{ t('common.pageOf', { page: pagination.current_page, total: pagination.last_page ?? '?' }) }}
    </span>
    <button
      type="button"
      :disabled="disabled || (pagination.last_page !== null && pagination.current_page >= pagination.last_page)"
      @click="go(pagination.current_page + 1)"
    >
      {{ t('common.next') }}
    </button>
  </nav>
</template>

<style scoped>
.pagination {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  margin-top: var(--space-3);
}
</style>
