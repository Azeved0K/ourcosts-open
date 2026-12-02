// Lê contas e transações do banco pela Pluggy (Open Finance via MeuPluggy); as credenciais ficam só aqui.
import { authorizeMember, callerKey, isOverLimit, json } from './_access.js'
import { pairCardTopUps } from './_cardTopUp.js'
import { cleanBankDescription } from './_description.js'

const PLUGGY_URL = 'https://api.pluggy.ai'
const UPSTREAM_TIMEOUT_MS = 15_000
const MAX_PAGES_PER_ACCOUNT = 10
const MAX_DAYS_BACK = 365
const RATE_LIMIT = 6
const RATE_WINDOW_MS = 60_000
// aplicações da Pluggy lidas juntas: a sua sem sufixo e as de outras pessoas com _2, _3...
const MAX_CONNECTIONS = 5

type Method = 'debito' | 'pix' | 'credito'

/** Conta como o painel precisa: só o que serve para escolher dono e cartão. */
export interface BankFeedAccount {
  id: string
  name: string
  kind: 'BANK' | 'CREDIT'
  subtype: string | null
  balance: number
}

/** Transação já traduzida para o formato das movimentações do painel. */
export interface BankFeedTransaction {
  id: string
  accountId: string
  date: string // 'YYYY-MM-DD'
  description: string
  amount: number // sempre positivo
  direction: 'out' | 'in'
  method: Method
  category: string
  installment_no: number | null
  installment_total: number | null
}

export interface BankFeed {
  accounts: BankFeedAccount[]
  transactions: BankFeedTransaction[]
  /** ids de item que a aplicação da Pluggy não conhece (ex.: copiados do meu.pluggy.ai) */
  missingItems: number
}

/** Uma aplicação da Pluggy com as credenciais e os itens (bancos) que ela lê. */
export interface PluggyConnection {
  clientId: string
  clientSecret: string
  items: string[]
}

interface PluggyAccount {
  id: string
  name: string
  marketingName?: string | null
  number?: string | null
  type: 'BANK' | 'CREDIT'
  subtype?: string | null
  balance?: number | null
}

interface PluggyTransaction {
  id: string
  date: string
  description: string
  amount: number
  status?: 'PENDING' | 'POSTED'
  category?: string | null
  operationType?: string | null
  paymentData?: { paymentMethod?: string | null } | null
  creditCardMetadata?: { installmentNumber?: number | null; totalInstallments?: number | null } | null
}

class UpstreamError extends Error {}

// pagamento de fatura, transferência entre contas próprias e aplicação não são gasto
const SKIPPED_CATEGORY = /credit card payment|same person transfer|investment|fixed income|mutual funds|variable income|pension/i
const SKIPPED_DESCRIPTION = /pagamento (de )?fatura|pgto\.? fatura|pag\.? fatura/i

// a Pluggy devolve a categoria mais específica em inglês; a primeira regra que bater vence
const CATEGORY_RULES: [RegExp, string][] = [
  [/groceries/i, 'Mercado'],
  [/gas station/i, 'Combustível'],
  [/eating out|food delivery|food and drinks/i, 'Alimentação'],
  [/taxi|ride-hailing|public transportation|transportation|automotive|car rental|parking|toll/i, 'Transporte'],
  [/pharmacy|healthcare|dentist|optometry|hospital/i, 'Saúde'],
  [/pet supplies|vet/i, 'Pets'],
  [/housing|rent|utilities|houseware|electricity|water|gas\b/i, 'Casa'],
  [/digital services|streaming|gaming/i, 'Assinaturas'],
  [/education/i, 'Educação'],
  [/loans|financing|interests charged/i, 'Financiamentos'],
  [/leisure|travel/i, 'Lazer'],
  [/shopping|online shopping|electronics|clothing/i, 'Compras'],
]

function ourCategory(pluggyCategory: string | null | undefined): string {
  if (!pluggyCategory) return 'Outros'
  return CATEGORY_RULES.find(([rule]) => rule.test(pluggyCategory))?.[1] ?? 'Outros'
}

const idList = (value: string | undefined) =>
  (value ?? '')
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean)

/** PLUGGY_CLIENT_ID, PLUGGY_CLIENT_SECRET e PLUGGY_ITEM_IDS; outras aplicações repetem os nomes com _2, _3... */
export function configuredConnections(env: Record<string, string | undefined>): PluggyConnection[] {
  const connections: PluggyConnection[] = []
  for (let n = 1; n <= MAX_CONNECTIONS; n++) {
    const suffix = n === 1 ? '' : `_${n}`
    const clientId = env[`PLUGGY_CLIENT_ID${suffix}`]?.trim()
    const clientSecret = env[`PLUGGY_CLIENT_SECRET${suffix}`]?.trim()
    const items = idList(env[`PLUGGY_ITEM_IDS${suffix}`])
    if (clientId && clientSecret && items.length > 0) connections.push({ clientId, clientSecret, items })
  }
  return connections
}

async function pluggyGet<T>(path: string, apiKey: string): Promise<T> {
  const response = await fetch(`${PLUGGY_URL}${path}`, {
    headers: { 'X-API-KEY': apiKey, Accept: 'application/json' },
    signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
  })
  if (!response.ok) {
    // só o status vai para o log: o corpo traz dados bancários
    console.error(`Pluggy respondeu ${response.status} em ${path.split('?')[0]}`)
    throw new UpstreamError()
  }
  return (await response.json()) as T
}

async function createApiKey(connection: PluggyConnection): Promise<string> {
  const response = await fetch(`${PLUGGY_URL}/auth`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ clientId: connection.clientId, clientSecret: connection.clientSecret }),
    signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
  })
  if (!response.ok) {
    console.error(`Pluggy recusou a autenticação: ${response.status}`)
    throw new UpstreamError()
  }
  const body = (await response.json()) as { apiKey?: string }
  if (!body.apiKey) throw new UpstreamError()
  return body.apiKey
}

async function listAccounts(itemId: string, apiKey: string): Promise<PluggyAccount[]> {
  const body = await pluggyGet<{ results: PluggyAccount[] }>(`/accounts?itemId=${encodeURIComponent(itemId)}`, apiKey)
  return body.results
}

/** A lista de contas de um item desconhecido vem vazia, sem erro: só a consulta do item diz que ele não existe. */
async function itemExists(itemId: string, apiKey: string): Promise<boolean> {
  const response = await fetch(`${PLUGGY_URL}/items/${encodeURIComponent(itemId)}`, {
    headers: { 'X-API-KEY': apiKey, Accept: 'application/json' },
    signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
  })
  if (response.status === 404) return false
  if (!response.ok) {
    console.error(`Pluggy respondeu ${response.status} em /items`)
    throw new UpstreamError()
  }
  return true
}

/** Pagina pelo cursor `next` até acabar ou chegar ao limite de páginas. */
async function listTransactions(accountId: string, from: string, apiKey: string): Promise<PluggyTransaction[]> {
  const all: PluggyTransaction[] = []
  let query = `accountId=${encodeURIComponent(accountId)}&dateFrom=${from}`
  for (let page = 0; page < MAX_PAGES_PER_ACCOUNT; page++) {
    const body = await pluggyGet<{ results: PluggyTransaction[]; next?: string | null }>(`/v2/transactions?${query}`, apiKey)
    all.push(...body.results)
    if (!body.next) break
    // `next` pode vir como query string pronta ou só como o cursor
    query = body.next.includes('=')
      ? body.next.replace(/^\?/, '')
      : `accountId=${encodeURIComponent(accountId)}&after=${encodeURIComponent(body.next)}`
  }
  return all
}

function accountName(account: PluggyAccount): string {
  const name = account.marketingName || account.name
  const lastDigits = account.number ? account.number.slice(-4) : ''
  return lastDigits ? `${name} final ${lastDigits}` : name
}

/** Traduz uma transação; devolve null quando ela não deve virar movimentação. */
function toFeedTransaction(account: PluggyAccount, t: PluggyTransaction, paidOnCard: boolean): BankFeedTransaction | null {
  if (SKIPPED_CATEGORY.test(t.category ?? '') || SKIPPED_DESCRIPTION.test(t.description)) return null
  // na conta corrente, pendente é agendamento ou bloqueio; no cartão, é compra da fatura aberta
  if (account.type === 'BANK' && t.status === 'PENDING') return null
  if (!Number.isFinite(t.amount) || t.amount === 0) return null

  const isCredit = account.type === 'CREDIT'
  // no cartão, positivo é compra; na conta corrente, negativo é saída
  const isOut = isCredit ? t.amount > 0 : t.amount < 0
  const isPix = /pix/i.test(t.paymentData?.paymentMethod ?? '') || /pix/i.test(t.operationType ?? '')
  const installmentTotal = t.creditCardMetadata?.totalInstallments ?? null
  const hasInstallments = isCredit && installmentTotal != null && installmentTotal >= 2 && installmentTotal <= 60

  return {
    id: t.id,
    accountId: account.id,
    date: t.date.slice(0, 10),
    description: cleanBankDescription(t.description).slice(0, 200) || 'Movimentação do banco',
    amount: Math.round(Math.abs(t.amount) * 100) / 100,
    direction: isOut ? 'out' : 'in',
    method: isCredit || paidOnCard ? 'credito' : isPix ? 'pix' : 'debito',
    category: isOut ? ourCategory(t.category) : 'Outros',
    installment_no: hasInstallments ? (t.creditCardMetadata?.installmentNumber ?? null) : null,
    installment_total: hasInstallments ? installmentTotal : null,
  }
}

/** Aceita só AAAA-MM-DD válido e no máximo MAX_DAYS_BACK dias atrás. */
function parseFrom(value: string | null): string | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(value))) return null
  const oldest = new Date(Date.now() - MAX_DAYS_BACK * 86_400_000).toISOString().slice(0, 10)
  return value < oldest ? oldest : value
}

export async function GET(request: Request): Promise<Response> {
  const connections = configuredConnections(process.env)
  if (connections.length === 0) {
    return json(503, 'A conexão com o banco ainda não foi configurada.')
  }

  const auth = await authorizeMember(request)
  if (auth instanceof Response) return auth
  if (isOverLimit(`pluggy:${callerKey(auth.token)}`, RATE_LIMIT, RATE_WINDOW_MS)) {
    return json(429, 'Muitas sincronizações seguidas. Espere um minuto.')
  }

  const params = new URL(request.url).searchParams
  const from = parseFrom(params.get('from'))
  if (!from) return json(400, 'Data inicial inválida.')
  // contas que ainda não importaram nada (ex.: cartão ligado depois) buscam desde freshFrom
  const freshFrom = parseFrom(params.get('freshFrom'))
  const fresh = new Set((params.get('fresh') ?? '').split(',').filter((id) => /^[\w-]{1,64}$/.test(id)))
  const fromFor = (accountId: string) => (freshFrom && fresh.has(accountId) && freshFrom < from ? freshFrom : from)

  try {
    const feed: BankFeed = { accounts: [], transactions: [], missingItems: 0 }
    for (const connection of connections) {
      const apiKey = await createApiKey(connection)
      for (const itemId of connection.items) {
        const accounts = await listAccounts(itemId, apiKey)
        if (accounts.length === 0 && !(await itemExists(itemId, apiKey))) feed.missingItems += 1
        for (const account of accounts) {
          feed.accounts.push({
            id: account.id,
            name: accountName(account),
            kind: account.type,
            subtype: account.subtype ?? null,
            balance: Number(account.balance ?? 0),
          })
          const { transactions, onCard } = pairCardTopUps(await listTransactions(account.id, fromFor(account.id), apiKey))
          feed.transactions.push(
            ...transactions.map((t) => toFeedTransaction(account, t, onCard.has(t.id))).filter((t): t is BankFeedTransaction => t !== null),
          )
        }
      }
    }
    return Response.json(feed, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    if (error instanceof UpstreamError) return json(502, 'O banco não respondeu. Tente de novo em instantes.')
    return json(504, 'O banco demorou demais para responder.')
  }
}
