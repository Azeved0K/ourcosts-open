// Leitura de contas e transações pela Pluggy (Open Finance via MeuPluggy); as credenciais ficam só no servidor.
import { AppError } from '../../application/errors.js'
import type { BankProvider } from '../../application/ports.js'
import { pairCardTopUps } from '../../domain/bank/cardTopUp.js'
import {
  toFeedAccount,
  toFeedTransaction,
  type BankFeed,
  type BankFeedTransaction,
  type ProviderAccount,
  type ProviderTransaction,
} from '../../domain/bank/feed.js'
import type { PluggyConnection } from '../config.js'

const PLUGGY_URL = 'https://api.pluggy.ai'
const UPSTREAM_TIMEOUT_MS = 15_000
const MAX_PAGES_PER_ACCOUNT = 10

const upstreamError = () => new AppError(502, 'O banco não respondeu. Tente de novo em instantes.')

async function call(path: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(`${PLUGGY_URL}${path}`, { ...init, signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS) })
  } catch {
    throw new AppError(504, 'O banco demorou demais para responder.')
  }
}

async function pluggyGet<T>(path: string, apiKey: string): Promise<T> {
  const response = await call(path, { headers: { 'X-API-KEY': apiKey, Accept: 'application/json' } })
  if (!response.ok) {
    // só o status vai para o log: o corpo traz dados bancários
    console.error(`Pluggy respondeu ${response.status} em ${path.split('?')[0]}`)
    throw upstreamError()
  }
  return (await response.json()) as T
}

async function createApiKey(connection: PluggyConnection): Promise<string> {
  const response = await call('/auth', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ clientId: connection.clientId, clientSecret: connection.clientSecret }),
  })
  if (!response.ok) {
    console.error(`Pluggy recusou a autenticação: ${response.status}`)
    throw upstreamError()
  }
  const body = (await response.json()) as { apiKey?: string }
  if (!body.apiKey) throw upstreamError()
  return body.apiKey
}

async function listAccounts(itemId: string, apiKey: string): Promise<ProviderAccount[]> {
  const body = await pluggyGet<{ results: ProviderAccount[] }>(`/accounts?itemId=${encodeURIComponent(itemId)}`, apiKey)
  return body.results
}

/** A lista de contas de um item desconhecido vem vazia, sem erro: só a consulta do item diz que ele não existe. */
async function itemExists(itemId: string, apiKey: string): Promise<boolean> {
  const response = await call(`/items/${encodeURIComponent(itemId)}`, { headers: { 'X-API-KEY': apiKey, Accept: 'application/json' } })
  if (response.status === 404) return false
  if (!response.ok) {
    console.error(`Pluggy respondeu ${response.status} em /items`)
    throw upstreamError()
  }
  return true
}

/** Pagina pelo cursor `next` até acabar ou chegar ao limite de páginas. */
async function listTransactions(accountId: string, from: string, apiKey: string): Promise<ProviderTransaction[]> {
  const all: ProviderTransaction[] = []
  let query = `accountId=${encodeURIComponent(accountId)}&dateFrom=${from}`
  for (let page = 0; page < MAX_PAGES_PER_ACCOUNT; page++) {
    const body = await pluggyGet<{ results: ProviderTransaction[]; next?: string | null }>(`/v2/transactions?${query}`, apiKey)
    all.push(...body.results)
    if (!body.next) break
    // `next` pode vir como query string pronta ou só como o cursor
    query = body.next.includes('=')
      ? body.next.replace(/^\?/, '')
      : `accountId=${encodeURIComponent(accountId)}&after=${encodeURIComponent(body.next)}`
  }
  return all
}

export function pluggyProvider(connections: PluggyConnection[]): BankProvider {
  return {
    async fetchFeed({ from, freshFrom, fresh }) {
      const fromFor = (accountId: string) => (freshFrom && fresh.has(accountId) && freshFrom < from ? freshFrom : from)
      const feed: BankFeed = { accounts: [], transactions: [], missingItems: 0 }
      for (const connection of connections) {
        const apiKey = await createApiKey(connection)
        for (const itemId of connection.items) {
          const accounts = await listAccounts(itemId, apiKey)
          if (accounts.length === 0 && !(await itemExists(itemId, apiKey))) feed.missingItems += 1
          for (const account of accounts) {
            feed.accounts.push(toFeedAccount(account))
            const { transactions, onCard } = pairCardTopUps(await listTransactions(account.id, fromFor(account.id), apiKey))
            feed.transactions.push(
              ...transactions
                .map((t) => toFeedTransaction(account, t, onCard.has(t.id)))
                .filter((t): t is BankFeedTransaction => t !== null),
            )
          }
        }
      }
      return feed
    },
  }
}
