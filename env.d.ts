/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Base URL of our backend API (same-origin path or closed-network host). */
  readonly VITE_API_BASE_URL?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
