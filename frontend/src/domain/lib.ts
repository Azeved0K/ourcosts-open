import type { Balance, Card, Data, HouseBill, Item, Method, Transaction } from './types'

/** Troca as descrições dos pagamentos por rótulos genéricos só na exibição (os nomes reais ficam em data). */
export function maskDescriptions(data: Data): Data {
  const houseBills = [...data.houseBills].sort((a, b) => a.sort - b.sort).map((b, n) => ({ ...b, name: `Conta da casa ${n + 1}` }))
  // as repetições de um mesmo lançamento ganham o mesmo rótulo
  const labels = new Map<string, string>()
  const transactions = data.transactions.map((t) => {
    const key = t.series_id ?? t.id
    if (!labels.has(key)) labels.set(key, `Movimentação ${labels.size + 1}`)
    return { ...t, description: labels.get(key)! }
  })
  return { ...data, houseBills, transactions }
}

export const CATEGORIES = [
  'Mercado',
  'Alimentação',
  'Transporte',
  'Combustível',
  'Saúde',
  'Casa',
  'Lazer',
  'Compras',
  'Assinaturas',
  'Educação',
  'Financiamentos',
  'Pets',
  'Renda',
  'Outros',
] as const

/** Categorias padrão e as criadas pelo casal, sem repetir. */
export const allCategories = (data: Data): string[] => [...new Set([...CATEGORIES, ...data.categories])]

export const METHODS: { id: Method; label: string }[] = [
  { id: 'debito', label: 'Débito' },
  { id: 'credito', label: 'Crédito' },
  { id: 'pix', label: 'Pix' },
  { id: 'dinheiro', label: 'Dinheiro' },
  { id: 'vale', label: 'Vale' },
]

/** Data de hoje no formato AAAA-MM-DD, no fuso do navegador. */
export const todayDate = () => new Date().toLocaleDateString('sv-SE')

/** Dia local (AAAA-MM-DD) de um instante salvo em UTC: depois das 21h no Brasil o UTC já está no dia seguinte. */
export const localDay = (iso: string) => new Date(iso).toLocaleDateString('sv-SE')

/** Início da descrição do acerto da casa: repasse entre o casal, não é gasto nem cobrança. */
export const SETTLE_PREFIX = 'Acerto da casa'

/** Ainda não aconteceu: conta marcada como não paga, ou renda com data depois de hoje. */
export const isPending = (t: Transaction, today = todayDate()) => (t.direction === 'in' ? t.date > today : t.paid === false)

/** Vira linha própria em Lançamentos e na Visão geral (repete todo mês, é fixa ou está pendente); o resto soma por categoria. */
export const isPlanned = (t: Transaction, today = todayDate()) => t.series_id != null || t.is_fixed || isPending(t, today)

/** Movimentações do mês ('YYYY-MM') de uma pessoa ou do casal, da mais recente para a mais antiga. */
export function monthTransactions(data: Data, month: string, filter: 'all' | string): Transaction[] {
  return data.transactions
    .filter((t) => t.date.startsWith(month) && (filter === 'all' || t.person === filter))
    .sort((a, b) => b.date.localeCompare(a.date) || b.created_at.localeCompare(a.created_at))
}

/** Categorias da mais usada para a menos usada no mês; o empate vai para a mais usada de sempre. */
export function categoriesByUse(data: Data, month: string, person: string, direction: Transaction['direction']): string[] {
  const used = data.transactions.filter((t) => t.person === person && t.direction === direction)
  const uses = (category: string, start: string) => used.filter((t) => t.category === category && t.date.startsWith(start)).length
  return allCategories(data)
    .map((name) => ({ name, inMonth: uses(name, month), ever: uses(name, '') }))
    .sort((a, b) => b.inMonth - a.inMonth || b.ever - a.ever)
    .map((c) => c.name)
}

/** Os maiores gastos já pagos do mês, quanto eles somam e o gasto pago do mês inteiro. */
export function monthTopSpends(data: Data, month: string, filter: 'all' | string, limit = 4, today = todayDate()) {
  const out = monthTransactions(data, month, filter).filter((t) => t.direction === 'out' && !isPending(t, today))
  const items = [...out].sort((a, b) => b.amount - a.amount).slice(0, limit)
  return {
    items,
    total: items.reduce((t, x) => t + x.amount, 0),
    monthTotal: out.reduce((t, x) => t + x.amount, 0),
  }
}

/** Mexem na conta: débito, Pix e dinheiro, menos os de outra conta. Crédito vai para a fatura e vale tem saldo próprio. */
export const touchesAccount = (t: Transaction) =>
  !t.outside_account && (t.method === 'debito' || t.method === 'pix' || t.method === 'dinheiro')

/** Efeito no saldo das movimentações registradas após a última atualização (com data entre ela e hoje). */
export function movementsSince(data: Data, person: string, latest?: Balance): number {
  if (!latest) return 0
  const day = localDay(latest.created_at)
  // data futura (ex.: conta de dezembro) e conta ainda não paga não mexeram no saldo
  const today = todayDate()
  return data.transactions
    .filter(
      (t) =>
        t.person === person &&
        touchesAccount(t) &&
        !isPending(t, today) &&
        t.date >= day &&
        t.date <= today &&
        t.created_at > latest.created_at,
    )
    .reduce((sum, t) => sum + (t.direction === 'in' ? t.amount : -t.amount), 0)
}

const MONTH_NAMES = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
]

export function currentMonth(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

export function addMonths(month: string, n: number): string {
  const [y, m] = month.split('-').map(Number)
  const total = y * 12 + (m - 1) + n
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}`
}

/** Data no mês com o dia pedido, limitado ao último dia do mês. */
export function withDay(month: string, day: number): string {
  const last = new Date(Number(month.slice(0, 4)), Number(month.slice(5)), 0).getDate()
  return `${month}-${String(Math.min(day, last)).padStart(2, '0')}`
}

/** Mesma data N meses depois; no fim do mês cai no último dia (31/01 + 1 = 28/02). */
export const shiftMonth = (date: string, n: number): string => withDay(addMonths(date.slice(0, 7), n), Number(date.slice(8)))

export function monthName(month: string): string {
  return MONTH_NAMES[Number(month.slice(5)) - 1]
}

export function monthShort(month: string): string {
  return `${monthName(month).slice(0, 3)} ${month.slice(2, 4)}`
}

const brl = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

export function fmt(n: number): string {
  return (n < 0 ? '−' : '') + brl.format(Math.abs(n))
}

export function money(n: number): string {
  return (n < 0 ? '−R$ ' : 'R$ ') + brl.format(Math.abs(n))
}

/** Aceita "1.234,56", "1234,56", "1234.56" e "R$ 1.234,56". Vazio ou inválido = null. */
export function parseMoney(text: string): number | null {
  let s = text.replace(/[R$\s]/g, '').replace('−', '-')
  if (!s || s === '-') return null
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.')
  const n = Number(s)
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : null
}

export type Filter = 'all' | string // 'all' = casal, senão id da pessoa

/** Renda de uma pessoa ou do casal; o vale (VR) fica de fora porque não passa pela conta. */
export function cashIncome(data: Data, month: string, filter: Filter): number {
  const people = filter === 'all' ? data.people.map((p) => p.id) : [filter]
  return people.reduce((t, id) => t + summarize(data, month, id).income, 0)
}

/** VR/VA paga o mercado; o Flexível, o combustível. */
export type VoucherKind = 'voucher' | 'flex'

export function latestVoucherBalance(data: Data, person: string, kind: VoucherKind = 'voucher') {
  return (kind === 'flex' ? data.flexBalances : data.voucherBalances)
    .filter((b) => b.person === person)
    .sort((a, b) => b.created_at.localeCompare(a.created_at))[0]
}

/** Mudança na forma Vale depois do último saldo informado (com data até hoje); Combustível sai do Flexível, o resto do VR/VA. */
export function voucherMovedSince(data: Data, person: string, latest?: Balance, kind: VoucherKind = 'voucher'): number {
  if (!latest) return 0
  const day = localDay(latest.created_at)
  const today = todayDate()
  return data.transactions
    .filter((t) => t.person === person && t.method === 'vale' && (t.category === 'Combustível') === (kind === 'flex'))
    .filter((t) => !isPending(t, today) && t.date >= day && t.date <= today && t.created_at > latest.created_at)
    .reduce((sum, t) => sum + (t.direction === 'in' ? t.amount : -t.amount), 0)
}

/** Saldo do VR/VA ou do Flexível hoje: o último valor informado mais a forma Vale depois dele; null se ninguém informou. */
export function voucherNow(data: Data, filter: Filter, kind: VoucherKind = 'voucher'): number | null {
  const ids = filter === 'all' ? data.people.map((p) => p.id) : [filter]
  const informed = ids.filter((id) => latestVoucherBalance(data, id, kind))
  if (informed.length === 0) return null
  const total = informed.reduce((sum, id) => {
    const latest = latestVoucherBalance(data, id, kind)!
    return sum + latest.amount + voucherMovedSince(data, id, latest, kind)
  }, 0)
  return round2(total)
}

/** Alguém do filtro recebe vale (entrada na forma Vale). */
export const hasVoucher = (data: Data, filter: Filter) =>
  data.transactions.some((t) => t.method === 'vale' && t.direction === 'in' && (filter === 'all' || t.person === filter))

/** Contas da casa no mês: total e a parte de uma pessoa (ou do casal). */
export function houseMonth(data: Data, month: string, filter: Filter) {
  const bills = data.houseBills
    .map((bill) => {
      const h = data.houseAmounts.find((x) => x.bill_id === bill.id && x.month === month)
      if (!h) return null
      return { bill, total: h.amount, mine: filter === 'all' ? h.amount : houseAmountOf(bill, h.amount, filter), paid: h.paid }
    })
    .filter((x): x is NonNullable<typeof x> => x != null)
  return { bills, total: bills.reduce((t, b) => t + b.total, 0), mine: bills.reduce((t, b) => t + b.mine, 0) }
}

/** Compras da categoria Casa no mês; entradas e o acerto da casa ficam de fora. */
export function housePurchases(data: Data, month: string): Transaction[] {
  return data.transactions
    .filter((t) => t.date.startsWith(month) && t.category === 'Casa' && t.direction === 'out' && !t.description.startsWith(SETTLE_PREFIX))
    .sort((a, b) => b.date.localeCompare(a.date))
}

export interface Line {
  item: Item
  amount: number
  paid: boolean
  /** id da conta da casa, quando a linha é a parte de alguém numa conta da casa */
  house?: string
  /** categoria, quando a linha soma as movimentações do mês */
  movement?: string
  /** id da movimentação, quando a linha é uma conta prevista (repete, é fixa ou está pendente) */
  transaction?: string
  /** id do cartão, quando a linha é a fatura */
  card?: string
}

/** Movimentações que entram em Lançamentos: crédito (à vista ou parcelado) fica de fora porque já está na fatura do cartão. */
export const entersEntries = (t: Transaction) => t.method !== 'credito'

/** Mês do vencimento da fatura: até o dia de fechamento entra na fatura que fecha no mês, depois na seguinte. */
export function invoiceMonth(card: Card | undefined, date: string): string {
  const month = date.slice(0, 7)
  if (!card || card.closing_day == null || card.due_day == null) return month
  const closes = Number(date.slice(8)) <= card.closing_day ? month : addMonths(month, 1)
  return card.due_day > card.closing_day ? closes : addMonths(closes, 1)
}

/** Compras no crédito (menos estornos) que caem na fatura do mês de um cartão. */
export function cardCharges(data: Data, cardId: string, month: string): number {
  const card = data.cards.find((c) => c.id === cardId)
  if (!card) return 0
  const cents = data.transactions
    .filter((t) => t.method === 'credito' && t.card_id === cardId && invoiceMonth(card, t.date) === month)
    .reduce((sum, t) => sum + Math.round(t.amount * 100) * (t.direction === 'in' ? -1 : 1), 0)
  return cents / 100
}

/** Dados para exibir: cada fatura vira o valor lançado + as compras no crédito que caem nela. */
export function withCardCharges(data: Data): Data {
  if (data.cards.length === 0) return data
  const invoices = data.cardInvoices.map((i) => ({ ...i }))
  const cardOf = new Map(data.cards.map((c) => [c.id, c]))
  const credit = data.transactions.filter((t) => t.method === 'credito' && t.card_id && cardOf.has(t.card_id))
  const keys = new Set(credit.map((t) => `${t.card_id}|${invoiceMonth(cardOf.get(t.card_id!), t.date)}`))
  for (const key of keys) {
    const [cardId, month] = key.split('|')
    const extra = cardCharges(data, cardId, month)
    if (extra === 0) continue
    const row = invoices.find((i) => i.card_id === cardId && i.month === month)
    if (row) row.amount = round2(row.amount + extra)
    else invoices.push({ card_id: cardId, month, amount: round2(extra), paid: false })
  }
  return { ...data, cardInvoices: invoices }
}

/** Parte de uma pessoa numa conta da casa (p1 fica com `share`, p2 com o resto). */
export const houseShare = (share: number, person: string) => (person === 'p1' ? share : 1 - share)

/** Valor que uma pessoa paga numa conta da casa: p1 arredonda e p2 fica com o resto, para as partes somarem o total. */
export function houseAmountOf(bill: HouseBill, amount: number, person: string): number {
  const first = round2(amount * bill.share)
  return person === 'p1' ? first : round2(amount - first)
}

const round2 = (n: number) => Math.round(n * 100) / 100

/** Linha de exibição de uma movimentação prevista: o dia da data é o vencimento. */
export const transactionItem = (t: Transaction): Item => ({
  id: t.id,
  person: t.person,
  kind: t.direction === 'in' ? 'income' : 'expense',
  name: t.description,
  due_day: Number(t.date.slice(8)),
  is_fixed: t.is_fixed,
  category: t.category,
  sort: 0,
})

export interface Summary {
  income: number
  expenses: number
  paid: number
  unpaid: number
  balance: number
  expenseLines: Line[]
  incomeLines: Line[]
}

/** Resumo do mês: movimentações (fora crédito e entradas no vale), faturas dos cartões e parte de cada um na casa. */
export function summarize(data: Data, month: string, filter: Filter): Summary {
  const s: Summary = {
    income: 0,
    expenses: 0,
    paid: 0,
    unpaid: 0,
    balance: 0,
    expenseLines: [],
    incomeLines: [],
  }
  const people = filter === 'all' ? data.people.map((p) => p.id) : [filter]
  const today = todayDate()

  function addExpense(line: Line) {
    s.expenses += line.amount
    if (line.paid) s.paid += line.amount
    else s.unpaid += line.amount
    s.expenseLines.push(line)
  }

  function addIncome(line: Line) {
    s.income += line.amount
    s.incomeLines.push(line)
  }

  // contas previstas viram linha própria; o resto soma por pessoa, sentido e categoria
  const grouped = new Map<string, { person: string; direction: Transaction['direction']; category: string; amount: number }>()
  for (const t of data.transactions) {
    if (!t.date.startsWith(month) || !people.includes(t.person) || !entersEntries(t)) continue
    // vale (VR) não passa pela conta: a entrada fica fora da previsão
    if (t.direction === 'in' && t.method === 'vale') continue
    if (isPlanned(t, today)) {
      const line: Line = { item: transactionItem(t), amount: t.amount, paid: !isPending(t, today), transaction: t.id }
      if (t.direction === 'in') addIncome(line)
      else addExpense(line)
      continue
    }
    const key = `${t.person}|${t.direction}|${t.category}`
    const entry = grouped.get(key) ?? { person: t.person, direction: t.direction, category: t.category, amount: 0 }
    grouped.set(key, { ...entry, amount: round2(entry.amount + t.amount) })
  }
  for (const [key, g] of grouped) {
    const item: Item = {
      id: `mov:${key}`,
      person: g.person,
      kind: g.direction === 'in' ? 'income' : 'expense',
      name: g.category,
      due_day: null,
      is_fixed: false,
      category: g.category,
      sort: 20_000,
    }
    const line: Line = { item, amount: g.amount, paid: true, movement: g.category }
    if (g.direction === 'in') addIncome(line)
    else addExpense(line)
  }

  // faturas: valor lançado + compras no crédito (os dados chegam com withCardCharges)
  for (const card of data.cards) {
    if (!people.includes(card.person)) continue
    const invoice = data.cardInvoices.find((i) => i.card_id === card.id && i.month === month)
    if (!invoice || invoice.amount === 0) continue
    const item: Item = {
      id: `fatura:${card.id}`,
      person: card.person,
      kind: 'expense',
      name: `Fatura ${card.name}`,
      due_day: card.due_day,
      is_fixed: false,
      category: null,
      sort: 5_000 + card.sort,
    }
    addExpense({ item, amount: invoice.amount, paid: invoice.paid, card: card.id })
  }

  // contas da casa: cada pessoa recebe a sua parte como despesa
  const bills = new Map(data.houseBills.map((b) => [b.id, b]))
  for (const h of data.houseAmounts) {
    if (h.month !== month) continue
    const bill = bills.get(h.bill_id)
    if (!bill) continue
    for (const person of people) {
      const pct = houseShare(bill.share, person)
      if (pct <= 0) continue
      const item: Item = {
        id: `casa:${bill.id}:${person}`,
        person,
        kind: 'expense',
        name: pct === 1 ? `${bill.name} (casa)` : `${bill.name} (casa, ${Math.round(pct * 100)}%)`,
        due_day: bill.due_day,
        is_fixed: false,
        category: 'Casa',
        sort: 10_000 + bill.sort,
      }
      addExpense({ item, amount: houseAmountOf(bill, h.amount, person), paid: h.paid, house: bill.id })
    }
  }

  s.income = round2(s.income)
  s.expenses = round2(s.expenses)
  s.paid = round2(s.paid)
  s.unpaid = round2(s.unpaid)
  s.balance = round2(s.income - s.expenses)
  const byDue = (x: Line, y: Line) => (x.item.due_day ?? 99) - (y.item.due_day ?? 99) || x.item.sort - y.item.sort
  s.expenseLines.sort(byDue)
  s.incomeLines.sort((x, y) => y.amount - x.amount)
  return s
}

export function latestBalance(data: Data, person: string) {
  return data.balances.filter((b) => b.person === person).sort((a, b) => b.created_at.localeCompare(a.created_at))[0]
}

/** Dia do mês do 5º dia útil (segunda a sexta; feriados não entram na conta). */
export function fifthBusinessDay(month: string): number {
  const [year, monthNumber] = month.split('-').map(Number)
  let count = 0
  for (let day = 1; ; day++) {
    const weekday = new Date(year, monthNumber - 1, day).getDay()
    if (weekday !== 0 && weekday !== 6) count += 1
    if (count === 5) return day
  }
}

/** Saldo informado + movimentações + renda a cair (sem vale) - o que falta pagar; null sem saldo ou fora do mês atual. */
export function accountBalance(data: Data, month: string, filter: Filter): number | null {
  if (month !== currentMonth()) return null
  const ids = filter === 'all' ? data.people.map((p) => p.id) : [filter]
  let total = 0
  for (const id of ids) {
    const latest = latestBalance(data, id)
    if (!latest) return null
    const s = summarize(data, month, id)
    const pending = s.incomeLines.filter((l) => !l.paid).reduce((t, l) => t + l.amount, 0)
    total += latest.amount + movementsSince(data, id, latest) + pending - s.unpaid
  }
  return round2(total)
}

/** Lançamento que repete todo mês: as movimentações com o mesmo series_id, por data. */
export interface Series {
  id: string
  person: string
  name: string
  direction: Transaction['direction']
  rows: Transaction[]
}

/** Lançamentos que repetem de uma pessoa (salário, faculdade...). */
export function seriesOf(data: Data, person: string): Series[] {
  const map = new Map<string, Transaction[]>()
  for (const t of data.transactions) {
    if (t.person !== person || !t.series_id) continue
    map.set(t.series_id, [...(map.get(t.series_id) ?? []), t])
  }
  return [...map].map(([id, rows]) => {
    const sorted = rows.sort((a, b) => a.date.localeCompare(b.date))
    return { id, person, name: sorted[0].description, direction: sorted[0].direction, rows: sorted }
  })
}

const isThirteenth = (name: string) => /13/.test(name)

const isCashIncome = (s: Series) => s.direction === 'in' && s.rows.every((t) => t.method !== 'vale')

/** Salários de uma pessoa (sem vale e sem 13º). */
export const salarySeries = (data: Data, person: string): Series[] =>
  seriesOf(data, person).filter((s) => isCashIncome(s) && !isThirteenth(s.name) && /^sal[aá]rio/i.test(s.name.trim()))

/** 13º de uma pessoa. */
export const thirteenthSeries = (data: Data, person: string): Series[] =>
  seriesOf(data, person).filter((s) => isCashIncome(s) && isThirteenth(s.name))

export interface AdjustRow {
  transaction: Transaction
  label: string
  before: number
  after: number
}

/** Prévia do reajuste: por % aplica sobre cada mês; por valor troca o salário e corrige o 13º na mesma proporção. */
export function planAdjustment(salary: Series, from: string, mode: 'percent' | 'value', value: number, thirteenth: Series[]): AdjustRow[] {
  const since = (s: Series) => s.rows.filter((t) => t.date.slice(0, 7) >= from)
  const first = since(salary)[0]
  const ratio = mode === 'percent' ? 1 + value / 100 : first && first.amount !== 0 ? value / first.amount : 1
  const rows: AdjustRow[] = since(salary).map((t) => ({
    transaction: t,
    label: 'Salário',
    before: t.amount,
    after: mode === 'value' ? round2(value) : round2(t.amount * ratio),
  }))
  for (const s of thirteenth) {
    rows.push(...since(s).map((t) => ({ transaction: t, label: '13º', before: t.amount, after: round2(t.amount * ratio) })))
  }
  return rows.filter((r) => r.after !== r.before && r.after > 0)
}
