// Importação do banco: transforma o que o backend leu do banco (/api/pluggy) em movimentações, contas e saldo do painel.
import { addMonths, currentMonth, housePurchases, houseShare } from './lib'
import { addDays, todayString } from './week'
import type { Balance, BankAccount, Data, HouseAmount, HouseBill, Transaction } from './types'

/** Conta lida do banco, como o backend devolve. */
export interface BankFeedAccount {
  id: string
  name: string
  kind: 'BANK' | 'CREDIT'
  subtype: string | null
  balance: number
}

/** Transação do banco já no formato das movimentações. */
export interface BankFeedTransaction {
  id: string
  accountId: string
  date: string // 'YYYY-MM-DD'
  description: string
  amount: number // sempre positivo
  direction: 'out' | 'in'
  method: 'debito' | 'pix' | 'credito'
  category: string
  installment_no: number | null
  installment_total: number | null
}

/** Resposta de GET /api/pluggy. */
export interface BankFeed {
  accounts: BankFeedAccount[]
  transactions: BankFeedTransaction[]
  /** ids de item que o provedor não conhece (ex.: copiados do meu.pluggy.ai) */
  missingItems: number
}

const FIRST_SYNC_DAYS = 90
// o banco pode lançar com alguns dias de atraso: relê esse trecho e o id evita repetir
const OVERLAP_DAYS = 10
const DUPLICATE_WINDOW_DAYS = 2
// conta configurada depois (ex.: cartão) busca desde o dia 1 do mês retrasado
const FRESH_MONTHS_BACK = 2

export interface BankImport {
  newAccounts: BankAccount[]
  transactions: Transaction[]
  /** contas pendentes que o banco mostrou pagas (ou rendas recebidas): viram pagas com os dados do banco */
  settled: Transaction[]
  /** contas da aba Casa que o banco mostrou pagas: viram pagas e o pagamento não entra de novo como movimentação */
  paidHouse: HouseAmount[]
  balances: Balance[]
  unmappedAccounts: number
}

/** Início da busca: um pouco antes da última importada que não é parcela futura, ou FIRST_SYNC_DAYS na primeira vez. */
function syncFrom(data: Data): string {
  const today = todayString()
  const latest = data.transactions.filter((t) => t.external_id && t.date <= today).reduce((max, t) => (t.date > max ? t.date : max), '')
  return latest ? addDays(latest, -OVERLAP_DAYS) : addDays(today, -FIRST_SYNC_DAYS)
}

/** Contas com dono sem nenhuma importada ainda (ex.: cartão ligado depois da conta corrente): buscam um período maior. */
export function freshAccounts(data: Data): string[] {
  const imported = data.transactions.filter((t) => t.external_id)
  const hasImported = (account: BankAccount) =>
    imported.some(
      (t) =>
        t.person === account.person &&
        (account.kind === 'CREDIT' ? t.method === 'credito' && t.card_id === account.card_id : t.method !== 'credito'),
    )
  return data.bankAccounts.filter((a) => a.person && !hasImported(a)).map((a) => a.id)
}

/** Endereço da busca: a janela curta para todas e desde o mês retrasado para as contas que ainda não importaram nada. */
export function feedUrl(data: Data): string {
  const params = new URLSearchParams({ from: syncFrom(data) })
  const fresh = freshAccounts(data)
  if (fresh.length > 0) {
    params.set('fresh', fresh.join(','))
    params.set('freshFrom', `${addMonths(currentMonth(), -FRESH_MONTHS_BACK)}-01`)
  }
  return `/api/pluggy?${params}`
}

const cents = (value: number) => Math.round(value * 100)

const daysApart = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) / 86_400_000

const shortDate = (date: string) => `${date.slice(8, 10)}/${date.slice(5, 7)}`

/** Conta pendente do mesmo mês, pessoa, sentido e valor que a transação do banco quita. */
function findPending(data: Data, t: BankFeedTransaction, person: string, claimed: Set<string>): Transaction | undefined {
  if (t.method === 'credito') return undefined
  return data.transactions.find(
    (x) =>
      x.paid === false &&
      !x.external_id &&
      !claimed.has(x.id) &&
      x.person === person &&
      x.direction === t.direction &&
      x.method !== 'credito' &&
      x.date.slice(0, 7) === t.date.slice(0, 7) &&
      cents(x.amount) === cents(t.amount),
  )
}

const plainText = (text: string) => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

/** O valor é o total da conta ou a parte da pessoa; meio centavo pode ter sido arredondado para qualquer lado. */
const paysHouseBill = (amount: number, total: number, bill: HouseBill, person: string) =>
  cents(amount) === cents(total) || Math.abs(cents(amount) - total * houseShare(bill.share, person) * 100) < 0.99

/** Conta da aba Casa do mês que o banco pagou: valor do total ou da parte da pessoa, e categoria Casa ou o nome da conta na descrição. */
function findHouseBill(data: Data, t: BankFeedTransaction, person: string, claimed: Set<string>): HouseAmount | undefined {
  if (t.direction !== 'out' || t.method === 'credito') return undefined
  const month = t.date.slice(0, 7)
  const description = plainText(t.description)
  return data.houseAmounts.find((h) => {
    const bill = data.houseBills.find((b) => b.id === h.bill_id)
    if (!bill || h.month !== month || claimed.has(`casa:${h.bill_id}:${h.month}`)) return false
    return paysHouseBill(t.amount, h.amount, bill, person) && (t.category === 'Casa' || description.includes(plainText(bill.name)))
  })
}

/** Compras da categoria Casa com o valor de uma conta da aba Casa do mês (id da compra e da conta): contam em dobro até a pessoa decidir. */
export function findHouseRepeats(data: Data, month: string): Map<string, string> {
  const repeats = new Map<string, string>()
  const amounts = data.houseAmounts.filter((h) => h.month === month)
  for (const t of housePurchases(data, month)) {
    // no crédito a compra é parte da fatura e no vale sai do saldo dele: nenhuma das duas pode sumir
    if (t.method === 'credito' || t.method === 'vale' || t.duplicate_hint === '') continue
    const bills = data.houseBills.filter((bill) =>
      amounts.some((h) => h.bill_id === bill.id && paysHouseBill(t.amount, h.amount, bill, t.person)),
    )
    const description = plainText(t.description)
    const match = bills.find((bill) => description.includes(plainText(bill.name))) ?? bills[0]
    if (match) repeats.set(t.id, match.id)
  }
  return repeats
}

/** Procura um lançamento feito à mão que a transação do banco parece repetir; devolve o texto da suspeita. */
function findDuplicate(data: Data, t: BankFeedTransaction, person: string, claimed: Set<string>): string | null {
  const twin = data.transactions.find(
    (x) =>
      x.paid !== false &&
      !x.external_id &&
      !claimed.has(x.id) &&
      x.person === person &&
      x.direction === t.direction &&
      cents(x.amount) === cents(t.amount) &&
      daysApart(x.date, t.date) <= DUPLICATE_WINDOW_DAYS,
  )
  if (!twin) return null
  claimed.add(twin.id)
  return `${twin.description} em ${shortDate(twin.date)}`
}

/** Monta o que gravar: contas novas (ainda sem dono), movimentações das contas com dono e o saldo das contas correntes. */
export function planBankImport(data: Data, feed: BankFeed): BankImport {
  const known = new Map(data.bankAccounts.map((a) => [a.id, a]))
  const newAccounts: BankAccount[] = feed.accounts
    .filter((a) => !known.has(a.id))
    .map((a) => ({ id: a.id, person: null, card_id: null, name: a.name, kind: a.kind, subtype: a.subtype }))

  const imported = new Set([...data.transactions.map((t) => t.external_id).filter(Boolean), ...data.ignoredBankTransactions])
  const claimed = new Set<string>()
  const now = new Date()
  const transactions: Transaction[] = []
  const settled: Transaction[] = []
  const paidHouse: HouseAmount[] = []
  for (const t of feed.transactions) {
    const account = known.get(t.accountId)
    if (!account?.person || imported.has(t.id)) continue
    const pending = findPending(data, t, account.person, claimed)
    if (pending) {
      claimed.add(pending.id)
      // guarda a descrição e a categoria da conta; data, forma e id vêm do banco
      settled.push({ ...pending, paid: true, date: t.date, method: t.method, external_id: t.id, created_at: now.toISOString() })
      continue
    }
    // a conta da casa já conta no mês pela aba Casa; o pagamento só a marca como paga
    const house = findHouseBill(data, t, account.person, claimed)
    if (house) {
      claimed.add(`casa:${house.bill_id}:${house.month}`)
      if (!house.paid) paidHouse.push({ ...house, paid: true })
      continue
    }
    transactions.push({
      id: crypto.randomUUID(),
      person: account.person,
      date: t.date,
      description: t.description,
      amount: t.amount,
      direction: t.direction,
      method: t.method,
      card_id: t.method === 'credito' ? account.card_id : null,
      category: t.category,
      installment_no: t.installment_no,
      installment_total: t.installment_total,
      created_at: now.toISOString(),
      external_id: t.id,
      duplicate_hint: findDuplicate(data, t, account.person, claimed),
      paid: true,
      series_id: null,
      is_fixed: false,
    })
  }

  // registrado depois das importadas: o saldo do banco já inclui todas elas
  const balanceAt = new Date(now.getTime() + 1).toISOString()
  const checking = feed.accounts.filter((a) => {
    const account = known.get(a.id)
    return account?.person && a.kind === 'BANK' && a.subtype !== 'SAVINGS_ACCOUNT'
  })
  const persons = [...new Set(checking.map((a) => known.get(a.id)!.person!))]
  const balances: Balance[] = persons.map((person) => ({
    id: crypto.randomUUID(),
    person,
    amount: cents(checking.filter((a) => known.get(a.id)!.person === person).reduce((sum, a) => sum + a.balance, 0)) / 100,
    created_at: balanceAt,
  }))

  const unmappedAccounts = data.bankAccounts.filter((a) => a.person == null).length + newAccounts.length
  return { newAccounts, transactions, settled, paidHouse, balances, unmappedAccounts }
}
