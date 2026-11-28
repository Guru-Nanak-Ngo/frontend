/**
 * Pass-card states for display. The backend owns card state; this only maps
 * it. Card values are opaque tokens: never parse, log or put them in URLs.
 *
 * Backend today (tags): available → unassigned, assigned → active,
 * lost/retired → void. `expired` is proposed (team-requests B19) and is
 * handled here so the UI is ready when the backend sends it.
 */
import type { ScanResult, TagStatus } from '@/api/tags'

export type CardState = 'unassigned' | 'active' | 'expired' | 'void'

export function cardStateFromTag(status: TagStatus): CardState {
  switch (status) {
    case 'available':
      return 'unassigned'
    case 'assigned':
      return 'active'
    case 'expired':
      return 'expired'
    default:
      // lost, retired, or anything new: treat as unusable.
      return 'void'
  }
}

/** Terminal states: the card must not be used. */
export function isBlocking(state: CardState): boolean {
  return state === 'expired' || state === 'void'
}

/** A scan may open a record only if the backend says the card is active AND returned a patient. */
export function canOpenRecord(result: ScanResult): boolean {
  return cardStateFromTag(result.tag.status) === 'active' && result.patient !== null
}

/** Plausible scanner/typed input: the backend accepts 4–60 characters. */
export function isPlausibleCardValue(value: string): boolean {
  const trimmed = value.trim()
  return trimmed.length >= 4 && trimmed.length <= 60
}

/** For display where the full value isn't needed: last 4 characters only. Never log the full value. */
export function maskCardValue(value: string): string {
  const trimmed = value.trim()
  return trimmed.length <= 4 ? '••••' : `••••${trimmed.slice(-4)}`
}

/** Audit `purpose` for a scan, from the station the user works at (their active role). */
export function scanPurpose(role: string | null): string {
  switch (role) {
    case 'receptionist':
      return 'front_office'
    case 'nurse':
      return 'triage'
    case 'doctor':
      return 'consultation'
    case 'lab_technician':
      return 'lab_sample'
    case 'pharmacist':
      return 'medication'
    case 'supervisor':
      return 'ward'
    default:
      return 'identification'
  }
}

/** Ignores the same value read again within `windowMs` (scanners often send twice). */
export function createDuplicateFilter(windowMs = 1500, now: () => number = () => Date.now()) {
  let last: { value: string; at: number } | null = null
  return (value: string): boolean => {
    const t = now()
    if (last && last.value === value && t - last.at < windowMs) return false
    last = { value, at: t }
    return true
  }
}
