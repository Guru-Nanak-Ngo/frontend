<script setup lang="ts">
/**
 * Printable sheet of QR labels. Generic (value + caption), so it serves pass
 * cards now and lab specimen labels later. QR codes are drawn as SVG by the
 * bundled `qrcode` library (lazy-loaded, works offline).
 *
 * CLAUDE.md rule 5: `value` is encoded exactly as given (an opaque token from
 * the backend). Labels carry no patient data.
 */
import { onBeforeUnmount, ref, watch } from 'vue'
import BrandLogo from '@/components/BrandLogo.vue'
import type { LabelLayout, QrLabelItem } from '@/components/qrLabels'
import { t } from '@/i18n'

const props = withDefaults(defineProps<{ items: QrLabelItem[]; layout?: LabelLayout; title?: string; footer?: string }>(), {
  layout: 'card',
  title: undefined,
  footer: undefined,
})

const emit = defineEmits<{ ready: [] }>()

const svgs = ref<Record<string, string>>({})
const failed = ref(false)

/** Page size per layout, injected while the sheet is shown (an @page rule can't be scoped). */
const PAGE_RULES: Record<LabelLayout, string> = {
  card: '@page { size: A4 portrait; margin: 8mm 10mm; }',
  sticker: '@page { size: A4 portrait; margin: 13mm 7mm; }',
  thermal: '@page { size: 50mm 25mm; margin: 0; }',
}
let pageStyle: HTMLStyleElement | null = null

function applyPageRule(layout: LabelLayout): void {
  pageStyle ??= document.head.appendChild(document.createElement('style'))
  pageStyle.dataset.qrLabelSheet = 'page'
  pageStyle.textContent = `@media print { ${PAGE_RULES[layout]} }`
}

async function render(): Promise<void> {
  failed.value = false
  try {
    const QRCode = (await import('qrcode')).default
    const entries = await Promise.all(
      props.items.map(async (item) => [
        item.key,
        await QRCode.toString(item.value, { type: 'svg', errorCorrectionLevel: 'M', margin: 1 }),
      ] as const),
    )
    svgs.value = Object.fromEntries(entries)
    emit('ready')
  } catch {
    failed.value = true
  }
}

watch(() => props.items, render, { immediate: true, deep: true })
watch(() => props.layout, applyPageRule, { immediate: true })
onBeforeUnmount(() => {
  pageStyle?.remove()
  pageStyle = null
})
</script>

<template>
  <div class="qr-sheet" :class="`layout-${layout}`">
    <p v-if="failed" class="field-error no-print" role="alert">{{ t('print.qrFailed') }}</p>
    <div v-for="item in items" :key="item.key" class="label">
      <template v-if="layout === 'card'">
        <div class="card-head">
          <BrandLogo variant="emblem" size="7mm" />
          <span class="card-title">{{ title ?? t('app.title') }}</span>
        </div>
        <div class="card-body">
          <!-- eslint-disable-next-line vue/no-v-html -- SVG generated locally by qrcode from an opaque token -->
          <div class="qr" :aria-label="t('print.qrFor', { code: item.caption })" role="img" v-html="svgs[item.key] ?? ''"></div>
          <div class="card-text">
            <span class="card-kicker">{{ t('print.cardKicker') }}</span>
            <span class="caption">{{ item.caption }}</span>
          </div>
        </div>
        <div class="card-foot">{{ footer ?? t('print.cardFooter') }}</div>
      </template>
      <template v-else>
        <!-- eslint-disable-next-line vue/no-v-html -- SVG generated locally by qrcode from an opaque token -->
        <div class="qr" :aria-label="t('print.qrFor', { code: item.caption })" role="img" v-html="svgs[item.key] ?? ''"></div>
        <span class="caption">{{ item.caption }}</span>
      </template>
    </div>
  </div>
</template>

<style scoped>
.qr-sheet {
  display: grid;
  justify-content: center;
  color: #000;
  background: #fff;
}

.label {
  box-sizing: border-box;
  break-inside: avoid;
  page-break-inside: avoid;
  overflow: hidden;
  background: #fff;
}

.qr :deep(svg) {
  display: block;
  width: 100%;
  height: 100%;
}

.caption {
  font-family: ui-monospace, 'DejaVu Sans Mono', monospace;
  font-weight: 800;
  letter-spacing: 0.04em;
  color: #000;
}

/* Credit-card sheets: 2 × 5 CR80 cards per A4 page. */
.layout-card {
  grid-template-columns: repeat(2, 85.6mm);
  grid-auto-rows: 54mm;
  gap: 2mm 6mm;
}

.layout-card .label {
  display: flex;
  flex-direction: column;
  width: 85.6mm;
  height: 54mm;
  padding: 3mm 4mm;
  border: 0.3mm dashed #9aa4b2;
  border-radius: 3mm;
}

.layout-card .label:nth-child(10n) {
  break-after: page;
}

.card-head {
  display: flex;
  align-items: center;
  gap: 2mm;
  padding-bottom: 1.5mm;
  border-bottom: 0.6mm solid #facf07;
}

.card-title {
  font-size: 3.4mm;
  font-weight: 800;
  color: #0621b4;
}

.card-body {
  flex: 1;
  display: flex;
  align-items: center;
  gap: 3mm;
  padding-top: 2mm;
}

.layout-card .qr {
  width: 30mm;
  height: 30mm;
  flex: none;
}

.card-text {
  display: flex;
  flex-direction: column;
  gap: 1mm;
}

.card-kicker {
  font-size: 2.6mm;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: #4a5560;
}

.layout-card .caption {
  font-size: 4.2mm;
}

.card-foot {
  font-size: 2.3mm;
  color: #4a5560;
}

/* Sticker sheets: 3 × 8 per A4 page (63.5 × 33.9 mm). */
.layout-sticker {
  grid-template-columns: repeat(3, 63.5mm);
  grid-auto-rows: 33.9mm;
  gap: 0 2.5mm;
}

.layout-sticker .label {
  display: flex;
  align-items: center;
  gap: 3mm;
  padding: 2mm 3mm;
  border: 0.2mm dotted #c9d1d9;
}

.layout-sticker .label:nth-child(24n) {
  break-after: page;
}

.layout-sticker .qr {
  width: 28mm;
  height: 28mm;
  flex: none;
}

.layout-sticker .caption {
  font-size: 3.4mm;
  word-break: break-all;
}

/* Thermal labels: one 50 × 25 mm label per page. */
.layout-thermal {
  grid-template-columns: 50mm;
  grid-auto-rows: 25mm;
  gap: 2mm;
}

.layout-thermal .label {
  display: flex;
  align-items: center;
  gap: 2mm;
  width: 50mm;
  height: 25mm;
  padding: 1.5mm 2mm;
  border: 0.2mm dotted #c9d1d9;
  break-after: page;
}

.layout-thermal .qr {
  width: 22mm;
  height: 22mm;
  flex: none;
}

.layout-thermal .caption {
  font-size: 2.8mm;
  word-break: break-all;
}

@media print {
  .label {
    border-color: transparent;
  }

  .layout-card .label {
    border-color: #c9d1d9;
  }

  .layout-thermal {
    gap: 0;
  }
}
</style>
