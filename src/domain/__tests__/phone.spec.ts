import { describe, expect, it } from 'vitest'
import { formatKenyanPhone, isKenyanPhone, normalizeKenyanPhone } from '../phone'

describe('Kenyan phone numbers (mirrors backend PhoneNumber)', () => {
  it('normalises the common formats to 2547XXXXXXXX', () => {
    for (const input of ['0712 345 678', '+254712345678', '254712345678', '712345678', '0712-345-678', '(0712) 345678']) {
      expect(normalizeKenyanPhone(input)).toBe('254712345678')
    }
    expect(normalizeKenyanPhone('0110 123 456')).toBe('254110123456')
  })

  it('rejects non-mobile or foreign numbers', () => {
    for (const input of ['020 123 4567', '+919800000003', '12345', '', null, undefined]) {
      expect(isKenyanPhone(input)).toBe(false)
    }
  })

  it('formats stored numbers for display', () => {
    expect(formatKenyanPhone('254712345678')).toBe('0712 345 678')
    expect(formatKenyanPhone('not a phone')).toBe('not a phone')
    expect(formatKenyanPhone(null)).toBeNull()
  })
})
