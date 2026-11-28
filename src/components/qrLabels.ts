/** Types for QrLabelSheet (kept out of the SFC so they can be imported). */
export interface QrLabelItem {
  key: string
  /** Exactly what the QR encodes (an opaque token). */
  value: string
  /** Printed with the QR in large type (e.g. the card number). */
  caption: string
}

export type LabelLayout = 'card' | 'sticker' | 'thermal'

/** Labels per printed page, per layout. */
export const LABELS_PER_PAGE: Record<LabelLayout, number> = { card: 10, sticker: 24, thermal: 1 }
