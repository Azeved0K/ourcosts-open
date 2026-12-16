// Rota da Vercel: só repassa para o backend (backend/src/http/routes/transcribe.ts).
import * as handlers from '../backend/src/http/routes/transcribe.js'

export function POST(request: Request): Promise<Response> {
  return handlers.POST(request)
}
