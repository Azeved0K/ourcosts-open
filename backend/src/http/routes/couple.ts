// GET /api/couple diz se o casal já foi cadastrado; POST /api/couple faz o primeiro cadastro.
import { isCoupleReady, setupCouple } from '../../application/couple.js'
import { supabaseCoupleStore } from '../../infra/supabase/coupleStore.js'
import { authenticate, type RateLimit } from '../access.js'
import { json, noContent, readJson, route } from '../responses.js'

const MAX_BODY_CHARS = 2_000
const RATE: RateLimit = { name: 'couple', limit: 20, windowMs: 60_000, message: 'Muitas tentativas seguidas. Espere um pouco.' }

export const GET = route(async (request) => {
  const token = authenticate(request, RATE)
  return json(200, { ready: await isCoupleReady(supabaseCoupleStore(token)) })
})

export const POST = route(async (request) => {
  const token = authenticate(request, RATE)
  await setupCouple(supabaseCoupleStore(token), await readJson(request, MAX_BODY_CHARS))
  return noContent()
})
