<script setup lang="ts">
/**
 * Print pass cards: a whole batch (`?label=`, unused cards of that batch) or
 * the cards selected in the inventory (print queue, in memory). Preview, pick
 * a layout, then the browser's print dialog. Labels carry no patient data.
 */
import { computed, onMounted, ref } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import { listTags, MAX_BATCH } from '@/api/tags'
import ApiErrorMessage from '@/components/ApiErrorMessage.vue'
import QrLabelSheet from '@/components/QrLabelSheet.vue'
import { LABELS_PER_PAGE, type LabelLayout, type QrLabelItem } from '@/components/qrLabels'
import { t } from '@/i18n'
import { usePrintQueue, type PrintableCard } from '@/stores/printQueue'

const route = useRoute()
const queue = usePrintQueue()

const LAYOUTS: LabelLayout[] = ['card', 'sticker', 'thermal']
const layout = ref<LabelLayout>('card')
const cards = ref<PrintableCard[]>([])
const loading = ref(true)
const error = ref<unknown>(null)
const ready = ref(false)

const batch = computed(() => (typeof route.query.label === 'string' ? route.query.label : null))
const items = computed<QrLabelItem[]>(() => cards.value.map((c) => ({ key: c.id, value: c.qr_payload, caption: c.code })))
const perPage = computed(() => LABELS_PER_PAGE[layout.value])
const pages = computed(() => Math.max(1, Math.ceil(cards.value.length / perPage.value)))

async function load(): Promise<void> {
  loading.value = true
  error.value = null
  try {
    if (batch.value) {
      const result = await listTags({ label: batch.value, status: 'available', per_page: MAX_BATCH })
      cards.value = result.data
    } else {
      cards.value = [...queue.cards]
    }
  } catch (err) {
    error.value = err
  } finally {
    loading.value = false
  }
}

function print(): void {
  window.print()
}

onMounted(load)
</script>

<template>
  <section class="print-page">
    <div class="no-print">
      <RouterLink class="back-link" :to="{ name: 'tag-inventory' }">{{ t('tagsAdmin.backToInventory') }}</RouterLink>
      <div class="page-head">
        <div>
          <h1 class="page-title">{{ t('print.heading') }}</h1>
          <p class="page-intro">
            {{ batch ? t('print.batchIntro', { label: batch }) : t('print.selectionIntro') }}
          </p>
        </div>
      </div>

      <p v-if="loading" class="state-message" role="status">{{ t('common.loading') }}</p>
      <ApiErrorMessage v-else-if="error" :error="error">
        <button type="button" @click="load">{{ t('common.retry') }}</button>
      </ApiErrorMessage>
      <p v-else-if="!cards.length" class="state-message" role="status">{{ t('print.nothing') }}</p>

      <div v-else class="controls">
        <fieldset class="layouts">
          <legend>{{ t('print.layout') }}</legend>
          <label v-for="l in LAYOUTS" :key="l" class="checkbox">
            <input v-model="layout" type="radio" name="layout" :value="l" />
            {{ t(`print.layouts.${l}`) }}
          </label>
        </fieldset>
        <p class="summary" role="status">{{ t('print.summary', { count: cards.length, pages }) }}</p>
        <p class="hint">{{ t('print.tip') }}</p>
        <div class="buttons">
          <button type="button" class="big" :disabled="!ready" @click="print">{{ t('print.print') }}</button>
        </div>
      </div>
    </div>

    <QrLabelSheet v-if="!loading && cards.length" class="sheet" :items="items" :layout="layout" @ready="ready = true" />
  </section>
</template>

<style scoped>
.controls {
  margin-bottom: var(--space-4);
}

.layouts {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2) var(--space-4);
  margin: 0 0 var(--space-2);
  padding: 0;
  border: 0;
}

.layouts legend {
  font-weight: 700;
  margin-bottom: var(--space-1);
}

.summary {
  font-weight: 650;
  color: var(--color-brand-dark);
}

.big {
  min-height: var(--touch-target-min);
  padding: 0 var(--space-5);
  font-size: 1.0625rem;
}

.sheet {
  padding: var(--space-3);
  border-radius: var(--radius);
  background: var(--color-surface-muted);
}

@media print {
  .sheet {
    padding: 0;
    background: #fff;
  }
}
</style>
