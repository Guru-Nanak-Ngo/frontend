/** Types for server.mjs (used by its tests). */
import type { Server } from 'node:http'

export function createAppServer(options: { root: string; apiTarget?: string; log?: (line: string) => void }): Server
