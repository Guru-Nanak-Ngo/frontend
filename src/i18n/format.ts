/** Locale-aware formatting. Uses the browser's bundled Intl data (no network). */
import { locale } from './index'

const intlLocale = { en: 'en-KE', sw: 'sw-KE' } as const

export function formatDateTime(iso: string | null | undefined): string | null {
  if (!iso) return null
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return null
  return new Intl.DateTimeFormat(intlLocale[locale.value], { dateStyle: 'medium', timeStyle: 'short' }).format(date)
}

/**
 * A calendar date ("1990-04-12") in the user's language. Parsed as a local
 * date, not UTC, so a date of birth never shifts by a day.
 */
export function formatDate(isoDate: string | null | undefined): string | null {
  if (!isoDate) return null
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate)
  if (!match) return null
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
  if (Number.isNaN(date.getTime())) return null
  return new Intl.DateTimeFormat(intlLocale[locale.value], { dateStyle: 'medium' }).format(date)
}

/** The hospital's time zone. Clinic times are always shown in Nairobi time. */
export const HOSPITAL_TIME_ZONE = 'Africa/Nairobi'

/** "09:30" in Nairobi time, whatever the PC's own time zone. */
export function formatTime(iso: string | null | undefined): string | null {
  if (!iso) return null
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return null
  return new Intl.DateTimeFormat(intlLocale[locale.value], {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: HOSPITAL_TIME_ZONE,
  }).format(date)
}

/** Today's date in Nairobi as YYYY-MM-DD. */
export function hospitalToday(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: HOSPITAL_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now)
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? ''
  return `${get('year')}-${get('month')}-${get('day')}`
}

/** "KES 1,500" in the user's language. Falls back to "KES 1500" if Intl lacks the currency. */
export function formatMoney(amount: number, currency: string): string {
  try {
    return new Intl.NumberFormat(intlLocale[locale.value], { style: 'currency', currency, maximumFractionDigits: 2 }).format(amount)
  } catch {
    return `${currency} ${amount}`
  }
}
