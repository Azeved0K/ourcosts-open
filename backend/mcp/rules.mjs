// Regras do MCP calculadas sobre os dados que o backend devolve (GET /api/data); sem acesso a banco, então dá para testar.

export const today = () => new Date().toLocaleDateString('sv-SE')
export const thisMonth = () => today().slice(0, 7)
export const addMonths = (m, n) => {
  const [y, mo] = m.split('-').map(Number)
  const total = y * 12 + (mo - 1) + n
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}`
}
/** Data no mês com o dia pedido, limitado ao último dia do mês. */
export const withDay = (m, day) => {
  const last = new Date(Number(m.slice(0, 4)), Number(m.slice(5)), 0).getDate()
  return `${m}-${String(Math.min(day, last)).padStart(2, '0')}`
}
/** Mês da fatura em que cai uma compra no crédito (mesma regra do app). */
export const invoiceMonth = (card, date) => {
  const month = date.slice(0, 7)
  if (!card || card.closing_day == null || card.due_day == null) return month
  const closes = Number(date.slice(8)) <= card.closing_day ? month : addMonths(month, 1)
  return card.due_day > card.closing_day ? closes : addMonths(closes, 1)
}
/** Ainda não aconteceu: conta não paga, ou renda com data depois de hoje. */
export const isPending = (t) => (t.direction === 'in' ? t.date > today() : !t.paid)
export const plain = (text) =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim()

const inMonth = (t, month) => t.date.slice(0, 7) === month
const round = (value) => Math.round(value * 100) / 100

/** Cartões cujo nome contém `name` (sem acento e sem caixa); com `person`, só os dessa pessoa. */
export function findCards(cards, name, person = null) {
  const wanted = plain(name)
  return cards.filter((c) => (person == null || c.person === person) && plain(c.name).includes(wanted))
}

/** Movimentações do mês de uma pessoa (ou do casal com person nulo), da mais nova para a mais antiga; no mesmo dia, a registrada por último primeiro. */
export function monthMovements(data, person, month) {
  return data.transactions
    .filter((t) => inMonth(t, month) && (person == null || t.person === person))
    .sort((a, b) => b.date.localeCompare(a.date) || (b.created_at ?? '').localeCompare(a.created_at ?? ''))
}

/** Contas do mês de uma pessoa ou do casal: movimentações previstas (repetem, fixas ou pendentes), faturas e parte na casa. */
export function monthBills(data, person, month) {
  const out = []
  for (const t of monthMovements(data, person, month)) {
    // crédito entra pela fatura; entrada no vale não passa pela conta
    if (t.method === 'credito' || (t.direction === 'in' && t.method === 'vale')) continue
    if (!t.series_id && !t.is_fixed && !isPending(t)) continue
    out.push({
      kind: t.direction === 'in' ? 'income' : 'expense',
      ref: { transaction_id: t.id },
      name: t.description,
      due: Number(t.date.slice(8)),
      amount: t.amount,
      paid: !isPending(t),
    })
  }

  for (const card of data.cards.filter((c) => person == null || c.person === person)) {
    const invoice = data.cardInvoices.find((i) => i.card_id === card.id && i.month === month)
    const charges = data.transactions
      .filter((t) => t.method === 'credito' && t.card_id === card.id && invoiceMonth(card, t.date) === month)
      .reduce((sum, t) => sum + (t.direction === 'in' ? -1 : 1) * t.amount, 0)
    const amount = round((invoice?.amount ?? 0) + charges)
    if (amount === 0) continue
    out.push({
      kind: 'expense',
      ref: { card_id: card.id },
      name: `Fatura ${card.name}`,
      due: card.due_day,
      amount,
      paid: invoice?.paid ?? false,
    })
  }

  for (const h of data.houseAmounts.filter((x) => x.month === month)) {
    const bill = data.houseBills.find((b) => b.id === h.bill_id)
    if (!bill) continue
    const share = person == null ? 1 : person === 'p1' ? bill.share : 1 - bill.share
    if (share <= 0) continue
    // p2 fica com o resto do arredondamento, para as partes somarem o total (mesma regra do app)
    const first = round(h.amount * bill.share)
    out.push({
      kind: 'expense',
      ref: { bill_id: bill.id },
      name: `${bill.name} (casa)`,
      due: bill.due_day,
      amount: person == null ? h.amount : person === 'p1' ? first : round(h.amount - first),
      paid: h.paid,
    })
  }
  return out.sort((x, y) => (x.due ?? 99) - (y.due ?? 99))
}

/** Mudança que marca a conta como paga, no formato de POST /api/data. */
export function payBillOp(data, bill, month) {
  if (bill.ref.transaction_id) {
    const t = data.transactions.find((x) => x.id === bill.ref.transaction_id)
    // pagar agora: entra no saldo em conta a partir deste momento
    return { type: 'upsertTransactions', transactions: [{ ...t, paid: true, created_at: new Date().toISOString() }] }
  }
  if (bill.ref.card_id) {
    const invoice = data.cardInvoices.find((i) => i.card_id === bill.ref.card_id && i.month === month)
    return { type: 'upsertCardInvoices', invoices: [{ card_id: bill.ref.card_id, month, amount: invoice?.amount ?? 0, paid: true }] }
  }
  const amount = data.houseAmounts.find((h) => h.bill_id === bill.ref.bill_id && h.month === month)
  return { type: 'upsertHouseAmounts', amounts: [{ ...amount, paid: true }] }
}

/** Linhas de uma movimentação nova; com `repeat` > 1, uma por mês ligadas pelo mesmo series_id (as próximas saídas ficam pendentes). */
export function newMovementRows(base, { repeat = 1, pending = false } = {}) {
  const seriesId = repeat > 1 ? crypto.randomUUID() : null
  const createdAt = new Date().toISOString()
  return Array.from({ length: repeat }, (_, i) => ({
    ...base,
    id: crypto.randomUUID(),
    date: withDay(addMonths(base.date.slice(0, 7), i), Number(base.date.slice(8))),
    paid: i === 0 ? !pending : base.direction === 'in',
    series_id: seriesId,
    installment_no: null,
    installment_total: null,
    created_at: createdAt,
  }))
}
