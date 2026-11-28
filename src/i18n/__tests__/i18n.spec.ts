import { afterEach, describe, expect, it } from 'vitest'
import { ROLE_KEYS } from '@/api/auth'
import { locale, messages, setLocale, t } from '../index'

type Tree = { readonly [key: string]: string | Tree }

function keys(tree: Tree, prefix = ''): string[] {
  return Object.entries(tree).flatMap(([k, v]) =>
    typeof v === 'string' ? [prefix + k] : keys(v, `${prefix}${k}.`),
  )
}

describe('i18n', () => {
  afterEach(() => setLocale('en'))

  it('has the same keys in English and Kiswahili', () => {
    expect(keys(messages.sw).sort()).toEqual(keys(messages.en).sort())
  })

  it('has no empty strings', () => {
    for (const lang of Object.values(messages)) {
      for (const key of keys(lang)) expect(t(key)).not.toBe('')
    }
  })

  it('translates for the current locale', () => {
    expect(t('app.language')).toBe('Language')
    setLocale('sw')
    expect(locale.value).toBe('sw')
    expect(t('app.language')).toBe('Lugha')
    expect(document.documentElement.lang).toBe('sw')
  })

  it('returns the key when it is missing', () => {
    expect(t('does.not.exist')).toBe('does.not.exist')
  })
  it('fills in {placeholders}', () => {
    expect(t('auth.signedInAs', { name: 'Demo Nurse' })).toBe('Signed in as Demo Nurse')
    expect(t('auth.signedInAs')).toBe('Signed in as {name}')
  })

  it('has a label for every agreed role', () => {
    for (const lang of Object.values(messages)) {
      for (const role of ROLE_KEYS) expect(lang.roles[role]).toBeTruthy()
    }
  })
})
