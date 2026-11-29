/**
 * Typed API client: the only place the front end talks to the backend.
 * Endpoints and payload shapes must come from docs/api-contract.md.
 *
 * The backend wraps every response in an envelope:
 *   { success, message, data, meta, errors }
 * This client unwraps it and returns `data` (and `meta` where needed).
 *
 * Privacy: errors carry only an HTTP status, a category, the request ID and
 * (on 422) field names with server messages. Response bodies, URLs and request
 * data are never put into error messages or logged.
 */

export type ApiErrorKind =
  | 'network'
  | 'unauthorized'
  | 'forbidden'
  | 'not_found'
  | 'validation'
  | 'conflict'
  | 'rate_limited'
  | 'client'
  | 'server'
  | 'not_api'

/** i18n key for each error kind, so screens can show a translated message. */
export const apiErrorMessageKey: Record<ApiErrorKind, string> = {
  network: 'errors.network',
  unauthorized: 'errors.unauthorized',
  forbidden: 'errors.forbidden',
  not_found: 'errors.notFound',
  validation: 'errors.validation',
  conflict: 'errors.conflict',
  rate_limited: 'errors.rateLimited',
  client: 'errors.server',
  server: 'errors.server',
  not_api: 'errors.notApi',
}

export type FieldErrors = Record<string, string[]>

export class ApiError extends Error {
  readonly kind: ApiErrorKind
  readonly status: number | null
  /** Correlation ID from the `X-Request-Id` header. Safe to show to staff. */
  readonly requestId: string | null
  /**
   * Details from a 422 (field errors) or 409 response. A 409 uses the same
   * shape for pointers such as `existing_patient_id`.
   */
  readonly fieldErrors: FieldErrors
  /**
   * The server's `message`, kept only for `anonymous` (public booking) calls,
   * where it is patient-facing text such as "This time slot is no longer
   * available". Never filled for staff calls.
   */
  readonly serverMessage: string | null

  constructor(
    kind: ApiErrorKind,
    status: number | null,
    requestId: string | null = null,
    fieldErrors: FieldErrors = {},
    serverMessage: string | null = null,
  ) {
    super(`API error: ${kind}${status === null ? '' : ` (${status})`}`)
    this.name = 'ApiError'
    this.kind = kind
    this.status = status
    this.requestId = requestId
    this.fieldErrors = fieldErrors
    this.serverMessage = serverMessage
  }
}

export function kindForStatus(status: number): ApiErrorKind {
  if (status === 401) return 'unauthorized'
  if (status === 403) return 'forbidden'
  if (status === 404) return 'not_found'
  if (status === 409) return 'conflict'
  if (status === 422) return 'validation'
  if (status === 429) return 'rate_limited'
  if (status >= 500) return 'server'
  return 'client'
}

export interface Pagination {
  current_page: number
  per_page: number
  total: number | null
  last_page: number | null
}

export interface ApiMeta {
  pagination?: Pagination
}

export interface ApiEnvelope<T> {
  success: boolean
  message: string
  data: T
  meta: ApiMeta
  errors: FieldErrors | null
}

export interface ApiResult<T> {
  data: T
  meta: ApiMeta
}

const baseUrl = (import.meta.env.VITE_API_BASE_URL ?? '/api/v1').replace(/\/+$/, '')

let tokenProvider: () => string | null = () => null
let unauthorizedHandler: (() => void) | null = null

/** The auth store registers where the Bearer token comes from. */
export function setTokenProvider(provider: () => string | null): void {
  tokenProvider = provider
}

/** Called on every 401, so the session can be cleared and the user sent to login. */
export function setUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  /** JSON body. Send patient data here, never in the path or query string. */
  body?: unknown
  signal?: AbortSignal
  /** Extra headers, e.g. `X-Booking-Token` for public booking. */
  headers?: Record<string, string>
  /**
   * Public (no sign-in) call: never send the staff Bearer token and never run
   * the unauthorized handler, so a public 401 cannot sign out staff using the
   * same browser. Errors keep the server's patient-facing `message`.
   */
  anonymous?: boolean
}

function isEnvelope(value: unknown): value is ApiEnvelope<unknown> {
  return typeof value === 'object' && value !== null && 'success' in value && 'data' in value
}

async function readEnvelope(response: Response): Promise<ApiEnvelope<unknown> | null> {
  try {
    const body: unknown = await response.json()
    return isEnvelope(body) ? body : null
  } catch {
    return null
  }
}

/** Sends a request and returns the unwrapped `data` and `meta`. */
export async function request<T>(path: string, options: RequestOptions = {}): Promise<ApiResult<T>> {
  const { method = 'GET', body, signal, headers = {}, anonymous = false } = options
  const token = anonymous ? null : tokenProvider()
  let response: Response
  try {
    response = await fetch(`${baseUrl}${path}`, {
      method,
      signal,
      headers: {
        Accept: 'application/json',
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err
    throw new ApiError('network', null)
  }

  const requestId = response.headers.get('X-Request-Id')

  // An HTML page instead of JSON means the request reached the web server
  // that hosts this app, not the API: VITE_API_BASE_URL is wrong or unset
  // (docs/deployment.md). The API always answers JSON.
  if ((response.headers.get('Content-Type') ?? '').includes('text/html')) {
    throw new ApiError('not_api', response.status, requestId)
  }

  if (!response.ok) {
    const kind = kindForStatus(response.status)
    if (kind === 'unauthorized' && !anonymous) unauthorizedHandler?.()
    const withDetails = kind === 'validation' || kind === 'conflict'
    const errorEnvelope = withDetails || anonymous ? await readEnvelope(response) : null
    const fieldErrors = withDetails ? (errorEnvelope?.errors ?? {}) : {}
    const serverMessage = anonymous && typeof errorEnvelope?.message === 'string' ? errorEnvelope.message : null
    throw new ApiError(kind, response.status, requestId, fieldErrors, serverMessage)
  }

  if (response.status === 204) return { data: undefined as T, meta: {} }

  const envelope = await readEnvelope(response)
  // A non-JSON or non-envelope body (e.g. an HTML page from a proxy) is a server problem.
  if (!envelope) throw new ApiError('server', response.status, requestId)
  return { data: envelope.data as T, meta: envelope.meta ?? {} }
}

/** Shorthand when only `data` is needed. */
export async function requestData<T>(path: string, options: RequestOptions = {}): Promise<T> {
  return (await request<T>(path, options)).data
}
