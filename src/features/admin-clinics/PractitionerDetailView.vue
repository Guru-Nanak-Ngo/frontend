<script setup lang="ts">
/** One doctor: profile (clinic, title, specialty, online booking, active), weekly hours, leave and extra clinics. */
import { computed, onMounted, ref, watch } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import { listDepartments, type Department } from '@/api/departments'
import { getPractitioner, updatePractitioner, type PractitionerDetail } from '@/api/scheduling'
import ApiErrorMessage from '@/components/ApiErrorMessage.vue'
import { t } from '@/i18n'
import { useAuthStore } from '@/stores/auth'
import ExceptionsPanel from './ExceptionsPanel.vue'
import WeeklySchedulePanel from './WeeklySchedulePanel.vue'

const route = useRoute()
const auth = useAuthStore()

const practitioner = ref<PractitionerDetail | null>(null)
const departments = ref<Department[]>([])
const loading = ref(true)
const error = ref<unknown>(null)
const notice = ref<string | null>(null)
const saveError = ref<unknown>(null)
const saving = ref(false)
const form = ref({ department: '', title: '', specialty: '', bio: '', accepts_online_booking: true, is_active: true })

const id = computed(() => String(route.params.id))
const canEditProfile = computed(() => auth.can('departments.manage'))
/** `schedules.manage_own` only works on your own profile; the backend refuses others with 403. */
const canManageHours = computed(() => auth.can('schedules.manage') || auth.can('schedules.manage_own'))

async function load(): Promise<void> {
  loading.value = true
  error.value = null
  try {
    const p = await getPractitioner(id.value)
    practitioner.value = p
    form.value = {
      department: p.department?.slug ?? '',
      title: p.title ?? '',
      specialty: p.specialty ?? '',
      bio: p.bio ?? '',
      accepts_online_booking: p.accepts_online_booking,
      is_active: p.is_active,
    }
  } catch (err) {
    error.value = err
  } finally {
    loading.value = false
  }
}

async function save(): Promise<void> {
  if (saving.value) return
  saving.value = true
  saveError.value = null
  notice.value = null
  try {
    practitioner.value = await updatePractitioner(id.value, {
      department: form.value.department || undefined,
      title: form.value.title.trim() || null,
      specialty: form.value.specialty.trim() || null,
      bio: form.value.bio.trim() || null,
      accepts_online_booking: form.value.accepts_online_booking,
      is_active: form.value.is_active,
    })
    notice.value = t('clinics.saved')
  } catch (err) {
    saveError.value = err
  } finally {
    saving.value = false
  }
}

watch(id, load)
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
  <section class="practitioner">
    <RouterLink class="back-link" :to="{ name: 'admin-clinics', query: { tab: 'doctors' } }">{{ t('clinics.back') }}</RouterLink>

    <p v-if="loading" class="state-message" role="status">{{ t('common.loading') }}</p>
    <ApiErrorMessage v-else-if="error" :error="error">
      <button type="button" @click="load">{{ t('common.retry') }}</button>
    </ApiErrorMessage>

    <template v-else-if="practitioner">
      <div class="page-head">
        <div>
          <h1 class="page-title">{{ practitioner.name }}</h1>
          <p class="page-intro">
            {{ [practitioner.department?.name, practitioner.specialty].filter(Boolean).join(' · ') }}
            <span v-if="practitioner.user"> · {{ practitioner.user.email }}</span>
          </p>
        </div>
      </div>

      <form class="card" novalidate @submit.prevent="save">
        <h2>{{ t('clinics.doctors.profile') }}</h2>
        <fieldset :disabled="!canEditProfile || saving" class="plain">
          <div class="grid">
            <div class="field">
              <label for="pd-dept">{{ t('clinics.doctors.clinic') }}</label>
              <select id="pd-dept" v-model="form.department">
                <option v-for="d in departments" :key="d.slug" :value="d.slug">{{ d.name }}</option>
              </select>
            </div>
            <div class="field">
              <label for="pd-title">{{ t('clinics.doctors.title') }}</label>
              <input id="pd-title" v-model="form.title" maxlength="20" />
            </div>
            <div class="field">
              <label for="pd-specialty">{{ t('clinics.doctors.specialty') }}</label>
              <input id="pd-specialty" v-model="form.specialty" maxlength="100" />
            </div>
          </div>
          <div class="field">
            <label for="pd-bio">{{ t('clinics.doctors.bio') }}</label>
            <textarea id="pd-bio" v-model="form.bio" rows="2" maxlength="1000"></textarea>
          </div>
          <label class="checkbox"><input v-model="form.accepts_online_booking" type="checkbox" /> <span>{{ t('clinics.doctors.online') }}</span></label>
          <label class="checkbox"><input v-model="form.is_active" type="checkbox" /> <span>{{ t('clinics.doctors.activeLabel') }}</span></label>
        </fieldset>
        <p v-if="notice" class="notice" role="status">{{ notice }}</p>
        <ApiErrorMessage v-if="saveError" :error="saveError" />
        <button v-if="canEditProfile" type="submit" :disabled="saving">{{ saving ? t('common.saving') : t('clinics.save') }}</button>
      </form>

      <WeeklySchedulePanel :practitioner-id="practitioner.id" :can-manage="canManageHours" />
      <ExceptionsPanel :practitioner-id="practitioner.id" :can-manage="canManageHours" />
    </template>
  </section>
</template>

<style scoped>
.practitioner {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.card h2 {
  margin-top: 0;
  font-size: var(--font-size-lg);
}

.plain {
  margin: 0;
  padding: 0;
  border: 0;
}

.grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr));
  gap: 0 var(--space-3);
}
</style>
