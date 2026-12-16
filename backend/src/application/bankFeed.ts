// Sincronização com o banco: valida o período pedido e busca no provedor.
import type { BankFeed, BankFeedQuery } from '../domain/bank/feed.js'
import { invalid } from './errors.js'
import type { BankProvider } from './ports.js'

const MAX_DAYS_BACK = 365

/** Aceita só AAAA-MM-DD válido e no máximo MAX_DAYS_BACK dias atrás. */
function parseFrom(value: string | null): string | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(value))) return null
  const oldest = new Date(Date.now() - MAX_DAYS_BACK * 86_400_000).toISOString().slice(0, 10)
  return value < oldest ? oldest : value
}

export function parseFeedQuery(params: URLSearchParams): BankFeedQuery {
  const from = parseFrom(params.get('from'))
  if (!from) throw invalid('Data inicial inválida.')
  return {
    from,
    // contas que ainda não importaram nada (ex.: cartão ligado depois) buscam desde freshFrom
    freshFrom: parseFrom(params.get('freshFrom')),
    fresh: new Set((params.get('fresh') ?? '').split(',').filter((id) => /^[\w-]{1,64}$/.test(id))),
  }
}

export function fetchBankFeed(provider: BankProvider, params: URLSearchParams): Promise<BankFeed> {
  return provider.fetchFeed(parseFeedQuery(params))
}
