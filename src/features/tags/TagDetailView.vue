<script setup lang="ts">
/** One pass card: state, current pairing, full history, and inventory actions. */
import { computed, reactive, ref, watch } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import { ApiError } from '@/api/client'
import { getTag, markTagLost, releaseTag, retireTag, updateTag, type Tag } from '@/api/tags'
import ApiErrorMessage from '@/components/ApiErrorMessage.vue'
import CardStatusBadge from '@/components/CardStatusBadge.vue'
import { cardStateFromTag } from '@/domain/cards'
import { t } from '@/i18n'
import { formatDateTime } from '@/i18n/format'
import { useAuthStore } from '@/stores/auth'
import { usePrintQueue } from '@/stores/printQueue'

const props = defineProps<{ id: string }>()

const auth = useAuthStore()
const router = useRouter()
const queue = usePrintQueue()

type Action = 'edit' | 'release' | 'lost' | 'retire'

const tag = ref<Tag | null>(null)
const loading = ref(true)
const loadError = ref<unknown>(null)

const pending = ref<Action | null>(null)
const note = ref('')
const edit = reactive({ label: '', rfid_uid: '' })
const saving = ref(false)
const actionError = ref<unknown>(null)
const fieldMessage = ref<string | null>(null)
const notice = ref<string | null>(null)

const state = computed(() => (tag.value ? cardStateFromTag(tag.value.status) : null))
const can = computed(() => ({
  edit: auth.can('tags.manage'),
  release: auth.can('tags.assign') && tag.value?.status === 'assigned',
  lost: auth.can('tags.assign') && (tag.value?.status === 'available' || tag.value?.status === 'assigned'),
  retire: auth.can('tags.manage') && tag.value?.status !== 'retired',
}))

async function load(): Promise<void> {
  loading.value = true
  loadError.value = null
  try {
    tag.value = await getTag(props.id)
  } catch (err) {
    loadError.value = err
    tag.value = null
  } finally {
    loading.value = false
  }
}

watch(() => props.id, load, { immediate: true })

function choose(action: Action): void {
  pending.value = action
  note.value = ''
  actionError.value = null
  fieldMessage.value = null
  notice.value = null
  if (action === 'edit' && tag.value) {
    edit.label = tag.value.label ?? ''
    edit.rfid_uid = tag.value.rfid_uid ?? ''
  }
}

async function confirm(): Promise<void> {
  const current = tag.value
  if (!current || !pending.value || saving.value) return
  saving.value = true
  actionError.value = null
  fieldMessage.value = null
  try {
    const text = note.value.trim() || undefined
    if (pending.value === 'edit') {
      await updateTag(current.id, {
        label: edit.label.trim() || null,
        rfid_uid: edit.rfid_uid.trim() || null,
      })
    } else if (pending.value === 'release') await releaseTag(current.id, text)
    else if (pending.value === 'lost') await markTagLost(current.id, text ?? '')
    else await retireTag(current.id, text ?? '')
    notice.value = t(`tagsAdmin.detail.done.${pending.value}`)
    pending.value = null
    await load()
  } catch (err) {
    if (err instanceof ApiError && err.kind === 'validation') fieldMessage.value = Object.values(err.fieldErrors)[0]?.[0] ?? null
    actionError.value = err
  } finally {
    saving.value = false
  }
}

function printThis(): void {
  if (!tag.value) return
  queue.set([tag.value])
  void router.push({ name: 'tag-print' })
}
</script>

<template>
  <section>
    <RouterLink class="back-link" :to="{ name: 'tag-inventory' }">{{ t('tagsAdmin.backToInventory') }}</RouterLink>

    <p v-if="loading && !tag" class="state-message" role="status">{{ t('common.loading') }}</p>
    <ApiErrorMessage v-else-if="loadError" :error="loadError">
      <button type="button" @click="load">{{ t('common.retry') }}</button>
    </ApiErrorMessage>

    <template v-else-if="tag && state">
      <div class="page-head">
        <div>
          <h1 class="page-title mono">{{ tag.code }}</h1>
          <p class="page-intro">{{ tag.label ?? t('tagsAdmin.noBatch') }}</p>
        </div>
        <div class="buttons">
          <CardStatusBadge :state="state" />
          <button type="button" class="secondary" @click="printThis">{{ t('tagsAdmin.detail.print') }}</button>
        </div>
      </div>

      <p v-if="notice" class="notice" role="status">{{ notice }}</p>

      <dl class="definition-list">
        <dt>{{ t('tagsAdmin.detail.qr') }}</dt>
        <dd class="mono">{{ tag.qr_payload }}</dd>
        <dt>RFID</dt>
        <dd class="mono">{{ tag.rfid_uid ?? t('common.none') }}</dd>
        <dt>{{ t('tagsAdmin.columns.linkedTo') }}</dt>
        <dd>
          <template v-if="tag.paired_to">
            <RouterLink v-if="auth.can('patients.view')" :to="{ name: 'patient', params: { id: tag.paired_to.patient.id } }">
              {{ tag.paired_to.patient.full_name }}
            </RouterLink>
            <span v-else>{{ tag.paired_to.patient.patient_no }}</span>
            · {{ tag.paired_to.patient.patient_no }}
            <template v-if="tag.paired_to.visit"> · {{ tag.paired_to.visit.visit_no }}</template>
            <span class="muted"> · {{ t('tagsAdmin.detail.since', { time: formatDateTime(tag.paired_to.assigned_at) ?? '' }) }}</span>
          </template>
          <span v-else class="muted">{{ t('tagsAdmin.detail.notLinked') }}</span>
        </dd>
        <template v-if="tag.lost_at">
          <dt>{{ t('tagsAdmin.detail.lostAt') }}</dt>
          <dd>{{ formatDateTime(tag.lost_at) }}</dd>
        </template>
        <dt>{{ t('tagsAdmin.columns.created') }}</dt>
        <dd>{{ formatDateTime(tag.created_at) ?? t('common.none') }}</dd>
      </dl>

      <div class="buttons actions">
        <button v-if="can.edit" type="button" class="secondary" @click="choose('edit')">{{ t('tagsAdmin.detail.edit') }}</button>
        <button v-if="can.release" type="button" class="secondary" @click="choose('release')">{{ t('tagsAdmin.detail.release') }}</button>
        <button v-if="can.lost" type="button" class="secondary" @click="choose('lost')">{{ t('tagsAdmin.detail.lost') }}</button>
        <button v-if="can.retire" type="button" class="secondary" @click="choose('retire')">{{ t('tagsAdmin.detail.retire') }}</button>
      </div>

      <form v-if="pending" class="confirm-panel" @submit.prevent="confirm">
        <p class="confirm-title">{{ t(`tagsAdmin.detail.confirm.${pending}`, { code: tag.code }) }}</p>
        <template v-if="pending === 'edit'">
          <div class="field">
            <label for="edit-label">{{ t('tagsAdmin.batchLabel') }}</label>
            <input id="edit-label" v-model="edit.label" maxlength="100" />
          </div>
          <div class="field">
            <label for="edit-rfid">{{ t('tagsAdmin.detail.rfidUid') }}</label>
            <input id="edit-rfid" v-model="edit.rfid_uid" maxlength="40" autocomplete="off" spellcheck="false" />
            <p class="hint">{{ t('tagsAdmin.detail.rfidHint') }}</p>
          </div>
        </template>
        <div v-else class="field">
          <label for="action-note">{{ t('tagsAdmin.detail.note') }}</label>
          <textarea id="action-note" v-model="note" rows="2" maxlength="500" />
        </div>
        <p v-if="fieldMessage" class="field-error">{{ fieldMessage }}</p>
        <ApiErrorMessage v-else-if="actionError" :error="actionError" />
        <div class="confirm-buttons">
          <button type="submit" :class="{ danger: pending === 'lost' || pending === 'retire' }" :disabled="saving">
            {{ saving ? t('common.saving') : t(`tagsAdmin.detail.go.${pending}`) }}
          </button>
          <button type="button" class="secondary" :disabled="saving" @click="pending = null">{{ t('common.cancel') }}</button>
        </div>
      </form>

      <section class="history" aria-labelledby="history-title">
        <h2 id="history-title">{{ t('tagsAdmin.detail.history') }}</h2>
        <p v-if="!tag.history?.length" class="muted">{{ t('tagsAdmin.detail.noHistory') }}</p>
        <div v-else class="table-wrap">
          <table>
            <thead>
              <tr>
                <th scope="col">{{ t('patients.fields.patientNo') }}</th>
                <th scope="col">{{ t('cards.scan.visit') }}</th>
                <th scope="col">{{ t('tagsAdmin.detail.linked') }}</th>
                <th scope="col">{{ t('tagsAdmin.detail.released') }}</th>
                <th scope="col">{{ t('tagsAdmin.detail.reason') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(h, i) in tag.history" :key="`${h.assigned_at}-${i}`">
                <td>
                  <RouterLink v-if="auth.can('patients.view')" :to="{ name: 'patient', params: { id: h.patient.id } }">{{ h.patient.patient_no }}</RouterLink>
                  <span v-else>{{ h.patient.patient_no }}</span>
                </td>
                <td>{{ h.visit?.visit_no ?? t('common.none') }}</td>
                <td>{{ formatDateTime(h.assigned_at) }}<span v-if="h.assigned_by" class="muted"> · {{ h.assigned_by }}</span></td>
                <td>
                  <template v-if="h.released_at">
                    {{ formatDateTime(h.released_at) }}<span v-if="h.released_by" class="muted"> · {{ h.released_by }}</span>
                  </template>
                  <span v-else class="muted">{{ t('tagsAdmin.detail.current') }}</span>
                </td>
                <td>{{ h.release_reason ? t(`tagsAdmin.reasons.${h.release_reason}`) : '–' }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </template>
  </section>
</template>

<style scoped>
.mono {
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.03em;
}

.actions {
  margin: var(--space-3) 0;
}

.confirm-panel {
  margin-bottom: var(--space-4);
  padding: var(--space-3);
  border: 2px solid var(--color-accent);
  border-radius: var(--radius);
  background: var(--color-surface-muted);
  max-width: 36rem;
}

.confirm-title {
  margin: 0 0 var(--space-2);
  font-weight: 700;
}

.history h2 {
  font-size: 1.0625rem;
}

.muted {
  color: var(--color-text-muted);
}
</style>
