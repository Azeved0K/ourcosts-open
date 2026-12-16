// Rota da Vercel: só repassa para o backend (backend/src/http/routes/couple.ts).
import * as handlers from '../backend/src/http/routes/couple.js'

export function GET(request: Request): Promise<Response> {
  return handlers.GET(request)
}

export function POST(request: Request): Promise<Response> {
  return handlers.POST(request)
}
