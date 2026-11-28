/** Locale-aware formatting. Uses the browser's bundled Intl data (no network). */
import { locale } from './index'

const intlLocale = { en: 'en-KE', sw: 'sw-KE' } as const

export function formatDateTime(iso: string | null | undefined): string | null {
  if (!iso) return null
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return null
  return new Intl.DateTimeFormat(intlLocale[locale.value], { dateStyle: 'medium', timeStyle: 'short' }).format(date)
}
