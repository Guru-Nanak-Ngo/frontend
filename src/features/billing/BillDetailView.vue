<script setup lang="ts">
/** One bill at the counter: collect payment, then print the receipt slip. */
import { computed } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import { t } from '@/i18n'
import BillPanel from './BillPanel.vue'
import ReceiptSlip from './ReceiptSlip.vue'

const route = useRoute()
const id = computed(() => String(route.params.id))
</script>

<template>
  <section class="bill-detail">
    <RouterLink class="back-link no-print" :to="{ name: 'bills' }">{{ t('billing.list.back') }}</RouterLink>
    <BillPanel :bill-id="id">
      <template #receipt="{ bill }">
        <ReceiptSlip v-if="bill.payments?.some((p) => p.status === 'success') || bill.status === 'settled'" :bill="bill" />
      </template>
    </BillPanel>
  </section>
</template>
