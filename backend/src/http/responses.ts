// Respostas da API: headers de segurança em todas, inclusive nas de erro, e nenhum detalhe técnico para quem chamou.
import { AppError } from '../application/errors.js'

export const SECURITY_HEADERS: Record<string, string> = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains; preload',
}

export function json(status: number, body: unknown): Response {
  return Response.json(body, { status, headers: SECURITY_HEADERS })
}

export function errorResponse(status: number, message: string): Response {
  return json(status, { error: { message } })
}

export function noContent(): Response {
  return new Response(null, { status: 204, headers: SECURITY_HEADERS })
}

export function eventStream(body: ReadableStream<Uint8Array>): Response {
  return new Response(body, {
    headers: { ...SECURITY_HEADERS, 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store, no-transform' },
  })
}

/** Erro conhecido vira o status dele; o resto vira 500 genérico e só o tipo do erro vai para o log. */
export function toErrorResponse(error: unknown): Response {
  if (error instanceof AppError) return errorResponse(error.status, error.message)
  console.error(`Erro inesperado na API: ${error instanceof Error ? error.name : typeof error}`)
  return errorResponse(500, 'Algo deu errado. Tente de novo.')
}

/** Envolve a rota: qualquer exceção vira resposta segura. */
export function route(handler: (request: Request) => Promise<Response>): (request: Request) => Promise<Response> {
  return async (request) => {
    try {
      return await handler(request)
    } catch (error) {
      return toErrorResponse(error)
    }
  }
}

/** Lê o corpo JSON com teto de tamanho; corpo inválido é 400, não 500. */
export async function readJson(request: Request, maxChars: number): Promise<unknown> {
  if (Number(request.headers.get('content-length') ?? 0) > maxChars) throw new AppError(413, 'Pedido grande demais.')
  const raw = await request.text()
  if (raw.length > maxChars) throw new AppError(413, 'Pedido grande demais.')
  try {
    return JSON.parse(raw)
  } catch {
    throw new AppError(400, 'Dados inválidos.')
  }
}
