<script setup lang="ts">
/**
 * Access token for the AI phone booking agent (service account `ai_agent`).
 * Status from GET; Generate / Rotate (confirm) / Revoke (confirm).
 * A new token is shown ONCE, kept only in this component's memory, and
 * cleared when the panel closes. Never logged, stored or put in a URL.
 */
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { ApiError } from '@/api/client'
import {
  generateAiAgentToken,
  getAiAgentToken,
  revokeAiAgentToken,
  type AiAgentTokenCreated,
  type AiAgentTokenStatus,
} from '@/api/settings'
import ApiErrorMessage from '@/components/ApiErrorMessage.vue'
import StatusBadge from '@/components/StatusBadge.vue'
import { t } from '@/i18n'
import { formatDateTime } from '@/i18n/format'

const MAX_DAYS = 730

const status = ref<AiAgentTokenStatus | null>(null)
const loading = ref(true)
const loadError = ref<unknown>(null)
const pending = ref<'generate' | 'revoke' | null>(null)
const expiry = ref<'never' | 'days'>('days')
const days = ref<number | string>(365)
const daysError = ref(false)
const busy = ref(false)
const actionError = ref<unknown>(null)
const created = ref<AiAgentTokenCreated | null>(null)
const copied = ref(false)
const message = ref<string | null>(null)
const tokenBox = ref<HTMLInputElement | null>(null)

async function load(): Promise<void> {
  loading.value = true
  loadError.value = null
  try {
    status.value = await getAiAgentToken()
  } catch (err) {
    loadError.value = err
  } finally {
    loading.value = false
  }
}

function choose(action: 'generate' | 'revoke'): void {
  pending.value = action
  actionError.value = null
  daysError.value = false
  message.value = null
}

async function generate(): Promise<void> {
  const n = Number(days.value)
  daysError.value = expiry.value === 'days' && (!Number.isInteger(n) || n < 1 || n > MAX_DAYS)
  if (daysError.value || busy.value) return
  busy.value = true
  actionError.value = null
  try {
    created.value = await generateAiAgentToken(expiry.value === 'days' ? n : undefined)
    copied.value = false
    status.value = { ...created.value }
    pending.value = null
  } catch (err) {
    actionError.value = err
  } finally {
    busy.value = false
  }
}

async function revoke(): Promise<void> {
  if (busy.value) return
  busy.value = true
  actionError.value = null
  try {
    status.value = await revokeAiAgentToken()
    created.value = null
    pending.value = null
    message.value = t('settings.agent.revoked')
  } catch (err) {
    if (err instanceof ApiError && err.kind === 'not_found') {
      pending.value = null
      await load()
    } else actionError.value = err
  } finally {
    busy.value = false
  }
}

async function copy(): Promise<void> {
  if (!created.value) return
  try {
    await navigator.clipboard.writeText(created.value.token)
    copied.value = true
  } catch {
    // No clipboard (e.g. plain http on the hospital network): select the text for Ctrl+C.
    tokenBox.value?.select()
  }
}

function forget(): void {
  created.value = null
  copied.value = false
}

onMounted(load)
onBeforeUnmount(forget)
</script>

<template>
  <section class="agent" aria-labelledby="agent-title">
    <h2 id="agent-title">{{ t('settings.agent.title') }}</h2>
    <p class="hint">{{ t('settings.agent.intro') }}</p>

    <p v-if="loading" class="state-message" role="status">{{ t('common.loading') }}</p>
    <ApiErrorMessage v-else-if="loadError" :error="loadError">
      <button type="button" @click="load">{{ t('common.retry') }}</button>
    </ApiErrorMessage>

    <template v-else-if="status">
      <dl class="definition-list">
        <dt>{{ t('settings.agent.state') }}</dt>
        <dd>
          <StatusBadge v-if="!status.configured" :label="t('settings.agent.none')" tone="neutral" />
          <StatusBadge v-else-if="status.expired" :label="t('settings.agent.expired')" tone="alert" />
          <StatusBadge v-else :label="t('settings.agent.active')" tone="success" />
        </dd>
        <template v-if="status.configured">
          <dt>{{ t('settings.agent.created') }}</dt>
          <dd>{{ formatDateTime(status.created_at) ?? t('common.none') }}</dd>
          <dt>{{ t('settings.agent.lastUsed') }}</dt>
          <dd>{{ formatDateTime(status.last_used_at) ?? t('settings.agent.neverUsed') }}</dd>
          <dt>{{ t('settings.agent.expires') }}</dt>
          <dd>{{ formatDateTime(status.expires_at) ?? t('settings.agent.noExpiry') }}</dd>
        </template>
        <template v-if="status.account">
          <dt>{{ t('settings.agent.account') }}</dt>
          <dd>
            {{ status.account.name }} · {{ status.account.email }}
            <StatusBadge v-if="status.account.status !== 'active'" :label="t('settings.agent.suspended')" tone="alert" />
          </dd>
        </template>
      </dl>

      <!-- Shown once -->
      <div v-if="created" class="once" role="alert">
        <p class="once-title">{{ t('settings.agent.copyNow') }}</p>
        <label class="token-label" for="agent-token">{{ t('settings.agent.token') }}</label>
        <div class="token-row">
          <input id="agent-token" ref="tokenBox" class="token" :value="created.token" readonly autocomplete="off" spellcheck="false" @focus="($event.target as HTMLInputElement).select()" />
          <button type="button" @click="copy">{{ copied ? t('settings.agent.copied') : t('settings.agent.copy') }}</button>
        </div>
        <p v-if="created.usage" class="hint">
          {{ t('settings.agent.usage') }} <code>BACKEND_TOKEN=…</code>
          <br />
          {{ t('settings.agent.baseUrl') }} <code>{{ created.usage.base_url }}</code>
        </p>
        <button type="button" class="secondary" @click="forget">{{ t('settings.agent.done') }}</button>
      </div>

      <p v-if="message" class="notice" role="status">{{ message }}</p>

      <div v-if="!pending && !created" class="buttons">
        <button type="button" @click="choose('generate')">{{ status.configured ? t('settings.agent.rotate') : t('settings.agent.generate') }}</button>
        <button v-if="status.configured" type="button" class="secondary" @click="choose('revoke')">{{ t('settings.agent.revoke') }}</button>
      </div>

      <div v-if="pending === 'generate'" class="confirm-panel" role="group" aria-labelledby="generate-title">
        <p id="generate-title" class="confirm-title">{{ status.configured ? t('settings.agent.rotateWarning') : t('settings.agent.generateTitle') }}</p>
        <fieldset class="expiry">
          <legend>{{ t('settings.agent.expiry') }}</legend>
          <label class="checkbox"><input v-model="expiry" type="radio" value="days" /> {{ t('settings.agent.expiresAfter') }}</label>
          <input v-if="expiry === 'days'" id="agent-days" v-model="days" type="number" min="1" :max="MAX_DAYS" :aria-label="t('settings.agent.days')" :aria-invalid="daysError ? 'true' : 'false'" @keydown.enter.prevent="generate" />
          <label class="checkbox"><input v-model="expiry" type="radio" value="never" /> {{ t('settings.agent.never') }}</label>
        </fieldset>
        <p v-if="daysError" class="field-error">{{ t('settings.agent.daysRange', { max: MAX_DAYS }) }}</p>
        <ApiErrorMessage v-if="actionError" :error="actionError" />
        <div class="confirm-buttons">
          <button type="button" :class="{ danger: status.configured }" :disabled="busy" @click="generate">
            {{ busy ? t('common.saving') : status.configured ? t('settings.agent.rotateConfirm') : t('settings.agent.generate') }}
          </button>
          <button type="button" class="secondary" :disabled="busy" @click="pending = null">{{ t('common.cancel') }}</button>
        </div>
      </div>

      <div v-if="pending === 'revoke'" class="confirm-panel" role="alertdialog" aria-labelledby="revoke-title">
        <p id="revoke-title" class="confirm-title">{{ t('settings.agent.revokeWarning') }}</p>
        <ApiErrorMessage v-if="actionError" :error="actionError" />
        <div class="confirm-buttons">
          <button type="button" class="danger" :disabled="busy" @click="revoke">{{ busy ? t('common.saving') : t('settings.agent.revokeConfirm') }}</button>
          <button type="button" class="secondary" :disabled="busy" @click="pending = null">{{ t('common.cancel') }}</button>
        </div>
      </div>
    </template>
  </section>
</template>

<style scoped>
.agent {
  margin-top: var(--space-4);
  padding-top: var(--space-3);
  border-top: 1px solid var(--color-border);
}

.agent h2 {
  font-size: 1.0625rem;
}

.once {
  margin: var(--space-3) 0;
  padding: var(--space-3);
  border: 2px solid var(--color-accent);
  border-radius: var(--radius);
  background: var(--color-surface-muted);
}

.once-title {
  margin: 0 0 var(--space-2);
  font-weight: 800;
}

.token-label {
  font-weight: 700;
}

.token-row {
  display: flex;
  gap: var(--space-2);
  margin: var(--space-1) 0 var(--space-2);
}

.token {
  flex: 1;
  font-family: ui-monospace, monospace;
}

.confirm-panel {
  margin-top: var(--space-3);
  padding: var(--space-3);
  border: 2px solid var(--color-accent);
  border-radius: var(--radius);
  max-width: 40rem;
}

.confirm-title {
  margin: 0 0 var(--space-2);
  font-weight: 700;
}

.expiry {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2) var(--space-3);
  margin: 0 0 var(--space-2);
  padding: 0;
  border: 0;
}

.expiry input[type='number'] {
  width: 7rem;
}

.expiry legend {
  font-weight: 700;
  margin-bottom: var(--space-1);
}
</style>
