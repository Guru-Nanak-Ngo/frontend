<script setup lang="ts">
/**
 * Admin settings: one tab per group the user may view (GET /settings).
 * Each form is drawn from the backend's schema; only changed fields are saved.
 * Secrets are never shown: leave blank to keep, type to replace, or clear.
 * Field labels come from the backend (English only for now, Q6).
 */
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ApiError } from '@/api/client'
import { useAuthStore } from '@/stores/auth'
import AiAgentTokenPanel from './AiAgentTokenPanel.vue'
import {
  getSettingsGroup,
  listSettingsGroups,
  rotateMpesaCallback,
  saveSettingsGroup,
  testClaude,
  testMpesa,
  testSpeech,
  type SettingsGroup,
} from '@/api/settings'
import ApiErrorMessage from '@/components/ApiErrorMessage.vue'
import { useUnsavedChangesGuard } from '@/composables/useUnsavedChangesGuard'
import { t } from '@/i18n'
import { buildChanges, formFromGroup, inputKind, isSecretValue, validateSettings, type SettingsForm } from './settingsRules'

const auth = useAuthStore()
const route = useRoute()
const router = useRouter()

const groups = ref<{ key: string; label: string; can_update: boolean }[]>([])
const groupsError = ref<unknown>(null)
const loadingGroups = ref(true)

const active = ref<string | null>(null)
const group = ref<SettingsGroup | null>(null)
const form = ref<SettingsForm>({ values: {}, clearSecrets: [] })
const loading = ref(false)
const loadError = ref<unknown>(null)

const saving = ref(false)
const saveError = ref<unknown>(null)
const fieldErrors = ref<Record<string, string>>({})
const serverErrors = ref<Record<string, string>>({})
const notice = ref<string | null>(null)

const mpesaBusy = ref<'test' | 'rotate' | null>(null)
const mpesaMessage = ref<{ ok: boolean; text: string } | null>(null)
const confirmRotate = ref(false)

const aiBusy = ref<'claude' | 'speech' | null>(null)
const aiMessage = ref<{ ok: boolean; text: string } | null>(null)

const changes = computed(() => (group.value ? buildChanges(group.value, form.value) : {}))
const dirty = computed(() => Object.keys(changes.value).length > 0)
const readOnly = computed(() => !group.value?.can_update)

useUnsavedChangesGuard(() => dirty.value)

function tabLabel(key: string, fallback: string): string {
  const k = `settings.groups.${key}`
  const text = t(k)
  return text === k ? fallback : text
}

async function loadGroups(): Promise<void> {
  loadingGroups.value = true
  groupsError.value = null
  try {
    const list = await listSettingsGroups()
    groups.value = Object.entries(list).map(([key, g]) => ({ key, label: g.label, can_update: g.can_update }))
    const wanted = typeof route.query.group === 'string' ? route.query.group : null
    const first = groups.value.find((g) => g.key === wanted)?.key ?? groups.value[0]?.key ?? null
    if (first) await selectGroup(first, true)
  } catch (err) {
    groupsError.value = err
  } finally {
    loadingGroups.value = false
  }
}

async function selectGroup(key: string, force = false): Promise<void> {
  if (!force && key === active.value) return
  if (!force && dirty.value && !window.confirm(t('common.unsavedChanges'))) return
  active.value = key
  notice.value = null
  mpesaMessage.value = null
  aiMessage.value = null
  confirmRotate.value = false
  void router.replace({ query: { ...route.query, group: key } })
  loading.value = true
  loadError.value = null
  try {
    setGroup(await getSettingsGroup(key))
  } catch (err) {
    loadError.value = err
    group.value = null
  } finally {
    loading.value = false
  }
}

function setGroup(next: SettingsGroup): void {
  group.value = next
  form.value = formFromGroup(next)
  fieldErrors.value = {}
  serverErrors.value = {}
  saveError.value = null
}

function errorFor(key: string): string | null {
  const local = fieldErrors.value[key]
  if (local && group.value) {
    const schema = group.value.schema[key]
    return t(local, { min: schema?.min ?? '', max: schema?.max ?? '' })
  }
  return serverErrors.value[key] ?? null
}

function toggleClear(key: string): void {
  const list = form.value.clearSecrets
  form.value.clearSecrets = list.includes(key) ? list.filter((k) => k !== key) : [...list, key]
  form.value.values[key] = ''
}

async function save(): Promise<void> {
  if (!group.value || saving.value || readOnly.value) return
  notice.value = null
  saveError.value = null
  serverErrors.value = {}
  fieldErrors.value = validateSettings(group.value, form.value)
  if (Object.keys(fieldErrors.value).length) return
  if (!dirty.value) {
    notice.value = t('settings.noChanges')
    return
  }
  saving.value = true
  try {
    const result = await saveSettingsGroup(group.value.group, changes.value)
    setGroup(result.data)
    notice.value = t('settings.saved')
  } catch (err) {
    if (err instanceof ApiError && err.kind === 'validation') {
      serverErrors.value = Object.fromEntries(Object.entries(err.fieldErrors).map(([k, v]) => [k, v[0] ?? '']))
    }
    saveError.value = err
  } finally {
    saving.value = false
  }
}

function discard(): void {
  if (group.value) setGroup(group.value)
  notice.value = null
}

async function runTest(): Promise<void> {
  mpesaBusy.value = 'test'
  mpesaMessage.value = null
  try {
    const result = await testMpesa()
    mpesaMessage.value = { ok: result.connected, text: t('settings.mpesa.connected', { env: result.environment }) }
  } catch (err) {
    mpesaMessage.value = {
      ok: false,
      text: err instanceof ApiError && err.kind === 'validation' ? t('settings.mpesa.failed') : t('errors.server'),
    }
  } finally {
    mpesaBusy.value = null
  }
}

async function rotate(): Promise<void> {
  mpesaBusy.value = 'rotate'
  mpesaMessage.value = null
  try {
    const result = await rotateMpesaCallback()
    if (group.value) group.value = { ...group.value, values: { ...group.value.values, callback_url: result.callback_url } }
    mpesaMessage.value = { ok: true, text: t('settings.mpesa.rotated') }
    confirmRotate.value = false
  } catch (err) {
    mpesaMessage.value = { ok: false, text: err instanceof ApiError && err.kind === 'forbidden' ? t('errors.forbidden') : t('errors.server') }
  } finally {
    mpesaBusy.value = null
  }
}

/** Failure text by status: the backend's own message is English only, so we show ours. */
function aiFailure(err: unknown, service: 'claude' | 'speech'): string {
  if (!(err instanceof ApiError)) return t('errors.server')
  if (err.kind === 'forbidden') return t('errors.forbidden')
  if (err.kind === 'network') return t('errors.network')
  if (err.status === 422) return t(`settings.ai.rejected.${service}`)
  if (err.status === 503) return t('settings.ai.unreachable')
  return t('settings.ai.failed')
}

async function runAiTest(service: 'claude' | 'speech'): Promise<void> {
  aiBusy.value = service
  aiMessage.value = null
  try {
    if (service === 'claude') {
      const result = await testClaude()
      aiMessage.value = { ok: result.connected, text: t('settings.ai.claudeOk', { model: result.model }) }
    } else {
      const result = await testSpeech()
      aiMessage.value = { ok: result.connected, text: t('settings.ai.speechOk', { region: result.region }) }
    }
  } catch (err) {
    aiMessage.value = { ok: false, text: aiFailure(err, service) }
  } finally {
    aiBusy.value = null
  }
}

function onTabKey(event: KeyboardEvent, index: number): void {
  const delta = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
  if (!delta || !groups.value.length) return
  const next = groups.value[(index + delta + groups.value.length) % groups.value.length]
  if (next) {
    void selectGroup(next.key)
    void Promise.resolve().then(() => document.getElementById(`tab-${next.key}`)?.focus())
  }
}

watch(
  () => route.query.group,
  (g) => {
    if (typeof g === 'string' && g !== active.value && groups.value.some((x) => x.key === g)) void selectGroup(g)
  },
)

onMounted(loadGroups)
</script>

<template>
  <section class="settings">
    <div class="page-head">
      <div>
        <h1 class="page-title">{{ t('settings.heading') }}</h1>
        <p class="page-intro">{{ t('settings.intro') }}</p>
      </div>
    </div>

    <p v-if="loadingGroups" class="state-message" role="status">{{ t('common.loading') }}</p>
    <ApiErrorMessage v-else-if="groupsError" :error="groupsError">
      <button type="button" @click="loadGroups">{{ t('common.retry') }}</button>
    </ApiErrorMessage>
    <p v-else-if="!groups.length" class="state-message" role="status">{{ t('settings.none') }}</p>

    <template v-else>
      <div class="tabs" role="tablist" :aria-label="t('settings.heading')">
        <button
          v-for="(g, index) in groups"
          :id="`tab-${g.key}`"
          :key="g.key"
          type="button"
          role="tab"
          class="tab"
          :aria-selected="active === g.key"
          :aria-controls="`panel-${g.key}`"
          :tabindex="active === g.key ? 0 : -1"
          @click="selectGroup(g.key)"
          @keydown="onTabKey($event, index)"
        >
          {{ tabLabel(g.key, g.label) }}
          <span v-if="!g.can_update" class="lock" :title="t('settings.readOnly')" aria-hidden="true">🔒</span>
        </button>
      </div>

      <div v-if="active" :id="`panel-${active}`" role="tabpanel" :aria-labelledby="`tab-${active}`" class="panel">
        <p v-if="loading" class="state-message" role="status">{{ t('common.loading') }}</p>
        <ApiErrorMessage v-else-if="loadError" :error="loadError">
          <button type="button" @click="selectGroup(active, true)">{{ t('common.retry') }}</button>
        </ApiErrorMessage>

        <form v-else-if="group" novalidate @submit.prevent="save">
          <p v-if="readOnly" class="info">{{ t('settings.readOnly') }}</p>
          <p v-if="notice" class="notice" role="status">{{ notice }}</p>
          <ApiErrorMessage v-if="saveError" :error="saveError" />

          <div class="fields">
            <div
              v-for="(schema, key) in group.schema"
              :key="key"
              class="field"
              :class="{ wide: inputKind(schema) === 'textarea', toggle: inputKind(schema) === 'checkbox' }"
            >
              <template v-if="inputKind(schema) === 'checkbox'">
                <label class="checkbox">
                  <input v-model="form.values[key]" type="checkbox" :disabled="readOnly || saving" />
                  {{ schema.label ?? key }}
                </label>
              </template>
              <template v-else>
                <label :for="`setting-${key}`">{{ schema.label ?? key }}</label>
                <select
                  v-if="inputKind(schema) === 'select'"
                  :id="`setting-${key}`"
                  v-model="form.values[key]"
                  :disabled="readOnly || saving"
                >
                  <option v-for="(optionLabel, optionValue) in schema.options" :key="optionValue" :value="optionValue">
                    {{ optionLabel }}
                  </option>
                </select>
                <textarea
                  v-else-if="inputKind(schema) === 'textarea'"
                  :id="`setting-${key}`"
                  v-model="form.values[key] as string"
                  rows="3"
                  :maxlength="schema.max"
                  :disabled="readOnly || saving"
                />
                <input
                  v-else
                  :id="`setting-${key}`"
                  v-model="form.values[key] as string"
                  :type="inputKind(schema)"
                  :min="schema.min"
                  :max="inputKind(schema) === 'number' ? schema.max : undefined"
                  :maxlength="inputKind(schema) === 'number' ? undefined : schema.max"
                  :step="schema.type === 'decimal' ? '0.01' : undefined"
                  :autocomplete="schema.secret ? 'new-password' : 'off'"
                  :placeholder="
                    schema.secret
                      ? isSecretValue(group.values[key]) && group.values[key].has_value
                        ? t('settings.secretSaved', { preview: (group.values[key] as { preview: string }).preview })
                        : t('settings.secretEmpty')
                      : undefined
                  "
                  :disabled="readOnly || saving || form.clearSecrets.includes(key)"
                  :aria-invalid="errorFor(key) ? 'true' : 'false'"
                />
                <label
                  v-if="schema.secret && isSecretValue(group.values[key]) && group.values[key].has_value && !readOnly"
                  class="checkbox clear"
                >
                  <input type="checkbox" :checked="form.clearSecrets.includes(key)" @change="toggleClear(key)" />
                  {{ t('settings.clearSecret') }}
                </label>
              </template>
              <p v-if="schema.description" class="hint">{{ schema.description }}</p>
              <p v-else-if="schema.min !== undefined || schema.max !== undefined" class="hint">
                <template v-if="schema.type === 'int' || schema.type === 'decimal'">
                  {{ t('settings.range', { min: schema.min ?? '–', max: schema.max ?? '–' }) }}
                </template>
              </p>
              <p v-if="errorFor(key)" class="field-error">{{ errorFor(key) }}</p>
            </div>
          </div>

          <!-- AI extras -->
          <section v-if="group.group === 'ai'" class="mpesa" aria-labelledby="ai-title">
            <h2 id="ai-title">{{ t('settings.ai.title') }}</h2>
            <p class="warning">{{ t('settings.ai.privacy') }}</p>
            <p v-if="aiMessage" :class="aiMessage.ok ? 'notice' : 'warning'" role="status">{{ aiMessage.text }}</p>
            <div class="buttons">
              <button type="button" class="secondary" :disabled="aiBusy !== null || dirty" @click="runAiTest('claude')">
                {{ aiBusy === 'claude' ? t('settings.mpesa.testing') : t('settings.ai.testClaude') }}
              </button>
              <button type="button" class="secondary" :disabled="aiBusy !== null || dirty" @click="runAiTest('speech')">
                {{ aiBusy === 'speech' ? t('settings.mpesa.testing') : t('settings.ai.testSpeech') }}
              </button>
            </div>
            <p v-if="dirty" class="hint">{{ t('settings.mpesa.saveFirst') }}</p>
          </section>

          <!-- M-Pesa extras -->
          <section v-if="group.group === 'mpesa'" class="mpesa" aria-labelledby="mpesa-title">
            <h2 id="mpesa-title">{{ t('settings.mpesa.title') }}</h2>
            <dl class="definition-list">
              <dt>{{ t('settings.mpesa.callbackUrl') }}</dt>
              <dd class="url">{{ (group.values.callback_url as string) ?? t('common.none') }}</dd>
            </dl>
            <p class="hint">{{ t('settings.mpesa.callbackHint') }}</p>
            <p v-if="mpesaMessage" :class="mpesaMessage.ok ? 'notice' : 'warning'" role="status">{{ mpesaMessage.text }}</p>
            <div class="buttons">
              <button type="button" class="secondary" :disabled="mpesaBusy !== null || dirty" @click="runTest">
                {{ mpesaBusy === 'test' ? t('settings.mpesa.testing') : t('settings.mpesa.test') }}
              </button>
              <button v-if="!readOnly && !confirmRotate" type="button" class="secondary" :disabled="mpesaBusy !== null" @click="confirmRotate = true">
                {{ t('settings.mpesa.rotate') }}
              </button>
            </div>
            <p v-if="dirty" class="hint">{{ t('settings.mpesa.saveFirst') }}</p>
            <div v-if="confirmRotate" class="warning confirm" role="alertdialog" aria-labelledby="rotate-title">
              <p id="rotate-title">{{ t('settings.mpesa.rotateWarning') }}</p>
              <div class="confirm-buttons">
                <button type="button" class="danger" :disabled="mpesaBusy !== null" @click="rotate">
                  {{ mpesaBusy === 'rotate' ? t('common.saving') : t('settings.mpesa.rotateConfirm') }}
                </button>
                <button type="button" class="secondary" :disabled="mpesaBusy !== null" @click="confirmRotate = false">{{ t('common.cancel') }}</button>
              </div>
            </div>
          </section>

          <div v-if="!readOnly" class="buttons save-bar">
            <button type="submit" :disabled="saving">{{ saving ? t('common.saving') : t('settings.save') }}</button>
            <button type="button" class="secondary" :disabled="saving || !dirty" @click="discard">{{ t('settings.discard') }}</button>
            <span v-if="dirty" class="dirty" role="status">{{ t('settings.unsaved', { count: Object.keys(changes).length }) }}</span>
          </div>
        </form>
        <!-- Appointments: AI phone booking agent access (its own actions, outside the settings form) -->
        <AiAgentTokenPanel v-if="group?.group === 'appointments' && auth.can('settings.update')" />
      </div>
    </template>
  </section>
</template>

<style scoped>
.tabs {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1);
  border-bottom: 2px solid var(--color-border);
  margin-bottom: var(--space-4);
}

.tab {
  min-height: 2.5rem;
  margin-bottom: -2px;
  border: 0;
  border-bottom: 3px solid transparent;
  border-radius: var(--radius) var(--radius) 0 0;
  background: transparent;
  color: var(--color-text-muted);
  font-weight: 650;
}

.tab:hover:not(:disabled) {
  background: var(--color-brand-tint);
  color: var(--color-brand-dark);
}

.tab[aria-selected='true'] {
  border-bottom-color: var(--color-accent);
  background: var(--color-brand-tint);
  color: var(--color-brand-dark);
}

.lock {
  font-size: 0.75rem;
}

.fields {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(18rem, 1fr));
  gap: var(--space-1) var(--space-5);
}

.field.wide {
  grid-column: 1 / -1;
}

.field.toggle {
  justify-content: center;
}

/* The shared `.field input` rule stretches inputs; keep checkboxes their own size. */
.field.toggle .checkbox,
.checkbox.clear {
  justify-content: flex-start;
  align-self: flex-start;
  font-size: 1rem;
  font-weight: 600;
}

.field.toggle .checkbox input,
.checkbox.clear input {
  flex: none;
  width: 1.15rem;
  min-height: 0;
  height: 1.15rem;
  padding: 0;
}

.checkbox.clear {
  margin-top: var(--space-1);
  font-size: var(--font-size-sm);
}

.mpesa {
  margin-top: var(--space-4);
  padding-top: var(--space-3);
  border-top: 1px solid var(--color-border);
}

.mpesa h2 {
  margin: 0 0 var(--space-2);
  font-size: 1.0625rem;
}

.url {
  font-family: ui-monospace, monospace;
  font-size: var(--font-size-sm);
  overflow-wrap: anywhere;
}

.confirm {
  margin-top: var(--space-2);
}

.save-bar {
  position: sticky;
  bottom: 0;
  align-items: center;
  margin-top: var(--space-4);
  padding: var(--space-3) 0;
  background: var(--color-surface);
  border-top: 1px solid var(--color-border);
}

.dirty {
  color: var(--color-warning);
  font-weight: 600;
}
</style>
