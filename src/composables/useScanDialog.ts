/**
 * The one card-scan dialog (mounted in App.vue). Pages open it from here so
 * every station uses the same scanner and the same rules.
 */
import { ref } from 'vue'

const open = ref(false)

export function useScanDialog() {
  return {
    open,
    openScanDialog: () => {
      open.value = true
    },
    closeScanDialog: () => {
      open.value = false
    },
  }
}
