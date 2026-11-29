<script setup lang="ts">
/**
 * Shown right after a patient is registered (registration or new patient):
 * front office can give the patient a pass card now. The card is scanned and
 * checked like everywhere else (only an unused card is linked). With
 * `visits.open` an outpatient visit is opened when the patient has none
 * (POST /tags/pair with open_visit); a later appointment check-in reuses it.
 */
import { computed, ref } from 'vue'
import LinkCardPanel from '@/components/LinkCardPanel.vue'
import { t } from '@/i18n'
import { useAuthStore } from '@/stores/auth'

defineProps<{ patientId: string; patientName: string; patientNo: string; continueLabel: string }>()
const emit = defineEmits<{ continue: [] }>()

const auth = useAuthStore()
const canOpen = computed(() => auth.can('visits.open'))
const linked = ref<string | null>(null)
</script>

<template>
  <section class="card-step" aria-labelledby="card-step-title">
    <p class="notice" role="status">{{ t('cards.atRegistration.registered', { number: patientNo }) }}</p>
    <h2 id="card-step-title">{{ t('cards.atRegistration.title') }}</h2>
    <p v-if="linked" class="notice" role="status">{{ t('cards.atRegistration.linked', { code: linked }) }}</p>
    <p v-else class="hint">{{ canOpen ? t('cards.atRegistration.hint') : t('cards.atRegistration.hintNoOpen') }}</p>
    <LinkCardPanel v-if="!linked" :patient-id="patientId" :patient-name="patientName" :open-visit="canOpen" autofocus @linked="linked = $event" />
    <div class="buttons">
      <button type="button" :class="{ secondary: !linked }" @click="emit('continue')">
        {{ linked ? continueLabel : t('cards.atRegistration.skip') }}
      </button>
    </div>
  </section>
</template>

<style scoped>
.card-step {
  max-width: 44rem;
}

.card-step h2 {
  font-size: 1.125rem;
}

.buttons {
  margin-top: var(--space-3);
}
</style>
