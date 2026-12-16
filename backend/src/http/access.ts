// Quem pode chamar a API: negado por padrão; libera só token válido de quem é do casal, com limite de chamadas.
import { AppError } from '../application/errors.js'
import type { MembershipChecker } from '../application/ports.js'
import { skipAccessCheck } from '../infra/config.js'
import { supabaseMembership } from '../infra/supabase/membership.js'

// por instância da função: freia abuso sem depender de armazenamento externo
const recentCalls = new Map<string, number[]>()

function bearerToken(request: Request): string {
  const header = request.headers.get('authorization') ?? ''
  const [scheme, token] = header.split(' ')
  if (scheme !== 'Bearer' || !token) throw new AppError(401, 'Entre no painel para continuar.')
  return token
}

/** Identifica quem chama pelo `sub` do token (já validado pelo Supabase); sem ele, usa o fim do token. */
export function callerKey(token: string): string {
  try {
    const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString()) as { sub?: unknown }
    if (typeof payload.sub === 'string') return payload.sub
  } catch {
    // token fora do formato JWT
  }
  return token.slice(-16)
}

/** Verdadeiro quando `key` já passou de `limit` pedidos na última janela de `windowMs`. */
export function isOverLimit(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now()
  const recent = (recentCalls.get(key) ?? []).filter((time) => now - time < windowMs)
  if (recent.length >= limit) {
    recentCalls.set(key, recent)
    return true
  }
  recentCalls.set(key, [...recent, now])
  return false
}

export interface RateLimit {
  name: string
  limit: number
  windowMs: number
  message: string
}

function enforceLimit(key: string, rate: RateLimit) {
  if (isOverLimit(`${rate.name}:${key}`, rate.limit, rate.windowMs)) throw new AppError(429, rate.message)
}

/** IP de quem chama; na Vercel o x-real-ip e o x-forwarded-for vêm da própria plataforma, não do cliente. */
function clientIp(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
  return request.headers.get('x-real-ip') ?? (forwarded || 'desconhecido')
}

/** Exige só o token (cadastro do casal); o limite conta por IP porque o `sub` ainda não foi validado. */
export function authenticate(request: Request, rate: RateLimit): string {
  const token = bearerToken(request)
  enforceLimit(`ip:${clientIp(request)}`, rate)
  return token
}

/** Exige token válido de alguém do casal; devolve o token para a infra agir em nome da pessoa. */
export async function authorizeMember(request: Request, rate: RateLimit, members: MembershipChecker = supabaseMembership): Promise<string> {
  const token = bearerToken(request)
  const access = skipAccessCheck() ? 'allowed' : await members.check(token)
  if (access === 'unauthenticated') throw new AppError(401, 'Sua sessão expirou. Entre de novo.')
  if (access === 'forbidden') throw new AppError(403, 'Este e-mail não tem acesso ao painel.')
  if (access === 'unavailable') throw new AppError(503, 'Não foi possível confirmar seu acesso agora.')
  // aqui o token já foi validado pelo banco: o `sub` é confiável
  enforceLimit(callerKey(token), rate)
  return token
}
