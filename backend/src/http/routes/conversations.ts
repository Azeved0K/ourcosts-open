// Conversas do assistente: GET lista (ou traz as mensagens com ?id=), PUT grava e DELETE apaga.
import { deleteConversation, listConversations, loadMessages, saveConversation } from '../../application/conversations.js'
import { supabaseConversationStore } from '../../infra/supabase/conversationStore.js'
import { authorizeMember, type RateLimit } from '../access.js'
import { json, noContent, readJson, route } from '../responses.js'

// 200 mensagens de até 8 mil caracteres
const MAX_BODY_CHARS = 2_000_000
const RATE: RateLimit = { name: 'conversations', limit: 60, windowMs: 60_000, message: 'Muitas chamadas seguidas. Espere um pouco.' }

const idParam = (request: Request) => new URL(request.url).searchParams.get('id')

export const GET = route(async (request) => {
  const store = supabaseConversationStore(await authorizeMember(request, RATE))
  const id = idParam(request)
  return json(200, id === null ? await listConversations(store) : await loadMessages(store, id))
})

export const PUT = route(async (request) => {
  const token = await authorizeMember(request, RATE)
  await saveConversation(supabaseConversationStore(token), await readJson(request, MAX_BODY_CHARS))
  return noContent()
})

export const DELETE = route(async (request) => {
  const token = await authorizeMember(request, RATE)
  await deleteConversation(supabaseConversationStore(token), idParam(request))
  return noContent()
})
