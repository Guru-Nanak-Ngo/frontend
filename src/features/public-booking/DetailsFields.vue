<script setup lang="ts">
/** "Your details" step. Validation lives in bookingRules.ts; server messages arrive via `serverErrors`. */
import { t } from '@/i18n'
import { hospitalToday } from '@/i18n/format'
import type { DetailsErrors, DetailsField, DetailsForm } from './bookingRules'

const form = defineModel<DetailsForm>({ required: true })
const website = defineModel<string>('website', { required: true })

const props = defineProps<{
  errors: DetailsErrors
  serverErrors: Partial<Record<DetailsField, string>>
}>()

const today = hospitalToday()

function errorFor(field: DetailsField): string | null {
  const key = props.errors[field]
  if (key) return t(key)
  return props.serverErrors[field] ?? null
}

const id = (field: string) => `pb-${field}`
</script>

<template>
  <div class="details">
    <div class="row">
      <div class="field">
        <label :for="id('first_name')">{{ t('publicBooking.details.firstName') }}</label>
        <input
          :id="id('first_name')"
          v-model="form.first_name"
          autocomplete="given-name"
          maxlength="80"
          required
          :aria-invalid="Boolean(errorFor('first_name'))"
          :aria-describedby="errorFor('first_name') ? id('first_name-error') : undefined"
        />
        <p v-if="errorFor('first_name')" :id="id('first_name-error')" class="field-error">{{ errorFor('first_name') }}</p>
      </div>
      <div class="field">
        <label :for="id('last_name')">{{ t('publicBooking.details.lastName') }}</label>
        <input
          :id="id('last_name')"
          v-model="form.last_name"
          autocomplete="family-name"
          maxlength="80"
          required
          :aria-invalid="Boolean(errorFor('last_name'))"
          :aria-describedby="errorFor('last_name') ? id('last_name-error') : undefined"
        />
        <p v-if="errorFor('last_name')" :id="id('last_name-error')" class="field-error">{{ errorFor('last_name') }}</p>
      </div>
    </div>

    <div class="row">
      <div class="field">
        <label :for="id('other_names')">{{ t('publicBooking.details.otherNames') }}</label>
        <input :id="id('other_names')" v-model="form.other_names" autocomplete="additional-name" maxlength="80" />
      </div>
      <div class="field">
        <label :for="id('gender')">{{ t('publicBooking.details.gender') }}</label>
        <select :id="id('gender')" v-model="form.gender">
          <option value="">{{ t('publicBooking.details.genderChoose') }}</option>
          <option value="female">{{ t('publicBooking.details.genders.female') }}</option>
          <option value="male">{{ t('publicBooking.details.genders.male') }}</option>
          <option value="other">{{ t('publicBooking.details.genders.other') }}</option>
        </select>
      </div>
    </div>

    <div class="row">
      <div class="field">
        <label :for="id('date_of_birth')">{{ t('publicBooking.details.dob') }}</label>
        <input
          :id="id('date_of_birth')"
          v-model="form.date_of_birth"
          type="date"
          autocomplete="bday"
          :max="today"
          required
          :aria-invalid="Boolean(errorFor('date_of_birth'))"
          :aria-describedby="id('date_of_birth-hint')"
        />
        <p :id="id('date_of_birth-hint')" class="hint">{{ t('publicBooking.details.dobHint') }}</p>
        <p v-if="errorFor('date_of_birth')" class="field-error">{{ errorFor('date_of_birth') }}</p>
      </div>
      <div class="field">
        <label :for="id('phone')">{{ t('publicBooking.details.phone') }}</label>
        <input
          :id="id('phone')"
          v-model="form.phone"
          type="tel"
          inputmode="tel"
          autocomplete="tel-national"
          required
          :aria-invalid="Boolean(errorFor('phone'))"
          :aria-describedby="id('phone-hint')"
        />
        <p :id="id('phone-hint')" class="hint">{{ t('publicBooking.details.phoneHint') }}</p>
        <p v-if="errorFor('phone')" class="field-error">{{ errorFor('phone') }}</p>
      </div>
    </div>

    <div class="field">
      <label :for="id('email')">{{ t('publicBooking.details.email') }}</label>
      <input
        :id="id('email')"
        v-model="form.email"
        type="email"
        autocomplete="email"
        :aria-invalid="Boolean(errorFor('email'))"
        :aria-describedby="id('email-hint')"
      />
      <p :id="id('email-hint')" class="hint">{{ t('publicBooking.details.emailHint') }}</p>
      <p v-if="errorFor('email')" class="field-error">{{ errorFor('email') }}</p>
    </div>

    <div class="field">
      <label :for="id('reason')">{{ t('publicBooking.details.reason') }}</label>
      <textarea
        :id="id('reason')"
        v-model="form.reason"
        rows="3"
        maxlength="1000"
        :aria-invalid="Boolean(errorFor('reason'))"
        :aria-describedby="id('reason-hint')"
      ></textarea>
      <p :id="id('reason-hint')" class="hint">{{ t('publicBooking.details.reasonHint') }}</p>
      <p v-if="errorFor('reason')" class="field-error">{{ errorFor('reason') }}</p>
    </div>

    <!-- Honeypot for bots: hidden from people and assistive tech, must stay empty. -->
    <div class="honeypot" aria-hidden="true">
      <label :for="id('website')">{{ t('publicBooking.details.honeypot') }}</label>
      <input :id="id('website')" v-model="website" name="website" type="text" tabindex="-1" autocomplete="off" />
    </div>

    <label class="checkbox consent">
      <input v-model="form.consent" type="checkbox" :aria-invalid="Boolean(errorFor('consent'))" />
      <span>{{ t('publicBooking.details.consent') }}</span>
    </label>
    <p v-if="errorFor('consent')" class="field-error">{{ errorFor('consent') }}</p>
  </div>
</template>

<style scoped>
.row {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr));
  gap: 0 var(--space-3);
}

.consent {
  align-items: flex-start;
  margin-top: var(--space-2);
}

.honeypot {
  position: absolute;
  left: -10000px;
  width: 1px;
  height: 1px;
  overflow: hidden;
}
</style>
