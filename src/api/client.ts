/**
 * Typed API client: the only place the front end talks to the backend.
 * Endpoints and payload shapes must come from docs/api-contract.md.
 *
 * Privacy: errors carry only an HTTP status and a category. Response bodies,
 * URLs and request data are never put into error messages or logged.
 */

export type ApiErrorKind =
  | 'network'
  | 'unauthorized'
  | 'forbidden'
  | 'not_found'
  | 'client'
  | 'server'

/** i18n key for each error kind, so screens can show a translated message. */
export const apiErrorMessageKey: Record<ApiErrorKind, string> = {
  network: 'errors.network',
  unauthorized: 'errors.unauthorized',
  forbidden: 'errors.forbidden',
  not_found: 'errors.notFound',
  client: 'errors.server',
  server: 'errors.server',
}

export class ApiError extends Error {
  readonly kind: ApiErrorKind
  readonly status: number | null

  constructor(kind: ApiErrorKind, status: number | null) {
    super(`API error: ${kind}${status === null ? '' : ` (${status})`}`)
    this.name = 'ApiError'
    this.kind = kind
    this.status = status
  }
}

export function kindForStatus(status: number): ApiErrorKind {
  if (status === 401) return 'unauthorized'
  if (status === 403) return 'forbidden'
  if (status === 404) return 'not_found'
  if (status >= 500) return 'server'
  return 'client'
}

const baseUrl = (import.meta.env.VITE_API_BASE_URL ?? '/api').replace(/\/+$/, '')

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  /** JSON body. Send patient data here, never in the path or query string. */
  body?: unknown
  signal?: AbortSignal
}

export async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = 'GET', body, signal } = options
  let response: Response
  try {
    response = await fetch(`${baseUrl}${path}`, {
      method,
      signal,
      credentials: 'include',
      headers: {
        Accept: 'application/json',
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err
    throw new ApiError('network', null)
  }

  if (!response.ok) throw new ApiError(kindForStatus(response.status), response.status)
  if (response.status === 204) return undefined as T
  return (await response.json()) as T
}
