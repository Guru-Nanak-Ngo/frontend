/**
 * Cards chosen for printing, kept in memory so card numbers never sit in long
 * URLs. Cleared after printing or on sign-out (page reload empties it).
 */
import { ref } from 'vue'
import { defineStore } from 'pinia'

export interface PrintableCard {
  id: string
  code: string
  qr_payload: string
}

export const usePrintQueue = defineStore('printQueue', () => {
  const cards = ref<PrintableCard[]>([])

  function set(next: PrintableCard[]): void {
    cards.value = next.map(({ id, code, qr_payload }) => ({ id, code, qr_payload }))
  }

  function clear(): void {
    cards.value = []
  }

  return { cards, set, clear }
})
