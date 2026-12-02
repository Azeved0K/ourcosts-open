// Proxy da transcrição de voz (Whisper no Groq): o navegador manda o áudio gravado e recebe o texto; a chave fica só aqui.
import { authorizeMember, callerKey, isOverLimit, json } from './_access.js'

const GROQ_URL = 'https://api.groq.com/openai/v1/audio/transcriptions'
const DEFAULT_MODEL = 'whisper-large-v3-turbo'

// o limite de corpo da Vercel é 4,5 MB; o navegador grava em taxa baixa e corta em 2 minutos
const MAX_AUDIO_BYTES = 4_000_000
const AUDIO_TYPES: Record<string, string> = {
  'audio/webm': 'webm',
  'audio/ogg': 'ogg',
  'audio/mp4': 'mp4',
  'audio/mpeg': 'mp3',
  'audio/wav': 'wav',
}
const UPSTREAM_TIMEOUT_MS = 25_000
const RATE_LIMIT = 10
const RATE_WINDOW_MS = 60_000

/** Extensão do arquivo a partir do Content-Type (ex.: audio/webm;codecs=opus), ou null se não for um áudio aceito. */
function audioExtension(contentType: string | null): string | null {
  const mime = (contentType ?? '').split(';')[0].trim().toLowerCase()
  return AUDIO_TYPES[mime] ?? null
}

export async function POST(request: Request): Promise<Response> {
  if (!process.env.GROQ_API_KEY) return json(503, 'A transcrição de voz ainda não foi configurada.')
  const auth = await authorizeMember(request)
  if (auth instanceof Response) return auth
  if (isOverLimit(`transcribe:${callerKey(auth.token)}`, RATE_LIMIT, RATE_WINDOW_MS))
    return json(429, 'Muitos áudios seguidos. Espere um pouco e tente de novo.')

  const extension = audioExtension(request.headers.get('content-type'))
  if (!extension) return json(415, 'Formato de áudio não aceito.')

  const audio = await request.arrayBuffer()
  if (audio.byteLength === 0) return json(400, 'Áudio vazio.')
  if (audio.byteLength > MAX_AUDIO_BYTES) return json(413, 'O áudio ficou longo demais. Grave um trecho menor.')

  const form = new FormData()
  form.append('file', new Blob([audio], { type: request.headers.get('content-type') ?? '' }), `ditado.${extension}`)
  form.append('model', process.env.GROQ_TRANSCRIPTION_MODEL || DEFAULT_MODEL)
  form.append('language', 'pt')
  form.append('response_format', 'json')

  let upstream: Response
  try {
    upstream = await fetch(GROQ_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.GROQ_API_KEY}` },
      body: form,
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    })
  } catch {
    return json(504, 'A transcrição demorou demais. Tente de novo.')
  }

  if (!upstream.ok) {
    console.error(`Groq respondeu ${upstream.status}`)
    if (upstream.status === 429) return json(429, 'Muitos áudios seguidos. Espere um pouco e tente de novo.')
    return json(502, 'Não foi possível transcrever o áudio. Tente de novo.')
  }

  const body = (await upstream.json()) as { text?: unknown }
  const text = typeof body.text === 'string' ? body.text.trim() : ''
  return Response.json({ text }, { headers: { 'Cache-Control': 'no-store' } })
}
