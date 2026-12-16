// Transcrição de voz pelo Whisper no Groq.
import { AppError } from '../../application/errors.js'
import type { Transcriber } from '../../application/ports.js'

const GROQ_URL = 'https://api.groq.com/openai/v1/audio/transcriptions'
const UPSTREAM_TIMEOUT_MS = 25_000

export function groqTranscriber(apiKey: string, model: string): Transcriber {
  return {
    async transcribe(audio, mimeType, extension) {
      const form = new FormData()
      // o nome do arquivo é gerado aqui; nada do cliente entra nele
      form.append('file', new Blob([audio], { type: mimeType }), `ditado.${extension}`)
      form.append('model', model)
      form.append('language', 'pt')
      form.append('response_format', 'json')

      let upstream: Response
      try {
        upstream = await fetch(GROQ_URL, {
          method: 'POST',
          headers: { Authorization: `Bearer ${apiKey}` },
          body: form,
          signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
        })
      } catch {
        throw new AppError(504, 'A transcrição demorou demais. Tente de novo.')
      }
      if (!upstream.ok) {
        console.error(`Groq respondeu ${upstream.status}`)
        if (upstream.status === 429) throw new AppError(429, 'Muitos áudios seguidos. Espere um pouco e tente de novo.')
        throw new AppError(502, 'Não foi possível transcrever o áudio. Tente de novo.')
      }
      const body = (await upstream.json()) as { text?: unknown }
      return typeof body.text === 'string' ? body.text.trim() : ''
    },
  }
}
