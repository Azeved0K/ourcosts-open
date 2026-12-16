// Rota da Vercel: só repassa para o backend (backend/src/http/routes/pluggy.ts).
import * as handlers from '../backend/src/http/routes/pluggy.js'

export function GET(request: Request): Promise<Response> {
  return handlers.GET(request)
}
