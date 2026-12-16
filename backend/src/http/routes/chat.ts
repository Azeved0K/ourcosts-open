// GET /api/chat lista os modelos do seletor; POST /api/chat responde em stream. A chave da NVIDIA fica só no servidor.
import { askAssistant } from '../../application/chat.js'
import { unavailable } from '../../application/errors.js'
import { nvidiaConfig } from '../../infra/config.js'
import { nvidiaChatModel } from '../../infra/nvidia/client.js'
import { authorizeMember, type RateLimit } from '../access.js'
import { eventStream, json, route } from '../responses.js'

const LIST_RATE: RateLimit = { name: 'chat-models', limit: 60, windowMs: 60_000, message: 'Muitas chamadas seguidas. Espere um pouco.' }
const ASK_RATE: RateLimit = {
  name: 'chat',
  limit: 20,
  windowMs: 60_000,
  message: 'Muitas perguntas seguidas. Espere um pouco e tente de novo.',
}

function requireConfig() {
  const config = nvidiaConfig()
  if (!config) throw unavailable('O assistente ainda não foi configurado.')
  return config
}

export const GET = route(async (request) => {
  const config = requireConfig()
  await authorizeMember(request, LIST_RATE)
  return json(200, { models: config.models })
})

export const POST = route(async (request) => {
  const config = requireConfig()
  await authorizeMember(request, ASK_RATE)
  const stream = await askAssistant(nvidiaChatModel(config.apiKey), await request.text(), config)
  return eventStream(stream)
})
