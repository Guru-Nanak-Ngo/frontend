import { afterEach, describe, expect, it } from 'vitest'
import { setLocale } from '../index'
import { formatDate } from '../format'

describe('formatDate', () => {
  afterEach(() => setLocale('en'))

  it('formats a calendar date without shifting the day', () => {
    expect(formatDate('1990-04-12')).toContain('12')
    expect(formatDate('1990-04-12')).toContain('1990')
  })

  it('returns null for empty or invalid input', () => {
    expect(formatDate(null)).toBeNull()
    expect(formatDate('')).toBeNull()
    expect(formatDate('not a date')).toBeNull()
  })
})
