/**
 * Typed route meta. Imported by router/index.ts and router/guard.ts so every
 * TS project (app and tests) sees the augmentation.
 */
import 'vue-router'

declare module 'vue-router' {
  interface RouteMeta {
    /** Reachable without signing in. */
    public?: boolean
    /** Backend permission needed to open the screen (docs/roles.md). */
    permission?: string
    /** 'patient' renders the public patient site shell instead of the staff header. */
    layout?: 'staff' | 'patient'
  }
}


