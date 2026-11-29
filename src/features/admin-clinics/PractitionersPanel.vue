<script setup lang="ts">
/** Doctors (practitioners): list by clinic, add a profile for a staff account, open one to set hours and leave. */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import { ApiError } from '@/api/client'
import { listDepartments, type Department } from '@/api/departments'
import { createPractitioner, listPractitioners, type Practitioner } from '@/api/scheduling'
import { listUsers, type User } from '@/api/users'
import ApiErrorMessage from '@/components/ApiErrorMessage.vue'
import StatusBadge from '@/components/StatusBadge.vue'
import { t } from '@/i18n'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()
const router = useRouter()
const canManage = computed(() => auth.can('departments.manage'))

const departments = ref<Department[]>([])
const department = ref('')
const practitioners = ref<Practitioner[]>([])
const loading = ref(true)
const error = ref<unknown>(null)

const adding = ref(false)
const userSearch = ref('')
const users = ref<User[]>([])
const chosenUser = ref<User | null>(null)
const newDepartment = ref('')
const title = ref('Dr.')
const specialty = ref('')
const online = ref(true)
const formProblem = ref<string | null>(null)
const serverProblem = ref<string | null>(null)
const saveError = ref<unknown>(null)
const saving = ref(false)

let searchTimer: ReturnType<typeof setTimeout> | undefined

async function load(): Promise<void> {
  loading.value = true
  error.value = null
  try {
    practitioners.value = await listPractitioners(department.value || undefined, false)
  } catch (err) {
    error.value = err
  } finally {
    loading.value = false
  }
}

watch(department, load)
watch(userSearch, (term) => {
  clearTimeout(searchTimer)
  chosenUser.value = null
  if (term.trim().length < 2) {
    users.value = []
    return
  }
  searchTimer = setTimeout(async () => {
    try {
      users.value = (await listUsers({ search: term.trim(), status: 'active', per_page: 10 })).data
    } catch {
      users.value = []
    }
  }, 300)
})

async function save(): Promise<void> {
  formProblem.value = null
  serverProblem.value = null
  saveError.value = null
  if (!chosenUser.value || !newDepartment.value) {
    formProblem.value = t('clinics.doctors.chooseUserAndClinic')
    return
  }
  if (saving.value) return
  saving.value = true
  try {
    const created = await createPractitioner({
      user_id: chosenUser.value.id,
      department: newDepartment.value,
      title: title.value.trim() || null,
      specialty: specialty.value.trim() || null,
      accepts_online_booking: online.value,
      is_active: true,
    })
    await router.push({ name: 'admin-practitioner', params: { id: created.id } })
  } catch (err) {
    if (err instanceof ApiError && err.kind === 'validation') {
      serverProblem.value = Object.values(err.fieldErrors)[0]?.[0] ?? t('clinics.doctors.refused')
    } else {
      saveError.value = err
    }
  } finally {
    saving.value = false
  }
}

onMounted(async () => {
  void load()
  try {
    departments.value = await listDepartments(false)
  } catch {
    // The filter is optional.
  }
})
onBeforeUnmount(() => clearTimeout(searchTimer))
</script>

<template>
  <section aria-labelledby="docs-title">
    <div class="panel-head">
      <h2 id="docs-title">{{ t('clinics.tabs.doctors') }}</h2>
      <button v-if="canManage && !adding" type="button" @click="adding = true">{{ t('clinics.doctors.add') }}</button>
    </div>

    <form v-if="adding" class="card add" novalidate @submit.prevent="save">
      <p class="hint">{{ t('clinics.doctors.addHint') }}</p>
      <div class="field">
        <label for="doc-user">{{ t('clinics.doctors.staffAccount') }}</label>
        <input id="doc-user" v-model="userSearch" type="search" autocomplete="off" :placeholder="t('clinics.doctors.searchStaff')" />
      </div>
      <p v-if="chosenUser" class="notice">{{ t('clinics.doctors.chosen', { name: chosenUser.name, email: chosenUser.email }) }}</p>
      <ul v-else-if="users.length" class="users" role="list">
        <li v-for="u in users" :key="u.id">
          <button type="button" class="result" @click="chosenUser = u">{{ u.name }} · {{ u.email }}</button>
        </li>
      </ul>
      <div class="grid">
        <div class="field">
          <label for="doc-dept">{{ t('clinics.doctors.clinic') }}</label>
          <select id="doc-dept" v-model="newDepartment">
            <option value="" disabled>{{ t('clinics.choose') }}</option>
            <option v-for="d in departments" :key="d.slug" :value="d.slug">{{ d.name }}</option>
          </select>
        </div>
        <div class="field">
          <label for="doc-title">{{ t('clinics.doctors.title') }}</label>
          <input id="doc-title" v-model="title" maxlength="20" />
        </div>
        <div class="field">
          <label for="doc-specialty">{{ t('clinics.doctors.specialty') }}</label>
          <input id="doc-specialty" v-model="specialty" maxlength="100" />
        </div>
      </div>
      <label class="checkbox"><input v-model="online" type="checkbox" /> <span>{{ t('clinics.doctors.online') }}</span></label>
      <p v-if="formProblem" class="field-error" role="alert">{{ formProblem }}</p>
      <p v-if="serverProblem" class="field-error" role="alert">{{ serverProblem }}</p>
      <ApiErrorMessage v-if="saveError" :error="saveError" />
      <div class="buttons">
        <button type="submit" :disabled="saving">{{ saving ? t('common.saving') : t('clinics.doctors.create') }}</button>
        <button type="button" class="secondary" :disabled="saving" @click="adding = false">{{ t('common.cancel') }}</button>
      </div>
    </form>

    <div class="field filter">
      <label for="docs-dept">{{ t('clinics.doctors.clinic') }}</label>
      <select id="docs-dept" v-model="department">
        <option value="">{{ t('clinics.doctors.allClinics') }}</option>
        <option v-for="d in departments" :key="d.slug" :value="d.slug">{{ d.name }}</option>
      </select>
    </div>

    <p v-if="loading" class="state-message" role="status">{{ t('common.loading') }}</p>
    <ApiErrorMessage v-else-if="error" :error="error">
      <button type="button" @click="load">{{ t('common.retry') }}</button>
    </ApiErrorMessage>
    <p v-else-if="!practitioners.length" class="state-message">{{ t('clinics.doctors.empty') }}</p>
    <ul v-else class="doctors" role="list">
      <li v-for="p in practitioners" :key="p.id" class="card doctor" :class="{ inactive: !p.is_active }">
        <div>
          <RouterLink :to="{ name: 'admin-practitioner', params: { id: p.id } }"><strong>{{ p.name }}</strong></RouterLink>
          <p class="muted">{{ [p.department?.name, p.specialty].filter(Boolean).join(' · ') }}</p>
        </div>
        <div class="badges">
          <StatusBadge :label="p.is_active ? t('clinics.active') : t('clinics.inactive')" :tone="p.is_active ? 'success' : 'neutral'" />
          <StatusBadge v-if="p.accepts_online_booking" :label="t('clinics.departments.onlineBooking')" />
        </div>
      </li>
    </ul>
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

.add {
  margin: var(--space-3) 0;
}

.grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr));
  gap: 0 var(--space-3);
}

.users {
  margin: 0 0 var(--space-3);
  padding: 0;
  list-style: none;
}

.result {
  width: 100%;
  margin-bottom: var(--space-1);
  border-color: var(--color-border);
  background: var(--color-surface);
  color: var(--color-text);
  text-align: left;
}

.filter {
  max-width: 20rem;
  margin-top: var(--space-3);
}

.doctors {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}

.doctor {
  display: flex;
  justify-content: space-between;
  gap: var(--space-3);
  margin: 0;
}

.doctor p {
  margin: 0;
}

.doctor.inactive {
  opacity: 0.7;
}

.badges {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1);
}
</style>
