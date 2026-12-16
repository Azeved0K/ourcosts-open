// POST /api/transcribe: o navegador manda o áudio gravado e recebe o texto. A chave do Groq fica só no servidor.
import { unavailable } from '../../application/errors.js'
import { checkAudioHeaders, transcribeAudio } from '../../application/transcribe.js'
import { groqConfig } from '../../infra/config.js'
import { groqTranscriber } from '../../infra/groq/client.js'
import { authorizeMember, type RateLimit } from '../access.js'
import { json, route } from '../responses.js'

const RATE: RateLimit = {
  name: 'transcribe',
  limit: 10,
  windowMs: 60_000,
  message: 'Muitos áudios seguidos. Espere um pouco e tente de novo.',
}

export const POST = route(async (request) => {
  const config = groqConfig()
  if (!config) throw unavailable('A transcrição de voz ainda não foi configurada.')
  await authorizeMember(request, RATE)
  const contentType = request.headers.get('content-type') ?? ''
  const extension = checkAudioHeaders(contentType, request.headers.get('content-length'))
  const text = await transcribeAudio(groqTranscriber(config.apiKey, config.model), await request.arrayBuffer(), contentType, extension)
  return json(200, { text })
})
