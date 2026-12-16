// O MCP fala com o backend (/api) como o painel: lê com GET /api/data e grava com POST /api/data, usando a sessão de login.
import { apiUrl } from './client.mjs'

const TIMEOUT_MS = 20_000

async function token(supabase) {
  const { data } = await supabase.auth.getSession()
  const session = data.session
  if (!session) throw new Error('O MCP ainda não está logado. No terminal, dentro da pasta backend do projeto, rode: npm run mcp:login')
  return session
}

async function call(supabase, method, body) {
  const session = await token(supabase)
  let response
  try {
    response = await fetch(`${apiUrl()}/api/data`, {
      method,
      headers: { Authorization: `Bearer ${session.access_token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
  } catch {
    throw new Error(`Não consegui falar com o OurCosts em ${apiUrl()}.`)
  }
  if (!response.ok) {
    const payload = await response.json().catch(() => null)
    throw new Error(payload?.error?.message ?? `O OurCosts respondeu ${response.status}.`)
  }
  return { session, response }
}

/** Tudo o que o painel mostra e o e-mail de quem está logado. */
export async function loadData(supabase) {
  const { session, response } = await call(supabase, 'GET')
  return { email: session.user.email, data: await response.json() }
}

/** Aplica as mudanças no mesmo formato que o painel usa. */
export async function applyOps(supabase, ops) {
  await call(supabase, 'POST', { ops })
}
