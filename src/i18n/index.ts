/**
 * Minimal i18n: all UI text comes from en.json / sw.json.
 * Intentionally dependency-free for now; can be swapped for vue-i18n
 * later if the team approves that dependency. Keep the `t(key)` API.
 */
import { ref } from 'vue'
import en from './en.json'
import sw from './sw.json'

export const messages = { en, sw } as const
export type Locale = keyof typeof messages
export const locales = Object.keys(messages) as Locale[]

export const locale = ref<Locale>('en')

type Tree = { readonly [key: string]: string | Tree }

function lookup(tree: Tree, key: string): string | undefined {
  let node: string | Tree | undefined = tree
  for (const part of key.split('.')) {
    if (typeof node !== 'object' || node === null) return undefined
    node = node[part]
  }
  return typeof node === 'string' ? node : undefined
}

/**
 * Translate a dotted key. Falls back to English, then to the key itself.
 * `{name}` placeholders are replaced from `params`.
 */
export function t(key: string, params: Record<string, string | number> = {}): string {
  const text = lookup(messages[locale.value], key) ?? lookup(messages.en, key) ?? key
  return text.replace(/\{(\w+)\}/g, (match, name: string) =>
    name in params ? String(params[name]) : match,
  )
}

export function setLocale(next: Locale): void {
  locale.value = next
  document.documentElement.lang = next
}
