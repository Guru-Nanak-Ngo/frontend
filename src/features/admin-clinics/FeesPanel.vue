<script setup lang="ts">
/**
 * Appointment price rules: the most specific active rule wins (doctor + visit
 * type, doctor, clinic + visit type, clinic, visit type, then the default fee).
 * Editing a price never changes appointments already booked.
 */
import { computed, onMounted, ref, watch } from 'vue'
import { ApiError } from '@/api/client'
import { listDepartments, type Department } from '@/api/departments'
import { createFeeRule, deleteFeeRule, listFeeRules, updateFeeRule, type FeeRule } from '@/api/fees'
import { listPractitioners, type Practitioner } from '@/api/scheduling'
import ApiErrorMessage from '@/components/ApiErrorMessage.vue'
import StatusBadge from '@/components/StatusBadge.vue'
import { emptyFeeForm, feeScope, validateFee, type FeeForm, type FieldErrors } from '@/domain/clinicSetup'
import { t } from '@/i18n'
import { formatMoney } from '@/i18n/format'
import { useAuthStore } from '@/stores/auth'

const VISIT_TYPES = ['new', 'follow_up', 'review'] as const

const auth = useAuthStore()
const canManage = computed(() => auth.can('settings.manage_payments'))

const rules = ref<FeeRule[]>([])
const departments = ref<Department[]>([])
const practitioners = ref<Practitioner[]>([])
const loading = ref(true)
const error = ref<unknown>(null)
const notice = ref<string | null>(null)
const editing = ref<FeeRule | 'new' | null>(null)
const form = ref<FeeForm>(emptyFeeForm())
const errors = ref<FieldErrors<FeeForm>>({})
const serverErrors = ref<Record<string, string>>({})
const saveError = ref<unknown>(null)
const saving = ref(false)

async function load(): Promise<void> {
  loading.value = true
  error.value = null
  try {
    rules.value = await listFeeRules()
  } catch (err) {
    error.value = err
  } finally {
    loading.value = false
  }
}

watch(
  () => form.value.department,
  async (slug) => {
    practitioners.value = []
    if (!slug) return
    try {
      practitioners.value = await listPractitioners(slug, false)
    } catch {
      // Optional.
    }
  },
)

function open(target: FeeRule | 'new'): void {
  editing.value = target
  notice.value = null
  errors.value = {}
  serverErrors.value = {}
  saveError.value = null
  form.value =
    target === 'new'
      ? emptyFeeForm()
      : {
          label: target.label,
          department: target.department?.slug ?? '',
          practitioner: target.practitioner?.id ?? '',
          visit_type: target.visit_type ?? '',
          amount: String(target.amount),
          is_active: target.is_active,
        }
}

function errorFor(field: keyof FeeForm): string | null {
  const key = errors.value[field]
  return key ? t(`clinics.errors.${key}`) : (serverErrors.value[field] ?? null)
}

async function save(): Promise<void> {
  errors.value = validateFee(form.value)
  serverErrors.value = {}
  saveError.value = null
  if (Object.keys(errors.value).length || saving.value) return
  const f = form.value
  const body = {
    label: f.label.trim(),
    department: f.department || null,
    practitioner: f.practitioner || null,
    visit_type: f.visit_type || null,
    amount: Number(f.amount),
    is_active: f.is_active,
  }
  saving.value = true
  try {
    if (editing.value === 'new') await createFeeRule(body)
    else await updateFeeRule((editing.value as FeeRule).id, body)
    notice.value = editing.value === 'new' ? t('clinics.fees.added') : t('clinics.fees.updated')
    editing.value = null
    await load()
  } catch (err) {
    if (err instanceof ApiError && err.kind === 'validation' && Object.keys(err.fieldErrors).length) {
      serverErrors.value = Object.fromEntries(Object.entries(err.fieldErrors).map(([k, v]) => [k, v[0] ?? '']))
    } else {
      saveError.value = err
    }
  } finally {
    saving.value = false
  }
}

async function remove(rule: FeeRule): Promise<void> {
  if (!window.confirm(t('clinics.fees.deleteConfirm', { label: rule.label }))) return
  try {
    await deleteFeeRule(rule.id)
    notice.value = t('clinics.fees.deleted')
    await load()
  } catch (err) {
    saveError.value = err
  }
}

function scope(rule: FeeRule): string {
  const parts = feeScope(rule).map((p) => (VISIT_TYPES as readonly string[]).includes(p) ? t(`clinics.fees.visitTypes.${p}`) : p)
  return parts.length ? parts.join(' · ') : t('clinics.fees.everyone')
}

onMounted(async () => {
  void load()
  try {
    departments.value = await listDepartments(false)
  } catch {
    // Optional.
  }
})
</script>

<template>
  <section aria-labelledby="fees-title">
    <div class="panel-head">
      <h2 id="fees-title">{{ t('clinics.tabs.fees') }}</h2>
      <button v-if="canManage && editing !== 'new'" type="button" @click="open('new')">{{ t('clinics.fees.add') }}</button>
    </div>
    <p class="hint">{{ t('clinics.fees.hint') }}</p>
    <p v-if="notice" class="notice" role="status">{{ notice }}</p>
    <ApiErrorMessage v-if="saveError && !editing" :error="saveError" />

    <form v-if="editing" class="card edit" novalidate @submit.prevent="save">
      <div class="grid">
        <div class="field">
          <label for="fee-label">{{ t('clinics.fees.label') }}</label>
          <input id="fee-label" v-model="form.label" maxlength="100" :aria-invalid="Boolean(errorFor('label'))" />
          <p v-if="errorFor('label')" class="field-error">{{ errorFor('label') }}</p>
        </div>
        <div class="field">
          <label for="fee-amount">{{ t('clinics.fees.amount') }}</label>
          <input id="fee-amount" v-model="form.amount" inputmode="decimal" :aria-invalid="Boolean(errorFor('amount'))" />
          <p v-if="errorFor('amount')" class="field-error">{{ errorFor('amount') }}</p>
        </div>
        <div class="field">
          <label for="fee-dept">{{ t('clinics.doctors.clinic') }}</label>
          <select id="fee-dept" v-model="form.department">
            <option value="">{{ t('clinics.fees.any') }}</option>
            <option v-for="d in departments" :key="d.slug" :value="d.slug">{{ d.name }}</option>
          </select>
        </div>
        <div class="field">
          <label for="fee-doc">{{ t('clinics.fees.doctor') }}</label>
          <select id="fee-doc" v-model="form.practitioner" :disabled="!form.department">
            <option value="">{{ t('clinics.fees.any') }}</option>
            <option v-for="p in practitioners" :key="p.id" :value="p.id">{{ p.name }}</option>
          </select>
        </div>
        <div class="field">
          <label for="fee-type">{{ t('clinics.fees.visitType') }}</label>
          <select id="fee-type" v-model="form.visit_type">
            <option value="">{{ t('clinics.fees.any') }}</option>
            <option v-for="v in VISIT_TYPES" :key="v" :value="v">{{ t(`clinics.fees.visitTypes.${v}`) }}</option>
          </select>
        </div>
      </div>
      <p v-if="serverErrors.practitioner" class="field-error">{{ serverErrors.practitioner }}</p>
      <label class="checkbox"><input v-model="form.is_active" type="checkbox" /> <span>{{ t('clinics.active') }}</span></label>
      <p v-if="editing !== 'new'" class="hint">{{ t('clinics.fees.editNote') }}</p>
      <ApiErrorMessage v-if="saveError" :error="saveError" />
      <div class="buttons">
        <button type="submit" :disabled="saving">{{ saving ? t('common.saving') : t('clinics.save') }}</button>
        <button type="button" class="secondary" :disabled="saving" @click="editing = null">{{ t('common.cancel') }}</button>
      </div>
    </form>

    <p v-if="loading" class="state-message" role="status">{{ t('common.loading') }}</p>
    <ApiErrorMessage v-else-if="error" :error="error">
      <button type="button" @click="load">{{ t('common.retry') }}</button>
    </ApiErrorMessage>
    <p v-else-if="!rules.length" class="state-message">{{ t('clinics.fees.empty') }}</p>
    <table v-else class="list">
      <thead>
        <tr>
          <th scope="col">{{ t('clinics.fees.label') }}</th>
          <th scope="col">{{ t('clinics.fees.appliesTo') }}</th>
          <th scope="col" class="num">{{ t('clinics.fees.amount') }}</th>
          <th scope="col">{{ t('clinics.status') }}</th>
          <th v-if="canManage" scope="col"><span class="visually-hidden">{{ t('clinics.actions') }}</span></th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="rule in rules" :key="rule.id" :class="{ inactive: !rule.is_active }">
          <td><strong>{{ rule.label }}</strong></td>
          <td>{{ scope(rule) }}</td>
          <td class="num">{{ rule.amount === 0 ? t('clinics.fees.free') : formatMoney(rule.amount, 'KES') }}</td>
          <td><StatusBadge :label="rule.is_active ? t('clinics.active') : t('clinics.inactive')" :tone="rule.is_active ? 'success' : 'neutral'" /></td>
          <td v-if="canManage" class="row-actions">
            <button type="button" class="secondary small" @click="open(rule)">{{ t('clinics.edit') }}</button>
            <button type="button" class="secondary small" @click="remove(rule)">{{ t('clinics.delete') }}</button>
          </td>
        </tr>
      </tbody>
    </table>
  </section>
</template>

<style scoped>
.panel-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
}

.panel-head h2 {
  margin: 0;
  font-size: var(--font-size-lg);
}

.edit {
  margin: var(--space-3) 0;
}

.grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(11rem, 1fr));
  gap: 0 var(--space-3);
}

.list {
  width: 100%;
  margin-top: var(--space-3);
  border-collapse: collapse;
}

.list th,
.list td {
  padding: var(--space-2);
  border-bottom: 1px solid var(--color-border);
  text-align: left;
}

.list .num {
  text-align: right;
}

.list tr.inactive td {
  color: var(--color-text-muted);
}

.row-actions {
  display: flex;
  justify-content: flex-end;
  gap: var(--space-1);
}

button.small {
  min-height: 2rem;
  padding: 0 var(--space-3);
  font-size: var(--font-size-sm);
}
</style>
