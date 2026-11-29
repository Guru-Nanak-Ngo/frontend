/**
 * Lab display and form helpers. Flags and critical values always come from
 * the backend (it checks against reference ranges); these only decide
 * colours and catch empty or non-numeric input before sending.
 */
import type { LabParameter, LabPriority, ResultFlag } from '@/api/lab'
import type { StatusTone } from '@/domain/workflows'
import { t } from '@/i18n'

export function isCriticalFlag(flag: ResultFlag): boolean {
  return flag === 'critical_low' || flag === 'critical_high'
}

export function flagTone(flag: ResultFlag): StatusTone {
  if (isCriticalFlag(flag)) return 'alert'
  if (flag === 'low' || flag === 'high' || flag === 'abnormal') return 'warning'
  if (flag === 'normal') return 'success'
  return 'warning'
}

export function priorityTone(priority: LabPriority | string): StatusTone {
  if (priority === 'stat') return 'alert'
  if (priority === 'urgent') return 'warning'
  return 'neutral'
}

export type ResultProblem = 'required' | 'number' | 'choice'

/**
 * Builds the `results` body for one test. Every parameter needs a value
 * (the backend asks for all of them). Numbers accept a comma as the decimal
 * separator and are sent with a dot.
 */
export function buildResults(
  parameters: LabParameter[],
  form: Record<string, string>,
): { results: Record<string, string>; problems: Record<string, ResultProblem> } {
  const results: Record<string, string> = {}
  const problems: Record<string, ResultProblem> = {}
  for (const p of parameters) {
    const raw = String(form[p.code] ?? '').trim()
    if (!raw) {
      problems[p.code] = 'required'
      continue
    }
    if (p.value_type === 'numeric') {
      const value = raw.replace(',', '.')
      if (!/^[-+]?\d*\.?\d+$/.test(value)) problems[p.code] = 'number'
      else results[p.code] = value
    } else if (p.value_type === 'choice' && p.choices && !p.choices.includes(raw)) {
      problems[p.code] = 'choice'
    } else {
      results[p.code] = raw
    }
  }
  return { results, problems }
}

/** Translated label for a backend value (flag, item status, specimen); unknown values show as sent. */
export function labLabel(group: 'flag' | 'itemStatus' | 'specimen' | 'priority', value: string): string {
  const key = `lab.${group}.${value}`
  const text = t(key)
  return text === key ? value : text
}
