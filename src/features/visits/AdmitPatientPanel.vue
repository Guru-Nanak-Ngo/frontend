<script setup lang="ts">
/**
 * Open an admission (inpatient) or emergency visit from the patient record
 * (POST /visits, `visits.open`), then link a pass card to it. If the patient
 * already has an active visit the backend returns that one: staff can turn it
 * into an admission (PATCH) instead of opening a second visit.
 */
import { computed, onMounted, ref, watch } from 'vue'
import { listDepartments, type Department } from '@/api/departments'
import { listPractitioners, type Practitioner } from '@/api/scheduling'
import { openVisit, updateVisit, type VisitDetail, type VisitType } from '@/api/visits'
import ApiErrorMessage from '@/components/ApiErrorMessage.vue'
import LinkCardPanel from '@/components/LinkCardPanel.vue'
import { t } from '@/i18n'
import { useAuthStore } from '@/stores/auth'

const props = defineProps<{ patientId: string; patientName: string }>()
const emit = defineEmits<{ admitted: [visit: VisitDetail]; close: [] }>()

const auth = useAuthStore()

const type = ref<Extract<VisitType, 'inpatient' | 'emergency'>>('inpatient')
const department = ref('')
const practitioner = ref('')
const location = ref('')
const notes = ref('')
const locationMissing = ref(false)
const departments = ref<Department[]>([])
const practitioners = ref<Practitioner[]>([])
const saving = ref(false)
const error = ref<unknown>(null)
/** The visit that exists after submitting: new, or the patient's current one. */
const visit = ref<VisitDetail | null>(null)
const existingOther = ref(false)
const cardCode = ref<string | null>(null)

const canLoadDepartments = computed(() => auth.can('departments.view'))
const hasCard = computed(() => (visit.value?.active_tags.length ?? 0) > 0 || Boolean(cardCode.value))

onMounted(async () => {
  if (!canLoadDepartments.value) return
  try {
    departments.value = await listDepartments(true)
  } catch {
    // Department is optional; the form still works without the list.
  }
})

watch(department, async (slug) => {
  practitioner.value = ''
  practitioners.value = []
  if (!slug || !canLoadDepartments.value) return
  try {
    practitioners.value = await listPractitioners(slug)
  } catch {
    // Optional.
  }
})

async function submit(): Promise<void> {
  locationMissing.value = type.value === 'inpatient' && !location.value.trim()
  if (locationMissing.value || saving.value) return
  saving.value = true
  error.value = null
  try {
    const result = await openVisit({
      patient_id: props.patientId,
      type: type.value,
      department: department.value || undefined,
      practitioner: practitioner.value || undefined,
      location: location.value.trim() || undefined,
      notes: notes.value.trim() || undefined,
    })
    visit.value = result
    existingOther.value = result.type !== type.value
    if (!existingOther.value) emit('admitted', result)
  } catch (err) {
    error.value = err
  } finally {
    saving.value = false
  }
}

async function convert(): Promise<void> {
  if (!visit.value || saving.value) return
  locationMissing.value = type.value === 'inpatient' && !location.value.trim()
  if (locationMissing.value) return
  saving.value = true
  error.value = null
  try {
    visit.value = await updateVisit(visit.value.id, {
      type: type.value,
      location: location.value.trim() || null,
      ...(notes.value.trim() ? { notes: notes.value.trim() } : {}),
    })
    existingOther.value = false
    emit('admitted', visit.value)
  } catch (err) {
    error.value = err
  } finally {
    saving.value = false
  }
}

function onLinked(code: string): void {
  cardCode.value = code
  if (visit.value) emit('admitted', visit.value)
}
</script>

<template>
  <section class="admit card" aria-labelledby="admit-title">
    <h2 id="admit-title">{{ t('visits.admit.title') }}</h2>

    <!-- Step 1: open the visit -->
    <form v-if="!visit || existingOther" novalidate @submit.prevent="existingOther ? convert() : submit()">
      <p v-if="existingOther && visit" class="warning" role="status">
        {{ t('visits.admit.existing', { visit: visit.visit_no, type: t(`checkout.visitType.${visit.type}`) }) }}
      </p>
      <div class="grid">
        <div class="field">
          <label for="admit-type">{{ t('visits.admit.type') }}</label>
          <select id="admit-type" v-model="type">
            <option value="inpatient">{{ t('checkout.visitType.inpatient') }}</option>
            <option value="emergency">{{ t('checkout.visitType.emergency') }}</option>
          </select>
        </div>
        <div v-if="!existingOther && departments.length" class="field">
          <label for="admit-dept">{{ t('visits.admit.department') }}</label>
          <select id="admit-dept" v-model="department">
            <option value="">{{ t('visits.admit.none') }}</option>
            <option v-for="d in departments" :key="d.slug" :value="d.slug">{{ d.name }}</option>
          </select>
        </div>
        <div v-if="!existingOther && practitioners.length" class="field">
          <label for="admit-doc">{{ t('visits.admit.doctor') }}</label>
          <select id="admit-doc" v-model="practitioner">
            <option value="">{{ t('visits.admit.none') }}</option>
            <option v-for="p in practitioners" :key="p.id" :value="p.id">{{ p.name }}</option>
          </select>
        </div>
        <div class="field">
          <label for="admit-location">{{ type === 'inpatient' ? t('visits.admit.locationRequired') : t('visits.admit.location') }}</label>
          <input id="admit-location" v-model="location" maxlength="150" :placeholder="t('visits.admit.locationPlaceholder')" :aria-invalid="locationMissing" />
          <p v-if="locationMissing" class="field-error">{{ t('visits.admit.locationError') }}</p>
        </div>
      </div>
      <div class="field">
        <label for="admit-notes">{{ t('visits.admit.notes') }}</label>
        <textarea id="admit-notes" v-model="notes" rows="2" maxlength="2000"></textarea>
      </div>
      <ApiErrorMessage v-if="error" :error="error" />
      <div class="buttons">
        <button type="submit" :disabled="saving">
          {{ existingOther ? t('visits.admit.convert') : t('visits.admit.open') }}
        </button>
        <button type="button" class="secondary" :disabled="saving" @click="emit('close')">{{ t('common.cancel') }}</button>
      </div>
    </form>

    <!-- Step 2: link a card -->
    <template v-else>
      <p class="notice" role="status">
        {{ t('visits.admit.opened', { visit: visit.visit_no, type: t(`checkout.visitType.${visit.type}`) }) }}
        <span v-if="visit.location"> · {{ visit.location }}</span>
      </p>
      <p v-if="hasCard" class="notice">
        {{ t('visits.admit.cardLinked', { card: cardCode ?? visit.active_tags.map((tag) => tag.code).join(', ') }) }}
      </p>
      <template v-else-if="auth.can('tags.assign')">
        <p>{{ t('visits.admit.linkCard') }}</p>
        <LinkCardPanel :patient-id="props.patientId" :patient-name="props.patientName" autofocus @linked="onLinked" />
      </template>
      <p v-else class="hint">{{ t('visits.admit.noCardPermission') }}</p>
      <button type="button" class="secondary" @click="emit('close')">{{ t('visits.admit.done') }}</button>
    </template>
  </section>
</template>

<style scoped>
.admit h2 {
  margin-top: 0;
  font-size: var(--font-size-lg);
}

.grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr));
  gap: 0 var(--space-3);
}
</style>
