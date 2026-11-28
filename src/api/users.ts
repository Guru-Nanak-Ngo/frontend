/**
 * Staff and patient accounts (docs/api-contract.md → Users).
 * Addressed by ULID only. Only documented fields are typed.
 */
import { request, requestData, type ApiResult } from './client'
import type { User, UserStatus } from './auth'

export type { User, UserStatus }

export const USER_SORTS = ['created_at', 'name', 'email', 'last_login_at'] as const
export type UserSort = (typeof USER_SORTS)[number]

export interface UserListParams {
  search?: string
  role?: string
  status?: UserStatus | ''
  sort?: UserSort
  direction?: 'asc' | 'desc'
  page?: number
  per_page?: number
}

export interface CreateUserBody {
  name: string
  email: string
  phone?: string | null
  employee_no?: string | null
  password: string
  password_confirmation: string
  status?: UserStatus
  roles: string[]
}

/** Partial update: send only changed fields. `status` and `roles` have their own endpoints. */
export type UpdateUserBody = Partial<
  Pick<CreateUserBody, 'name' | 'email' | 'phone' | 'employee_no' | 'password' | 'password_confirmation'>
>

/** Builds the query string, leaving out empty values. */
export function userListQuery(params: UserListParams): string {
  const query = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue
    query.set(key, String(value))
  }
  const text = query.toString()
  return text ? `?${text}` : ''
}

const userPath = (id: string) => `/users/${encodeURIComponent(id)}`

export function listUsers(params: UserListParams = {}, signal?: AbortSignal): Promise<ApiResult<User[]>> {
  return request<User[]>(`/users${userListQuery(params)}`, { signal })
}

export function getUser(id: string): Promise<User> {
  return requestData<User>(userPath(id))
}

export function createUser(body: CreateUserBody): Promise<User> {
  return requestData<User>('/users', { method: 'POST', body })
}

export function updateUser(id: string, body: UpdateUserBody): Promise<User> {
  return requestData<User>(userPath(id), { method: 'PATCH', body })
}

export async function deleteUser(id: string): Promise<void> {
  await request<null>(userPath(id), { method: 'DELETE' })
}

export function setUserStatus(id: string, status: UserStatus, reason?: string): Promise<User> {
  return requestData<User>(`${userPath(id)}/status`, {
    method: 'PATCH',
    body: reason ? { status, reason } : { status },
  })
}

export function setUserRoles(id: string, roles: string[]): Promise<User> {
  return requestData<User>(`${userPath(id)}/roles`, { method: 'PUT', body: { roles } })
}
