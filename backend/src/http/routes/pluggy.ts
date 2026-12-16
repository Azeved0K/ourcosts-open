// GET /api/pluggy?from=AAAA-MM-DD: contas e transações do banco já no formato do painel.
import { fetchBankFeed } from '../../application/bankFeed.js'
import { unavailable } from '../../application/errors.js'
import { configuredConnections } from '../../infra/config.js'
import { pluggyProvider } from '../../infra/pluggy/client.js'
import { authorizeMember, type RateLimit } from '../access.js'
import { json, route } from '../responses.js'

const RATE: RateLimit = { name: 'pluggy', limit: 6, windowMs: 60_000, message: 'Muitas sincronizações seguidas. Espere um minuto.' }

export const GET = route(async (request) => {
  const connections = configuredConnections()
  if (connections.length === 0) throw unavailable('A conexão com o banco ainda não foi configurada.')
  await authorizeMember(request, RATE)
  return json(200, await fetchBankFeed(pluggyProvider(connections), new URL(request.url).searchParams))
})
