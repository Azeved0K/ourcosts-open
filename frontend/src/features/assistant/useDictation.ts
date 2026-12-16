import { useCallback, useEffect, useRef, useState } from 'react'
import { apiToken } from '../../infra/auth'

interface RecognitionAlternative {
  transcript: string
}

interface RecognitionResult {
  isFinal: boolean
  [index: number]: RecognitionAlternative
}

interface RecognitionEvent {
  resultIndex: number
  results: ArrayLike<RecognitionResult>
}

interface Recognition {
  lang: string
  continuous: boolean
  interimResults: boolean
  onresult: ((event: RecognitionEvent) => void) | null
  onerror: ((event: { error: string }) => void) | null
  onend: (() => void) | null
  start: () => void
  stop: () => void
  abort: () => void
}

type RecognitionConstructor = new () => Recognition

const ERRORS: Record<string, string> = {
  'not-allowed': 'O navegador bloqueou o microfone. Libere o acesso nas permissões do site.',
  'service-not-allowed': 'O navegador bloqueou o ditado por voz.',
  'no-speech': 'Não ouvi nada. Tente de novo.',
  'audio-capture': 'Não encontrei um microfone.',
  network: 'O serviço de voz do navegador está sem conexão.',
}
const SWITCHED_TO_RECORDING =
  'O reconhecimento de voz do navegador falhou. Toque no microfone de novo: vou gravar e transcrever pelo servidor.'
const TRANSCRIBE_ERROR = 'Não foi possível transcrever o áudio. Tente de novo.'

// 32 kbps de Opus cabem folgados no limite de 4 MB da rota em 2 minutos
const AUDIO_BITS_PER_SECOND = 32_000
const MAX_RECORDING_MS = 120_000

function recognitionConstructor(): RecognitionConstructor | undefined {
  const scope = window as unknown as Record<string, RecognitionConstructor | undefined>
  return scope.SpeechRecognition ?? scope.webkitSpeechRecognition
}

function canRecord(): boolean {
  return typeof MediaRecorder !== 'undefined' && !!navigator.mediaDevices?.getUserMedia
}

/** O Brave expõe o reconhecimento do navegador, mas ele sempre falha por falta da chave do Google. */
function isBrave(): boolean {
  return 'brave' in navigator
}

function microphoneError(error: unknown): string {
  const name = error instanceof DOMException ? error.name : ''
  if (name === 'NotAllowedError') return ERRORS['not-allowed']
  if (name === 'NotFoundError') return ERRORS['audio-capture']
  return 'Não foi possível ligar o microfone. Tente de novo.'
}

async function transcribe(audio: Blob, signal: AbortSignal): Promise<string> {
  const token = await apiToken()
  if (!token) throw new Error('Entre no painel para usar o ditado.')
  const response = await fetch('/api/transcribe', {
    method: 'POST',
    headers: { 'Content-Type': audio.type, Authorization: `Bearer ${token}` },
    body: audio,
    signal,
  })
  const body = (await response.json().catch(() => ({}))) as { text?: string; error?: { message?: string } }
  if (!response.ok) throw new Error(body.error?.message ?? TRANSCRIBE_ERROR)
  return body.text ?? ''
}

/** Junta os trechos reconhecidos; o Safari do iPhone repete o trecho anterior no começo do seguinte. */
export function mergeTranscripts(parts: string[]): string {
  const merged: string[] = []
  for (const raw of parts) {
    const part = raw.trim()
    if (!part) continue
    const last = merged[merged.length - 1]
    if (last !== undefined && part.toLowerCase().startsWith(last.toLowerCase())) merged[merged.length - 1] = part
    else if (last === undefined || !last.toLowerCase().endsWith(part.toLowerCase())) merged.push(part)
  }
  return merged.join(' ')
}

/** Ditado em pt-BR: reconhecimento do navegador ao vivo; no Brave, sem ele ou após erro de rede, grava e transcreve em /api/transcribe. */
export function useDictation(onTranscript: (text: string) => void, onError: (message: string) => void, canTranscribe: boolean) {
  const [isListening, setIsListening] = useState(false)
  const [isTranscribing, setIsTranscribing] = useState(false)
  const recognition = useRef<Recognition | null>(null)
  const recorder = useRef<MediaRecorder | null>(null)
  const transcription = useRef<AbortController | null>(null)
  const isDiscarded = useRef(false)
  const prefersRecording = useRef(isBrave() || recognitionConstructor() === undefined)
  const isSupported = (!prefersRecording.current && recognitionConstructor() !== undefined) || (canTranscribe && canRecord())

  /** Descarta a gravação e a transcrição em andamento sem entregar mais texto (ex.: a pergunta já foi enviada). */
  const cancel = useCallback(() => {
    const current = recognition.current
    if (current) {
      current.onresult = null
      current.abort()
    }
    isDiscarded.current = true
    if (recorder.current?.state === 'recording') recorder.current.stop()
    transcription.current?.abort()
  }, [])

  useEffect(() => cancel, [cancel])

  const startRecognition = useCallback(
    (Constructor: RecognitionConstructor) => {
      const next = new Constructor()
      next.lang = 'pt-BR'
      next.continuous = true
      next.interimResults = true
      next.onresult = (event) => {
        const parts = Array.from(event.results, (result) => result[0].transcript)
        onTranscript(mergeTranscripts(parts))
      }
      next.onerror = (event) => {
        if (event.error === 'aborted' || event.error === 'no-speech') return
        if (event.error === 'network' && canTranscribe && canRecord()) {
          prefersRecording.current = true
          onError(SWITCHED_TO_RECORDING)
          return
        }
        onError(ERRORS[event.error] ?? 'Não foi possível usar o ditado por voz.')
      }
      next.onend = () => {
        if (recognition.current === next) recognition.current = null
        setIsListening(false)
      }
      recognition.current = next
      setIsListening(true)
      try {
        next.start()
      } catch {
        recognition.current = null
        setIsListening(false)
        onError('Não foi possível ligar o microfone. Tente de novo.')
      }
    },
    [onTranscript, onError, canTranscribe],
  )

  const sendRecording = useCallback(
    async (audio: Blob) => {
      const abort = new AbortController()
      transcription.current = abort
      setIsTranscribing(true)
      try {
        const text = (await transcribe(audio, abort.signal)).trim()
        if (abort.signal.aborted) return
        if (text) onTranscript(text)
        else onError(ERRORS['no-speech'])
      } catch (error) {
        if (!abort.signal.aborted) onError(error instanceof Error ? error.message : TRANSCRIBE_ERROR)
      } finally {
        if (transcription.current === abort) transcription.current = null
        setIsTranscribing(false)
      }
    },
    [onTranscript, onError],
  )

  const startRecording = useCallback(async () => {
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    } catch (error) {
      onError(microphoneError(error))
      return
    }

    const next = new MediaRecorder(stream, { audioBitsPerSecond: AUDIO_BITS_PER_SECOND })
    const chunks: Blob[] = []
    const limit = setTimeout(() => next.state === 'recording' && next.stop(), MAX_RECORDING_MS)
    next.ondataavailable = (event) => event.data.size > 0 && chunks.push(event.data)
    next.onstop = () => {
      clearTimeout(limit)
      stream.getTracks().forEach((track) => track.stop())
      if (recorder.current === next) recorder.current = null
      setIsListening(false)
      if (isDiscarded.current || chunks.length === 0) return
      void sendRecording(new Blob(chunks, { type: next.mimeType || chunks[0].type }))
    }
    isDiscarded.current = false
    recorder.current = next
    next.start()
    setIsListening(true)
  }, [onError, sendRecording])

  const toggle = useCallback(() => {
    if (recognition.current) {
      recognition.current.stop()
      return
    }
    if (recorder.current?.state === 'recording') {
      recorder.current.stop()
      return
    }

    const Constructor = recognitionConstructor()
    if (Constructor && !prefersRecording.current) startRecognition(Constructor)
    else if (canTranscribe && canRecord()) void startRecording()
  }, [startRecognition, startRecording, canTranscribe])

  return { isSupported, isListening, isTranscribing, toggle, cancel }
}
