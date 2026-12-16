// Dados de exemplo do modo demonstração: um casal fictício, de novembro a abril.
import { fifthBusinessDay, withDay } from '../../domain/lib'
import type { Balance, Card, CardInvoice, HouseAmount, HouseBill, Kind, Transaction } from '../../domain/types'

const MONTHS = ['2026-11', '2026-12', '2027-01', '2027-02', '2027-03', '2027-04']

interface Row {
  person: 'p1' | 'p2'
  kind: Kind
  name: string
  due?: number
  voucher?: boolean
  paidNov?: boolean
  v: (number | null)[] // novembro a abril
}

const _ = null
const rows: Row[] = [
  // p1
  { person: 'p1', kind: 'expense', name: 'Tênis (5x)', due: 4, v: [_, 64.9, 64.9, 64.9, 64.9, 64.9] },
  { person: 'p1', kind: 'expense', name: 'Consórcio Carro', due: 5, paidNov: true, v: [480, 490, 490, 490, 490, 490] },
  { person: 'p1', kind: 'expense', name: 'Financiamento 1', due: 5, paidNov: true, v: [290, 285.5, 285.5, 285.5, 285.5, 285.5] },
  { person: 'p1', kind: 'expense', name: 'Fatura cartão Renner', due: 5, paidNov: true, v: [760, 640.5, 480.3, 390, 350, 350] },
  { person: 'p1', kind: 'expense', name: 'Conserto do carro (à vista)', due: 6, paidNov: true, v: [300, _, _, _, _, _] },
  {
    person: 'p1',
    kind: 'expense',
    name: 'Conserto do carro (2x 150 PicPay, reservado no cofrinho)',
    due: 10,
    paidNov: true,
    v: [300, _, _, _, _, _],
  },
  { person: 'p1', kind: 'expense', name: 'Barbeiro', due: 6, paidNov: true, v: [50, 50, _, _, _, _] },
  { person: 'p1', kind: 'expense', name: 'Lanche da academia', due: 6, paidNov: true, v: [30, _, _, _, _, _] },
  { person: 'p1', kind: 'expense', name: 'Presente de aniversário', due: 6, paidNov: true, v: [80, _, _, _, _, _] },
  { person: 'p1', kind: 'expense', name: 'Financiamento 2', due: 8, paidNov: true, v: [240, 240, 240, _, _, _] },
  { person: 'p1', kind: 'expense', name: 'Fatura cartão Itaú', due: 8, paidNov: true, v: [1050.3, 900, 640, 420, 280, 180] },
  { person: 'p1', kind: 'expense', name: 'Juros do cartão de loja', due: 8, paidNov: true, v: [12.4, _, _, _, _, _] },
  { person: 'p1', kind: 'expense', name: 'Faculdade', due: 9, paidNov: true, v: [359.9, 379.9, 379.9, 379.9, 379.9, 379.9] },
  { person: 'p1', kind: 'expense', name: 'Fone de ouvido (5x)', due: 13, v: [39.9, 39.9, 39.9, 39.9, 39.9, _] },
  { person: 'p1', kind: 'expense', name: 'Som do carro (2x, cartão Renner)', due: 5, v: [_, 85, 85, _, _, _] },
  { person: 'p1', kind: 'expense', name: 'Móveis da casa (1ª parcela)', paidNov: true, v: [450, _, _, _, _, _] },
  { person: 'p1', kind: 'expense', name: 'Móveis da casa (2ª parcela, parte de 200)', v: [_, 200, _, _, _, _] },
  { person: 'p1', kind: 'expense', name: 'Curso online (12x)', due: 15, v: [59.9, 59.9, 59.9, 59.9, 59.9, 59.9] },
  { person: 'p1', kind: 'income', name: 'Salário', v: [4400, 3600, 3600, 3600, 3600, 3600] },
  { person: 'p1', kind: 'income', name: 'Vale alimentação', voucher: true, v: [280, 750, 750, 750, 750, 750] },
  { person: 'p1', kind: 'income', name: 'Venda de usados (móveis)', v: [450, _, _, _, _, _] },
  // p2
  { person: 'p2', kind: 'expense', name: 'Faculdade', due: 15, v: [_, 260, 260, 260, 260, 260] },
  { person: 'p2', kind: 'expense', name: 'Fatura', due: 11, v: [_, 860, 400, 150, _, _] },
  { person: 'p2', kind: 'expense', name: 'Móveis da casa (2ª parcela, parte de 250)', v: [_, 250, _, _, _, _] },
  { person: 'p2', kind: 'income', name: 'Salário', v: [_, 2800, 2800, 2800, 2800, 2800] },
  { person: 'p2', kind: 'income', name: 'Comissão', v: [_, 350, 350, 350, 350, 350] },
  { person: 'p2', kind: 'income', name: '13º salário', v: [_, 2800, _, _, _, _] },
  { person: 'p2', kind: 'income', name: 'Vale refeição', voucher: true, v: [_, 700, 700, 700, 700, 700] },
]

// Contas da casa com o valor total, divididas 50/50.
const house: { name: string; due?: number; v: (number | null)[] }[] = [
  // dezembro paga o proporcional de novembro: metade do mês
  { name: 'Aluguel', due: 5, v: [_, 600, 1200, 1200, 1200, 1200] },
  { name: 'Condomínio (água e gás incl.)', v: [_, 210, 210, 210, 210, 210] },
  { name: 'Internet', v: [_, _, _, _, 100, 100] },
  { name: 'Luz', v: [_, _, _, _, _, _] },
]

/** Despesas que costumam ser fixas, pelo nome. */
const isFixedName = (name: string) => /faculdade|cons[oó]rcio|financiamento|curso/i.test(name)

/** Categoria pelo nome. */
function categoryOf(row: Row): string {
  if (row.kind === 'income') return 'Renda'
  if (/faculdade|curso/i.test(row.name)) return 'Educação'
  if (/cons[oó]rcio|financiamento|empr[eé]stimo/i.test(row.name)) return 'Financiamentos'
  return 'Outros'
}

/** Vencimento: o dia informado; salário sem dia cai no 5º dia útil; despesa sem dia vence no fim do mês; outra renda, dia 1. */
function dateOf(row: Row, month: string): string {
  if (row.due) return withDay(month, row.due)
  if (row.kind === 'income' && !row.voucher && /^sal[aá]rio/i.test(row.name)) return withDay(month, fifthBusinessDay(month))
  return withDay(month, row.kind === 'expense' ? 31 : 1)
}

/** Cartões de exemplo e a linha que guarda a fatura de cada um. */
const CARDS: { card: Omit<Card, 'id'>; invoiceRow: string | null }[] = [
  {
    card: { person: 'p1', name: 'Itaú', style: 'lime', closing_day: null, due_day: 8, credit_limit: null, sort: 0 },
    invoiceRow: 'Fatura cartão Itaú',
  },
  {
    card: { person: 'p1', name: 'Renner', style: 'forest', closing_day: null, due_day: 5, credit_limit: null, sort: 1 },
    invoiceRow: 'Fatura cartão Renner',
  },
  {
    card: { person: 'p1', name: 'PicPay', style: 'graphite', closing_day: null, due_day: null, credit_limit: null, sort: 2 },
    invoiceRow: null,
  },
  {
    card: { person: 'p2', name: 'Nubank', style: 'purple', closing_day: null, due_day: 11, credit_limit: null, sort: 3 },
    invoiceRow: 'Fatura',
  },
]

export function buildSeed(): {
  transactions: Transaction[]
  cards: Card[]
  cardInvoices: CardInvoice[]
  balances: Balance[]
  houseBills: HouseBill[]
  houseAmounts: HouseAmount[]
} {
  const today = new Date().toLocaleDateString('sv-SE')
  const cards: Card[] = []
  const cardInvoices: CardInvoice[] = []
  CARDS.forEach(({ card, invoiceRow }) => {
    const id = crypto.randomUUID()
    cards.push({ ...card, id })
    const row = rows.find((r) => r.person === card.person && r.name === invoiceRow)
    row?.v.forEach((amount, m) => {
      if (amount != null) cardInvoices.push({ card_id: id, month: MONTHS[m], amount, paid: m === 0 && !!row.paidNov })
    })
  })
  const invoiceRows = new Set(CARDS.map((c) => c.invoiceRow))

  const transactions: Transaction[] = []
  rows.forEach((r) => {
    if (invoiceRows.has(r.name)) return
    const seriesId = crypto.randomUUID()
    r.v.forEach((amount, m) => {
      if (amount == null) return
      const date = dateOf(r, MONTHS[m])
      transactions.push({
        id: crypto.randomUUID(),
        person: r.person,
        date,
        description: r.name,
        amount,
        direction: r.kind === 'income' ? 'in' : 'out',
        method: r.voucher ? 'vale' : r.kind === 'income' ? 'pix' : 'debito',
        card_id: null,
        category: categoryOf(r),
        installment_no: null,
        installment_total: null,
        // antigo: o saldo informado já inclui o que estava pago
        created_at: '2000-01-01T00:00:00Z',
        paid: r.kind === 'income' ? date <= today : m === 0 && !!r.paidNov,
        series_id: seriesId,
        is_fixed: r.kind === 'expense' && isFixedName(r.name),
      })
    })
  })
  const balances: Balance[] = [{ id: crypto.randomUUID(), person: 'p1', amount: 580.4, created_at: '2026-11-11T12:00:00Z' }]
  const houseBills: HouseBill[] = []
  const houseAmounts: HouseAmount[] = []
  house.forEach((h, i) => {
    const id = crypto.randomUUID()
    houseBills.push({ id, name: h.name, due_day: h.due ?? null, share: 0.5, sort: i })
    h.v.forEach((amount, m) => {
      if (amount != null) houseAmounts.push({ bill_id: id, month: MONTHS[m], amount, paid: false })
    })
  })
  return { transactions, cards, cardInvoices, balances, houseBills, houseAmounts }
}
