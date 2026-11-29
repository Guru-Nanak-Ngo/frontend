/**
 * Public booking session: the booking config, plus the patient's current booking
 * and its manage token. Memory only, never web storage (CLAUDE.md rule 6): a page
 * reload means looking the booking up again with reference + phone.
 */
import { ref } from 'vue'
import { defineStore } from 'pinia'
import {
  getBookingConfig,
  type BookingConfig,
  type BookingSession,
  type PublicAppointment,
} from '@/api/publicBooking'

export const usePublicBookingStore = defineStore('publicBooking', () => {
  const config = ref<BookingConfig | null>(null)
  const configError = ref<unknown>(null)
  let configRequest: Promise<void> | null = null

  const appointment = ref<PublicAppointment | null>(null)
  const manageToken = ref<string | null>(null)
  const tokenExpiresAt = ref<string | null>(null)

  /** Loads the config once; concurrent callers share the same request. */
  function loadConfig(force = false): Promise<void> {
    if (config.value && !force) return Promise.resolve()
    if (configRequest && !force) return configRequest
    configError.value = null
    const current = getBookingConfig()
      .then((value) => {
        config.value = value
      })
      .catch((err: unknown) => {
        configError.value = err
      })
      .finally(() => {
        if (configRequest === current) configRequest = null
      })
    configRequest = current
    return current
  }

  function setSession(session: BookingSession): void {
    appointment.value = session.appointment
    manageToken.value = session.manage_token
    tokenExpiresAt.value = session.manage_token_expires_at
  }

  function updateAppointment(next: PublicAppointment): void {
    appointment.value = next
  }

  function clear(): void {
    appointment.value = null
    manageToken.value = null
    tokenExpiresAt.value = null
  }

  function isTokenValid(now: number = Date.now()): boolean {
    if (!manageToken.value || !tokenExpiresAt.value) return false
    const expires = new Date(tokenExpiresAt.value).getTime()
    return Number.isFinite(expires) && expires > now
  }

  return {
    config,
    configError,
    loadConfig,
    appointment,
    manageToken,
    tokenExpiresAt,
    setSession,
    updateAppointment,
    clear,
    isTokenValid,
  }
})
