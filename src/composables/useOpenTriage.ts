/**
 * Appointments list `record_vitals` but carry no visit id; triage works on the
 * visit. This finds the patient's open visit and opens its triage page.
 */
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { listPatientVisits } from '@/api/tags'

export function useOpenTriage() {
  const router = useRouter()
  const opening = ref<string | null>(null)
  const openError = ref<unknown>(null)
  const noVisit = ref(false)

  async function openTriage(patientId: string): Promise<void> {
    if (opening.value) return
    opening.value = patientId
    openError.value = null
    noVisit.value = false
    try {
      const visit = (await listPatientVisits(patientId)).find((v) => v.status === 'active')
      if (visit) await router.push({ name: 'visit-triage', params: { id: visit.id } })
      else noVisit.value = true
    } catch (err) {
      openError.value = err
    } finally {
      opening.value = null
    }
  }

  return { openTriage, opening, openError, noVisit }
}
