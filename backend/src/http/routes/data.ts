// GET /api/data lê tudo o que o painel mostra; POST /api/data aplica as mudanças pedidas.
import { applyChanges, loadData } from '../../application/data.js'
import { supabaseDataStore } from '../../infra/supabase/dataStore.js'
import { authorizeMember, type RateLimit } from '../access.js'
import { json, noContent, readJson, route } from '../responses.js'

// a primeira sincronização do banco manda centenas de linhas; a Vercel aceita até 4,5 MB
const MAX_BODY_CHARS = 4_000_000
const RATE: RateLimit = { name: 'data', limit: 120, windowMs: 60_000, message: 'Muitas alterações seguidas. Espere um pouco.' }

export const GET = route(async (request) => {
  const token = await authorizeMember(request, RATE)
  return json(200, await loadData(supabaseDataStore(token)))
})

export const POST = route(async (request) => {
  const token = await authorizeMember(request, RATE)
  const body = await readJson(request, MAX_BODY_CHARS)
  await applyChanges(supabaseDataStore(token), body)
  return noContent()
})
