<script setup lang="ts">
/** Doctor: pick tests from the backend catalogue, priority and notes → POST /visits/{id}/lab-orders. */
import { computed, onMounted, ref } from 'vue'
import { ApiError } from '@/api/client'
import { createLabOrder, listLabTests, type LabOrder, type LabPriority, type LabTest } from '@/api/lab'
import ApiErrorMessage from '@/components/ApiErrorMessage.vue'
import { labLabel } from '@/domain/lab'
import { t } from '@/i18n'

const props = defineProps<{ visitId: string; consultationId?: string }>()
const emit = defineEmits<{ done: [order: LabOrder]; cancel: [] }>()

const MAX_TESTS = 20
const tests = ref<LabTest[]>([])
const loadError = ref<unknown>(null)
const search = ref('')
const chosen = ref<string[]>([])
const priority = ref<LabPriority>('routine')
const notes = ref('')
const saving = ref(false)
const saveError = ref<unknown>(null)
const fieldError = ref<string | null>(null)

const filtered = computed(() => {
  const q = search.value.trim().toLowerCase()
  return q ? tests.value.filter((x) => x.name.toLowerCase().includes(q) || x.code.toLowerCase().includes(q)) : tests.value
})

onMounted(async () => {
  try {
    tests.value = await listLabTests()
  } catch (err) {
    loadError.value = err
  }
})

async function submit(): Promise<void> {
  fieldError.value = null
  if (!chosen.value.length) {
    fieldError.value = t('lab.orderForm.pickOne')
    return
  }
  if (chosen.value.length > MAX_TESTS) {
    fieldError.value = t('lab.orderForm.tooMany', { max: MAX_TESTS })
    return
  }
  if (saving.value) return
  saving.value = true
  saveError.value = null
  try {
    const order = await createLabOrder(props.visitId, {
      tests: chosen.value,
      priority: priority.value,
      ...(notes.value.trim() ? { clinical_notes: notes.value.trim() } : {}),
      ...(props.consultationId ? { consultation_id: props.consultationId } : {}),
    })
    emit('done', order)
  } catch (err) {
    if (err instanceof ApiError && err.kind === 'validation') fieldError.value = Object.values(err.fieldErrors)[0]?.[0] ?? t('lab.orderForm.refused')
    else saveError.value = err
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <form class="order-form" novalidate @submit.prevent="submit">
    <h3>{{ t('lab.orderForm.title') }}</h3>
    <ApiErrorMessage v-if="loadError" :error="loadError" />
    <template v-else>
      <div class="field">
        <label for="lab-test-search">{{ t('lab.orderForm.search') }}</label>
        <input id="lab-test-search" v-model="search" type="search" autocomplete="off" />
      </div>
      <fieldset class="tests">
        <legend>{{ t('lab.tests') }}</legend>
        <p v-if="!tests.length" class="state-message" role="status">{{ t('common.loading') }}</p>
        <label v-for="test in filtered" :key="test.code" class="checkbox">
          <input v-model="chosen" type="checkbox" :value="test.code" />
          {{ test.name }} <span class="muted">{{ test.code }}<template v-if="test.specimen_type"> · {{ labLabel('specimen', test.specimen_type) }}</template></span>
        </label>
      </fieldset>
      <fieldset class="priority">
        <legend>{{ t('lab.worklist.priority') }}</legend>
        <label v-for="p in ['routine', 'urgent', 'stat'] as const" :key="p" class="checkbox">
          <input v-model="priority" type="radio" name="lab-priority" :value="p" /> {{ labLabel('priority', p) }}
        </label>
      </fieldset>
      <div class="field">
        <label for="lab-notes">{{ t('lab.clinicalNotes') }}</label>
        <textarea id="lab-notes" v-model="notes" rows="2" maxlength="2000" :placeholder="t('lab.orderForm.notesPlaceholder')" />
      </div>
      <p v-if="fieldError" class="field-error" role="alert">{{ fieldError }}</p>
      <ApiErrorMessage v-if="saveError" :error="saveError" />
      <div class="buttons">
        <button type="submit" :disabled="saving">{{ saving ? t('common.saving') : t('lab.orderForm.send', { count: chosen.length }) }}</button>
        <button type="button" class="secondary" :disabled="saving" @click="emit('cancel')">{{ t('common.cancel') }}</button>
      </div>
    </template>
  </form>
</template>

<style scoped>
.order-form {
  margin: var(--space-3) 0;
  padding: var(--space-3);
  border: 2px solid var(--color-accent);
  border-radius: var(--radius);
  max-width: 44rem;
}

.order-form h3 {
  margin-top: 0;
}

.tests {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(16rem, 1fr));
  gap: var(--space-1) var(--space-3);
  max-height: 18rem;
  overflow: auto;
  margin: 0 0 var(--space-2);
  padding: 0;
  border: 0;
}

.priority {
  display: flex;
  gap: var(--space-4);
  margin: 0 0 var(--space-2);
  padding: 0;
  border: 0;
}

legend {
  font-weight: 700;
  margin-bottom: var(--space-1);
}

.muted {
  color: var(--color-text-muted);
}
</style>
