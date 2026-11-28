<script setup lang="ts">
/**
 * One input for pass cards, three ways in:
 * - USB/keyboard-wedge scanners type the code and press Enter: captured by the field.
 * - Manual entry of the printed card number: type it, then Enter or "Look up".
 * - Camera: decodes the QR with qr-scanner (bundled, lazy-loaded, works offline).
 * Emits `scan` once per value; repeat reads within 1.5 s are ignored.
 * Card values are opaque: never parsed, logged or put in URLs.
 */
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { createDuplicateFilter, isPlausibleCardValue } from '@/domain/cards'
import { t } from '@/i18n'

const props = withDefaults(
  defineProps<{
    /** Visible label for the field. */
    label?: string
    autofocus?: boolean
    /** True while the parent is looking the card up. */
    busy?: boolean
    idPrefix?: string
  }>(),
  { label: undefined, autofocus: true, busy: false, idPrefix: 'card' },
)

const emit = defineEmits<{ scan: [value: string] }>()

type Status = 'idle' | 'starting' | 'scanning' | 'read' | 'invalid' | 'no_camera' | 'denied' | 'camera_error'

const value = ref('')
const status = ref<Status>('idle')
const input = ref<HTMLInputElement | null>(null)
const video = ref<HTMLVideoElement | null>(null)
const cameraOn = ref(false)

const accept = createDuplicateFilter(1500)
let scanner: { start(): Promise<void>; stop(): void; destroy(): void } | null = null

function submit(raw: string): void {
  const trimmed = raw.trim()
  if (!isPlausibleCardValue(trimmed)) {
    status.value = 'invalid'
    return
  }
  if (!accept(trimmed)) return
  status.value = 'read'
  value.value = ''
  emit('scan', trimmed)
}

function onEnter(): void {
  if (!props.busy) submit(value.value)
}

async function startCamera(): Promise<void> {
  if (cameraOn.value) return
  status.value = 'starting'
  try {
    const { default: QrScanner } = await import('qr-scanner')
    if (!(await QrScanner.hasCamera())) {
      status.value = 'no_camera'
      return
    }
    cameraOn.value = true
    await Promise.resolve()
    if (!video.value) throw new Error('no video element')
    scanner = new QrScanner(
      video.value,
      (result: { data: string }) => {
        submit(result.data)
        if (status.value === 'read') stopCamera()
      },
      { returnDetailedScanResult: true, highlightScanRegion: true, preferredCamera: 'environment' },
    )
    await scanner.start()
    status.value = 'scanning'
  } catch (err) {
    stopCamera()
    status.value = err instanceof DOMException && err.name === 'NotAllowedError' ? 'denied' : 'camera_error'
    if (typeof err === 'string' && /not allowed|permission/i.test(err)) status.value = 'denied'
  }
}

function stopCamera(): void {
  scanner?.stop()
  scanner?.destroy()
  scanner = null
  cameraOn.value = false
  input.value?.focus()
}

onMounted(() => {
  if (props.autofocus) input.value?.focus()
})

onBeforeUnmount(stopCamera)

defineExpose({ focus: () => input.value?.focus() })
</script>

<template>
  <div class="qr-scan">
    <div class="field">
      <label :for="`${idPrefix}-value`">{{ label ?? t('cards.scanLabel') }}</label>
      <div class="row">
        <input
          :id="`${idPrefix}-value`"
          ref="input"
          v-model="value"
          type="text"
          autocomplete="off"
          autocapitalize="characters"
          spellcheck="false"
          maxlength="60"
          :aria-describedby="`${idPrefix}-hint ${idPrefix}-status`"
          :disabled="busy"
          @keydown.enter.prevent="onEnter"
        />
        <button type="button" :disabled="busy || !value.trim()" @click="onEnter">{{ t('cards.lookUp') }}</button>
        <button v-if="!cameraOn" type="button" class="secondary" :disabled="busy" @click="startCamera">
          {{ t('cards.useCamera') }}
        </button>
        <button v-else type="button" class="secondary" @click="stopCamera">{{ t('cards.stopCamera') }}</button>
      </div>
      <p :id="`${idPrefix}-hint`" class="hint">{{ t('cards.scanHint') }}</p>
    </div>

    <div v-show="cameraOn" class="camera">
      <video ref="video" muted playsinline :aria-label="t('cards.cameraLabel')"></video>
    </div>

    <p :id="`${idPrefix}-status`" class="status" :class="status" role="status" aria-live="polite">
      <template v-if="busy">{{ t('cards.status.looking') }}</template>
      <template v-else-if="status !== 'idle'">{{ t(`cards.status.${status}`) }}</template>
    </p>
  </div>
</template>

<style scoped>
.row {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}

.row input {
  flex: 1 1 14rem;
  min-height: var(--touch-target-min);
  font-size: 1.125rem;
  letter-spacing: 0.04em;
  font-variant-numeric: tabular-nums;
}

.row button {
  min-height: var(--touch-target-min);
}

.camera {
  margin-top: var(--space-2);
  max-width: 26rem;
  border-radius: var(--radius);
  overflow: hidden;
  background: #000;
}

.camera video {
  display: block;
  width: 100%;
}

.status {
  min-height: 1.5rem;
  margin: var(--space-1) 0 0;
  font-weight: 600;
}

.status.read,
.status.scanning {
  color: var(--color-success);
}

.status.invalid,
.status.no_camera,
.status.denied,
.status.camera_error {
  color: var(--color-alert);
}
</style>
