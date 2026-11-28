/**
 * Warns before leaving a form with unsaved changes: on in-app navigation
 * (router) and on tab close or reload (beforeunload).
 */
import { onBeforeUnmount, onMounted } from 'vue'
import { onBeforeRouteLeave } from 'vue-router'
import { t } from '@/i18n'

export function useUnsavedChangesGuard(isDirty: () => boolean): void {
  onBeforeRouteLeave(() => !isDirty() || window.confirm(t('common.unsavedChanges')))

  function onBeforeUnload(event: BeforeUnloadEvent) {
    if (!isDirty()) return
    event.preventDefault()
    event.returnValue = ''
  }

  onMounted(() => window.addEventListener('beforeunload', onBeforeUnload))
  onBeforeUnmount(() => window.removeEventListener('beforeunload', onBeforeUnload))
}
