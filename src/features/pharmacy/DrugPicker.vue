<script setup lang="ts">
/** Search the catalogue (GET /drugs?q=) and pick one drug, with stock shown. */
import { onBeforeUnmount, ref, watch } from 'vue'
import { listDrugs, type Drug } from '@/api/pharmacy'
import ApiErrorMessage from '@/components/ApiErrorMessage.vue'
import StatusBadge from '@/components/StatusBadge.vue'
import { t } from '@/i18n'

const props = defineProps<{ id: string; label: string }>()
const emit = defineEmits<{ pick: [drug: Drug] }>()

const term = ref('')
const results = ref<Drug[]>([])
const loading = ref(false)
const error = ref<unknown>(null)
let timer: ReturnType<typeof setTimeout> | undefined
let controller: AbortController | null = null

watch(term, (value) => {
  clearTimeout(timer)
  if (value.trim().length < 2) {
    results.value = []
    return
  }
  timer = setTimeout(() => void search(value.trim()), 250)
})

async function search(value: string): Promise<void> {
  controller?.abort()
  const current = new AbortController()
  controller = current
  loading.value = true
  error.value = null
  try {
    results.value = (await listDrugs({ q: value, per_page: 10 }, current.signal)).data
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') return
    error.value = err
  } finally {
    if (controller === current) loading.value = false
  }
}

function pick(drug: Drug): void {
  emit('pick', drug)
  term.value = ''
  results.value = []
}

onBeforeUnmount(() => {
  clearTimeout(timer)
  controller?.abort()
})
</script>

<template>
  <div class="drug-picker">
    <div class="field">
      <label :for="props.id">{{ props.label }}</label>
      <input :id="props.id" v-model="term" type="search" autocomplete="off" :placeholder="t('doctor.prescribe.searchPlaceholder')" />
    </div>
    <p v-if="loading" class="hint" role="status">{{ t('common.loading') }}</p>
    <ApiErrorMessage v-else-if="error" :error="error" />
    <ul v-else-if="results.length" role="list">
      <li v-for="drug in results" :key="drug.code">
        <button type="button" class="result" @click="pick(drug)">
          <span>{{ drug.display_name }} <span class="muted">({{ drug.code }})</span></span>
          <StatusBadge
            :label="drug.in_stock ? t('doctor.prescribe.inStock', { n: drug.stock_quantity }) : t('doctor.prescribe.outOfStock')"
            :tone="!drug.in_stock ? 'alert' : drug.low_stock ? 'warning' : 'success'"
          />
        </button>
      </li>
    </ul>
  </div>
</template>

<style scoped>
ul {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  margin: 0;
  padding: 0;
  list-style: none;
}

.result {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: var(--space-2);
  width: 100%;
  border-color: var(--color-border);
  background: var(--color-surface);
  color: var(--color-text);
  text-align: left;
}

.result:hover:not(:disabled) {
  background: var(--color-brand-tint);
  color: var(--color-brand-dark);
}
</style>
