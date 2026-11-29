<script setup lang="ts">
/** Editable consultation notes. The parent saves (PATCH) and signs. */
import {
  CERTAINTIES,
  emptyDiagnosis,
  emptyMedication,
  type NotesForm,
  type NotesProblems,
} from '@/domain/consultation'
import { t } from '@/i18n'

const form = defineModel<NotesForm>({ required: true })
const props = defineProps<{ problems: NotesProblems; disabled?: boolean }>()

const longFields = ['history_of_present_illness', 'examination', 'assessment', 'plan'] as const
const shortFields = ['follow_up', 'patient_advice'] as const

function addDiagnosis(): void {
  form.value.diagnoses.push(emptyDiagnosis())
}

function addMedication(): void {
  form.value.medications.push(emptyMedication())
}
</script>

<template>
  <fieldset class="notes-editor" :disabled="props.disabled">
    <legend class="visually-hidden">{{ t('doctor.notes.heading') }}</legend>

    <div class="field">
      <label for="cn-chief_complaint">{{ t('doctor.notes.fields.chief_complaint') }}</label>
      <input id="cn-chief_complaint" v-model="form.chief_complaint" maxlength="20000" />
    </div>

    <div v-for="field in longFields" :key="field" class="field">
      <label :for="`cn-${field}`">{{ t(`doctor.notes.fields.${field}`) }}</label>
      <textarea :id="`cn-${field}`" v-model="form[field]" rows="3" maxlength="20000"></textarea>
    </div>

    <section class="list" aria-labelledby="cn-diagnoses">
      <h3 id="cn-diagnoses">{{ t('doctor.notes.fields.diagnoses') }}</h3>
      <p class="hint">{{ t('doctor.notes.diagnosesHint') }}</p>
      <div v-for="(row, i) in form.diagnoses" :key="i" class="row diagnosis">
        <div class="field grow">
          <label :for="`cn-dx-${i}`">{{ t('doctor.notes.diagnosis') }}</label>
          <input :id="`cn-dx-${i}`" v-model="row.description" maxlength="500" :aria-invalid="props.problems.diagnoses.includes(i)" />
          <p v-if="props.problems.diagnoses.includes(i)" class="field-error">{{ t('doctor.notes.errors.diagnosis') }}</p>
        </div>
        <div class="field code">
          <label :for="`cn-icd-${i}`">{{ t('doctor.notes.icd10') }}</label>
          <input :id="`cn-icd-${i}`" v-model="row.icd10" maxlength="10" spellcheck="false" :aria-invalid="props.problems.icd10.includes(i)" />
          <p v-if="props.problems.icd10.includes(i)" class="field-error">{{ t('doctor.notes.errors.icd10') }}</p>
        </div>
        <div class="field">
          <label :for="`cn-cert-${i}`">{{ t('doctor.notes.certainty') }}</label>
          <select :id="`cn-cert-${i}`" v-model="row.certainty">
            <option v-for="c in CERTAINTIES" :key="c" :value="c">{{ t(`doctor.notes.certainties.${c}`) }}</option>
          </select>
        </div>
        <button type="button" class="secondary small remove" :aria-label="t('doctor.notes.removeRow')" @click="form.diagnoses.splice(i, 1)">
          ✕
        </button>
      </div>
      <button type="button" class="secondary small" @click="addDiagnosis">{{ t('doctor.notes.addDiagnosis') }}</button>
    </section>

    <section class="list" aria-labelledby="cn-medications">
      <h3 id="cn-medications">{{ t('doctor.notes.fields.medications') }}</h3>
      <p class="hint">{{ t('doctor.notes.medicationsHint') }}</p>
      <div v-for="(row, i) in form.medications" :key="i" class="row medication">
        <div class="field grow">
          <label :for="`cn-med-${i}`">{{ t('doctor.notes.medication') }}</label>
          <input :id="`cn-med-${i}`" v-model="row.name" maxlength="200" :aria-invalid="props.problems.medications.includes(i)" />
          <p v-if="props.problems.medications.includes(i)" class="field-error">{{ t('doctor.notes.errors.medication') }}</p>
        </div>
        <div class="field">
          <label :for="`cn-dose-${i}`">{{ t('doctor.notes.dose') }}</label>
          <input :id="`cn-dose-${i}`" v-model="row.dose" maxlength="100" />
        </div>
        <div class="field">
          <label :for="`cn-route-${i}`">{{ t('doctor.notes.route') }}</label>
          <input :id="`cn-route-${i}`" v-model="row.route" maxlength="50" />
        </div>
        <div class="field">
          <label :for="`cn-freq-${i}`">{{ t('doctor.notes.frequency') }}</label>
          <input :id="`cn-freq-${i}`" v-model="row.frequency" maxlength="100" />
        </div>
        <div class="field">
          <label :for="`cn-dur-${i}`">{{ t('doctor.notes.duration') }}</label>
          <input :id="`cn-dur-${i}`" v-model="row.duration" maxlength="100" />
        </div>
        <button type="button" class="secondary small remove" :aria-label="t('doctor.notes.removeRow')" @click="form.medications.splice(i, 1)">
          ✕
        </button>
      </div>
      <button type="button" class="secondary small" @click="addMedication">{{ t('doctor.notes.addMedication') }}</button>
    </section>

    <div class="field">
      <label for="cn-investigations">{{ t('doctor.notes.fields.investigations') }}</label>
      <textarea id="cn-investigations" v-model="form.investigations" rows="2" aria-describedby="cn-investigations-hint"></textarea>
      <p id="cn-investigations-hint" class="hint">{{ t('doctor.notes.onePerLine') }}</p>
    </div>

    <div v-for="field in shortFields" :key="field" class="field">
      <label :for="`cn-${field}`">{{ t(`doctor.notes.fields.${field}`) }}</label>
      <textarea :id="`cn-${field}`" v-model="form[field]" rows="2" maxlength="20000"></textarea>
    </div>
  </fieldset>
</template>

<style scoped>
.notes-editor {
  margin: 0;
  padding: 0;
  border: 0;
}

.list {
  margin: var(--space-3) 0;
}

.list h3 {
  margin: 0;
  font-size: var(--font-size-base);
}

.row {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: 0 var(--space-2);
  margin-top: var(--space-2);
  padding-top: var(--space-2);
  border-top: 1px dashed var(--color-border);
}

.row .field {
  flex: 1 1 8rem;
  margin-bottom: var(--space-2);
}

.row .field.grow {
  flex: 3 1 14rem;
}

.row .field.code {
  flex: 0 1 7rem;
}

.remove {
  margin-bottom: var(--space-2);
}

button.small {
  min-height: 2rem;
  padding: 0 var(--space-3);
  font-size: var(--font-size-sm);
}
</style>
