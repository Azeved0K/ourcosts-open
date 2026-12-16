// Rota da Vercel: só repassa para o backend (backend/src/http/routes/conversations.ts).
import * as handlers from '../backend/src/http/routes/conversations.js'

export function GET(request: Request): Promise<Response> {
  return handlers.GET(request)
}

export function PUT(request: Request): Promise<Response> {
  return handlers.PUT(request)
}

export function DELETE(request: Request): Promise<Response> {
  return handlers.DELETE(request)
}
