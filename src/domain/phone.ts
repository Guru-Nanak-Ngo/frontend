/**
 * Kenyan mobile numbers, mirroring the backend's App\Support\PhoneNumber:
 * accepts "0712 345 678", "+254712345678", "254712345678", "712345678"
 * (07xx and 01xx mobiles) and normalises to "2547XXXXXXXX".
 */
const PATTERN = /^(?:\+?254|0)?([17]\d{8})$/

export function normalizeKenyanPhone(value: string | null | undefined): string | null {
  if (!value) return null
  const digits = value.replace(/[\s\-().]/g, '')
  const match = PATTERN.exec(digits)
  return match ? `254${match[1]}` : null
}

export function isKenyanPhone(value: string | null | undefined): boolean {
  return normalizeKenyanPhone(value) !== null
}

/** "254712345678" → "0712 345 678" for display. Anything else is returned unchanged. */
export function formatKenyanPhone(value: string | null | undefined): string | null {
  if (!value) return null
  const normalized = normalizeKenyanPhone(value)
  if (!normalized) return value
  const local = `0${normalized.slice(3)}`
  return `${local.slice(0, 4)} ${local.slice(4, 7)} ${local.slice(7)}`
}
