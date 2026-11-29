<script setup lang="ts">
/** Add a drug (POST /drugs, `pharmacy.create`) or edit one (PATCH, `pharmacy.update`). Price edits are audited. */
import { computed, ref } from 'vue'
import { ApiError } from '@/api/client'
import { createDrug, updateDrug, type Drug } from '@/api/pharmacy'
import ApiErrorMessage from '@/components/ApiErrorMessage.vue'
import {
  DRUG_FORMS,
  drugToForm,
  emptyDrugForm,
  formToDrugBody,
  validateDrugForm,
  type DrugForm,
  type DrugFormErrors,
} from '@/domain/pharmacy'
import { t } from '@/i18n'

const props = defineProps<{ drug?: Drug | null }>()
const emit = defineEmits<{ saved: [drug: Drug]; cancel: [] }>()

const adding = computed(() => !props.drug)
const form = ref<DrugForm>(props.drug ? drugToForm(props.drug) : emptyDrugForm())
const errors = ref<DrugFormErrors>({})
const serverErrors = ref<Record<string, string>>({})
const submitError = ref<unknown>(null)
const saving = ref(false)

function errorFor(field: keyof DrugForm): string | null {
  const code = errors.value[field]
  if (code) return t(`pharmacy.catalogue.errors.${code}`)
  return serverErrors.value[field] ?? null
}

async function save(): Promise<void> {
  if (saving.value) return
  serverErrors.value = {}
  submitError.value = null
  errors.value = validateDrugForm(form.value, adding.value)
  if (Object.keys(errors.value).length) return
  saving.value = true
  try {
    const body = formToDrugBody(form.value, adding.value)
    const saved = adding.value ? await createDrug(body) : await updateDrug(props.drug!.code, body)
    emit('saved', saved)
  } catch (err) {
    if (err instanceof ApiError && err.kind === 'validation' && Object.keys(err.fieldErrors).length) {
      serverErrors.value = Object.fromEntries(Object.entries(err.fieldErrors).map(([k, v]) => [k, v[0] ?? '']))
    } else {
      submitError.value = err
    }
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <form class="drug-editor card" novalidate @submit.prevent="save">
    <h2>{{ adding ? t('pharmacy.catalogue.addTitle') : t('pharmacy.catalogue.editTitle', { name: props.drug!.display_name }) }}</h2>
    <div class="grid">
      <div v-if="adding" class="field">
        <label for="drug-code">{{ t('pharmacy.catalogue.fields.code') }}</label>
        <input id="drug-code" v-model="form.code" maxlength="30" spellcheck="false" autocapitalize="characters" :aria-invalid="Boolean(errorFor('code'))" aria-describedby="drug-code-hint" />
        <p id="drug-code-hint" class="hint">{{ t('pharmacy.catalogue.codeHint') }}</p>
        <p v-if="errorFor('code')" class="field-error">{{ errorFor('code') }}</p>
      </div>
      <div class="field wide">
        <label for="drug-name">{{ t('pharmacy.catalogue.fields.name') }}</label>
        <input id="drug-name" v-model="form.name" maxlength="150" :aria-invalid="Boolean(errorFor('name'))" />
        <p v-if="errorFor('name')" class="field-error">{{ errorFor('name') }}</p>
      </div>
      <div class="field">
        <label for="drug-generic">{{ t('pharmacy.catalogue.fields.generic_name') }}</label>
        <input id="drug-generic" v-model="form.generic_name" maxlength="150" />
      </div>
      <div class="field">
        <label for="drug-form">{{ t('pharmacy.catalogue.fields.form') }}</label>
        <select id="drug-form" v-model="form.form">
          <option v-for="f in DRUG_FORMS" :key="f" :value="f">{{ t(`pharmacy.catalogue.forms.${f}`) }}</option>
          <option v-if="!(DRUG_FORMS as readonly string[]).includes(form.form)" :value="form.form">{{ form.form }}</option>
        </select>
      </div>
      <div class="field">
        <label for="drug-strength">{{ t('pharmacy.catalogue.fields.strength') }}</label>
        <input id="drug-strength" v-model="form.strength" maxlength="50" placeholder="500mg" />
      </div>
      <div class="field">
        <label for="drug-unit">{{ t('pharmacy.catalogue.fields.unit') }}</label>
        <input id="drug-unit" v-model="form.unit" maxlength="20" :aria-invalid="Boolean(errorFor('unit'))" aria-describedby="drug-unit-hint" />
        <p id="drug-unit-hint" class="hint">{{ t('pharmacy.catalogue.unitHint') }}</p>
        <p v-if="errorFor('unit')" class="field-error">{{ errorFor('unit') }}</p>
      </div>
      <div class="field">
        <label for="drug-price">{{ t('pharmacy.catalogue.fields.unit_price') }}</label>
        <input id="drug-price" v-model="form.unit_price" inputmode="decimal" :aria-invalid="Boolean(errorFor('unit_price'))" />
        <p v-if="errorFor('unit_price')" class="field-error">{{ errorFor('unit_price') }}</p>
      </div>
      <div class="field">
        <label for="drug-reorder">{{ t('pharmacy.catalogue.fields.reorder_level') }}</label>
        <input id="drug-reorder" v-model="form.reorder_level" inputmode="numeric" :aria-invalid="Boolean(errorFor('reorder_level'))" />
        <p v-if="errorFor('reorder_level')" class="field-error">{{ errorFor('reorder_level') }}</p>
      </div>
      <div v-if="adding" class="field">
        <label for="drug-opening">{{ t('pharmacy.catalogue.fields.stock_quantity') }}</label>
        <input id="drug-opening" v-model="form.stock_quantity" inputmode="numeric" :aria-invalid="Boolean(errorFor('stock_quantity'))" />
        <p v-if="errorFor('stock_quantity')" class="field-error">{{ errorFor('stock_quantity') }}</p>
      </div>
    </div>
    <label class="checkbox">
      <input v-model="form.is_active" type="checkbox" />
      <span>{{ t('pharmacy.catalogue.fields.is_active') }}</span>
    </label>
    <ApiErrorMessage v-if="submitError" :error="submitError" />
    <div class="buttons">
      <button type="submit" :disabled="saving">{{ saving ? t('common.saving') : t('pharmacy.catalogue.save') }}</button>
      <button type="button" class="secondary" :disabled="saving" @click="emit('cancel')">{{ t('common.cancel') }}</button>
    </div>
  </form>
</template>

<style scoped>
.drug-editor h2 {
  margin-top: 0;
  font-size: var(--font-size-lg);
}

.grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr));
  gap: 0 var(--space-3);
}

.grid .wide {
  grid-column: span 2;
}
</style>
