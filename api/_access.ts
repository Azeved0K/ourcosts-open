// Checagens comuns às funções da pasta api (o prefixo _ impede a Vercel de publicar este arquivo como rota).

type Access = 'allowed' | 'unauthenticated' | 'forbidden' | 'unavailable'

// por instância da função: freia abuso sem depender de armazenamento externo
const recentCalls = new Map<string, number[]>()

export function json(status: number, message: string): Response {
  return Response.json({ error: { message } }, { status, headers: { 'Cache-Control': 'no-store' } })
}

/** O token precisa ser válido e de quem está na tabela people (a política de acesso do banco só devolve linhas a membros). */
async function checkAccess(token: string): Promise<Access> {
  const url = process.env.VITE_SUPABASE_URL
  const anonKey = process.env.VITE_SUPABASE_ANON_KEY
  if (!url || !anonKey) return 'unavailable'

  try {
    const response = await fetch(`${url}/rest/v1/people?select=id&limit=1`, {
      headers: { apikey: anonKey, Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(8_000),
    })
    if (response.status === 401) return 'unauthenticated'
    if (!response.ok) return 'unavailable'
    const rows: unknown = await response.json()
    return Array.isArray(rows) && rows.length > 0 ? 'allowed' : 'forbidden'
  } catch {
    return 'unavailable'
  }
}

function bearerToken(request: Request): string | null {
  const header = request.headers.get('authorization') ?? ''
  const [scheme, token] = header.split(' ')
  return scheme === 'Bearer' && token ? token : null
}

/** Devolve a resposta de erro quando quem chama não é do casal, ou o token de quem está liberado. */
export async function authorizeMember(request: Request): Promise<Response | { token: string }> {
  const token = bearerToken(request)
  if (!token) return json(401, 'Entre no painel para continuar.')

  // só o servidor de desenvolvimento (vite.config.ts) define esta variável
  const access = process.env.API_SKIP_ACCESS_CHECK === '1' ? 'allowed' : await checkAccess(token)
  if (access === 'unauthenticated') return json(401, 'Sua sessão expirou. Entre de novo.')
  if (access === 'forbidden') return json(403, 'Este e-mail não tem acesso ao painel.')
  if (access === 'unavailable') return json(503, 'Não foi possível confirmar seu acesso agora.')
  return { token }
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
