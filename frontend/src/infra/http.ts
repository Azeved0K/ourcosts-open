// Cliente HTTP do backend: põe o token da sessão e transforma resposta de erro em exceção com a mensagem do servidor.
import { apiToken } from './auth'

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

type Method = 'GET' | 'POST' | 'PUT' | 'DELETE'

async function send(path: string, method: Method, body?: unknown): Promise<Response> {
  const token = await apiToken()
  if (!token) throw new ApiError(401, 'Entre no painel para continuar.')
  const response = await fetch(path, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as { error?: { message?: string } } | null
    throw new ApiError(response.status, payload?.error?.message ?? 'Não foi possível falar com o servidor.')
  }
  return response
}

export async function apiGet<T>(path: string): Promise<T> {
  return (await (await send(path, 'GET')).json()) as T
}

export async function apiSend(path: string, method: Exclude<Method, 'GET'>, body?: unknown): Promise<void> {
  await send(path, method, body)
}
