<script setup lang="ts">
/** Departments (clinics): list, add, edit, deactivate, delete (only while it has no doctors). */
import { computed, onMounted, ref } from 'vue'
import { ApiError } from '@/api/client'
import { createDepartment, deleteDepartment, listDepartments, updateDepartment, type Department } from '@/api/departments'
import ApiErrorMessage from '@/components/ApiErrorMessage.vue'
import StatusBadge from '@/components/StatusBadge.vue'
import { emptyDepartmentForm, validateDepartment, type DepartmentForm, type FieldErrors } from '@/domain/clinicSetup'
import { t } from '@/i18n'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()
const canManage = computed(() => auth.can('departments.manage'))

const departments = ref<Department[]>([])
const loading = ref(true)
const error = ref<unknown>(null)
const notice = ref<string | null>(null)
const editing = ref<Department | 'new' | null>(null)
const form = ref<DepartmentForm>(emptyDepartmentForm())
const errors = ref<FieldErrors<DepartmentForm>>({})
const serverErrors = ref<Record<string, string>>({})
const saveError = ref<unknown>(null)
const saving = ref(false)
const deleteProblem = ref<string | null>(null)

async function load(): Promise<void> {
  loading.value = true
  error.value = null
  try {
    departments.value = await listDepartments(false)
  } catch (err) {
    error.value = err
  } finally {
    loading.value = false
  }
}

function open(target: Department | 'new'): void {
  editing.value = target
  notice.value = null
  deleteProblem.value = null
  errors.value = {}
  serverErrors.value = {}
  saveError.value = null
  form.value =
    target === 'new'
      ? emptyDepartmentForm()
      : {
          name: target.name,
          slug: target.slug,
          description: target.description ?? '',
          is_active: target.is_active,
          is_public: target.is_public,
          default_slot_minutes: String(target.default_slot_minutes),
          sort_order: String(target.sort_order),
        }
}

function errorFor(field: keyof DepartmentForm): string | null {
  const key = errors.value[field]
  return key ? t(`clinics.errors.${key}`) : (serverErrors.value[field] ?? null)
}

async function save(): Promise<void> {
  const creating = editing.value === 'new'
  errors.value = validateDepartment(form.value, creating)
  serverErrors.value = {}
  saveError.value = null
  if (Object.keys(errors.value).length || saving.value) return
  saving.value = true
  const body = {
    name: form.value.name.trim(),
    description: form.value.description.trim() || null,
    is_active: form.value.is_active,
    is_public: form.value.is_public,
    default_slot_minutes: Number(form.value.default_slot_minutes),
    sort_order: Number(form.value.sort_order || 0),
    ...(creating && form.value.slug.trim() ? { slug: form.value.slug.trim() } : {}),
  }
  try {
    if (creating) await createDepartment(body)
    else await updateDepartment((editing.value as Department).slug, body)
    notice.value = creating ? t('clinics.departments.added', { name: body.name }) : t('clinics.saved')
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

async function remove(department: Department): Promise<void> {
  if (!window.confirm(t('clinics.departments.deleteConfirm', { name: department.name }))) return
  deleteProblem.value = null
  try {
    await deleteDepartment(department.slug)
    notice.value = t('clinics.departments.deleted', { name: department.name })
    await load()
  } catch (err) {
    if (err instanceof ApiError && err.kind === 'validation') deleteProblem.value = t('clinics.departments.hasDoctors')
    else saveError.value = err
  }
}

onMounted(load)
</script>

<template>
  <section aria-labelledby="dept-title">
    <div class="panel-head">
      <h2 id="dept-title">{{ t('clinics.tabs.departments') }}</h2>
      <button v-if="canManage && editing !== 'new'" type="button" @click="open('new')">{{ t('clinics.departments.add') }}</button>
    </div>
    <p v-if="notice" class="notice" role="status">{{ notice }}</p>
    <p v-if="deleteProblem" class="warning" role="alert">{{ deleteProblem }}</p>
    <ApiErrorMessage v-if="saveError && !editing" :error="saveError" />

    <form v-if="editing" class="card edit" novalidate @submit.prevent="save">
      <div class="grid">
        <div class="field">
          <label for="dept-name">{{ t('clinics.departments.name') }}</label>
          <input id="dept-name" v-model="form.name" maxlength="100" :aria-invalid="Boolean(errorFor('name'))" />
          <p v-if="errorFor('name')" class="field-error">{{ errorFor('name') }}</p>
        </div>
        <div v-if="editing === 'new'" class="field">
          <label for="dept-slug">{{ t('clinics.departments.slug') }}</label>
          <input id="dept-slug" v-model="form.slug" maxlength="60" spellcheck="false" :aria-invalid="Boolean(errorFor('slug'))" aria-describedby="dept-slug-hint" />
          <p id="dept-slug-hint" class="hint">{{ t('clinics.departments.slugHint') }}</p>
          <p v-if="errorFor('slug')" class="field-error">{{ errorFor('slug') }}</p>
        </div>
        <div class="field">
          <label for="dept-slot">{{ t('clinics.departments.slotMinutes') }}</label>
          <input id="dept-slot" v-model="form.default_slot_minutes" inputmode="numeric" :aria-invalid="Boolean(errorFor('default_slot_minutes'))" />
          <p v-if="errorFor('default_slot_minutes')" class="field-error">{{ errorFor('default_slot_minutes') }}</p>
        </div>
        <div class="field">
          <label for="dept-order">{{ t('clinics.departments.sortOrder') }}</label>
          <input id="dept-order" v-model="form.sort_order" inputmode="numeric" :aria-invalid="Boolean(errorFor('sort_order'))" />
          <p v-if="errorFor('sort_order')" class="field-error">{{ errorFor('sort_order') }}</p>
        </div>
      </div>
      <div class="field">
        <label for="dept-desc">{{ t('clinics.departments.description') }}</label>
        <textarea id="dept-desc" v-model="form.description" rows="2" maxlength="1000"></textarea>
      </div>
      <label class="checkbox"><input v-model="form.is_active" type="checkbox" /> <span>{{ t('clinics.departments.active') }}</span></label>
      <label class="checkbox"><input v-model="form.is_public" type="checkbox" /> <span>{{ t('clinics.departments.public') }}</span></label>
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
    <p v-else-if="!departments.length" class="state-message">{{ t('clinics.departments.empty') }}</p>
    <table v-else class="list">
      <thead>
        <tr>
          <th scope="col">{{ t('clinics.departments.name') }}</th>
          <th scope="col">{{ t('clinics.departments.slotMinutes') }}</th>
          <th scope="col">{{ t('clinics.departments.doctors') }}</th>
          <th scope="col">{{ t('clinics.status') }}</th>
          <th v-if="canManage" scope="col"><span class="visually-hidden">{{ t('clinics.actions') }}</span></th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="d in departments" :key="d.slug" :class="{ inactive: !d.is_active }">
          <td><strong>{{ d.name }}</strong> <code class="muted">{{ d.slug }}</code><br /><span class="muted small">{{ d.description }}</span></td>
          <td>{{ t('clinics.minutes', { n: d.default_slot_minutes }) }}</td>
          <td>{{ d.practitioners_count ?? '–' }}</td>
          <td>
            <StatusBadge :label="d.is_active ? t('clinics.active') : t('clinics.inactive')" :tone="d.is_active ? 'success' : 'neutral'" />
            <StatusBadge v-if="d.is_public" :label="t('clinics.departments.onlineBooking')" />
          </td>
          <td v-if="canManage" class="row-actions">
            <button type="button" class="secondary small" @click="open(d)">{{ t('clinics.edit') }}</button>
            <button v-if="!d.practitioners_count" type="button" class="secondary small" @click="remove(d)">{{ t('clinics.delete') }}</button>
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
  grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr));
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
  vertical-align: top;
}

.list tr.inactive td {
  color: var(--color-text-muted);
}

.row-actions {
  display: flex;
  justify-content: flex-end;
  gap: var(--space-1);
}

.small {
  font-size: var(--font-size-sm);
}

button.small {
  min-height: 2rem;
  padding: 0 var(--space-3);
}
</style>
