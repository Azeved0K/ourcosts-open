// Ditado por voz: aceita só os formatos de áudio do navegador e um tamanho máximo.
import { AppError, invalid } from './errors.js'
import type { Transcriber } from './ports.js'

// o limite de corpo da Vercel é 4,5 MB; o navegador grava em taxa baixa e corta em 2 minutos
export const MAX_AUDIO_BYTES = 4_000_000
const AUDIO_TYPES: Record<string, string> = {
  'audio/webm': 'webm',
  'audio/ogg': 'ogg',
  'audio/mp4': 'mp4',
  'audio/mpeg': 'mp3',
  'audio/wav': 'wav',
}

const tooLong = () => new AppError(413, 'O áudio ficou longo demais. Grave um trecho menor.')

/** Extensão do arquivo a partir do Content-Type (ex.: audio/webm;codecs=opus), ou null se não for um áudio aceito. */
export function audioExtension(contentType: string | null): string | null {
  const mime = (contentType ?? '').split(';')[0].trim().toLowerCase()
  return AUDIO_TYPES[mime] ?? null
}

/** Confere tipo e tamanho declarados antes de ler o corpo. */
export function checkAudioHeaders(contentType: string | null, contentLength: string | null): string {
  const extension = audioExtension(contentType)
  if (!extension) throw new AppError(415, 'Formato de áudio não aceito.')
  if (Number(contentLength ?? 0) > MAX_AUDIO_BYTES) throw tooLong()
  return extension
}

export async function transcribeAudio(
  transcriber: Transcriber,
  audio: ArrayBuffer,
  contentType: string,
  extension: string,
): Promise<string> {
  if (audio.byteLength === 0) throw invalid('Áudio vazio.')
  if (audio.byteLength > MAX_AUDIO_BYTES) throw tooLong()
  return transcriber.transcribe(audio, contentType, extension)
}
