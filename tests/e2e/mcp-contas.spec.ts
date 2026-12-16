import { expect, test } from '@playwright/test'
import { findCards, monthBills, monthMovements, newMovementRows, payBillOp } from '../../backend/mcp/rules.mjs'

type Row = Record<string, unknown>

const tx = (id: string, fields: Row) => ({
  id,
  person: 'p1',
  date: '2026-11-10',
  description: id,
  amount: 100,
  direction: 'out',
  method: 'pix',
  card_id: null,
  category: 'Outros',
  paid: true,
  series_id: null,
  is_fixed: false,
  ...fields,
})

const data = {
  people: [],
  cards: [
    { id: 'itau', person: 'p1', name: 'Itaú', closing_day: 5, due_day: 12 },
    { id: 'nubank-ana', person: 'p2', name: 'Nubank', closing_day: 1, due_day: 8 },
  ],
  cardInvoices: [{ card_id: 'itau', month: '2026-11', amount: 50, paid: false }],
  houseBills: [{ id: 'aluguel', name: 'Aluguel', due_day: 5, share: 0.6 }],
  houseAmounts: [{ bill_id: 'aluguel', month: '2026-11', amount: 1000, paid: false }],
  transactions: [
    tx('faculdade', { date: '2026-11-15', paid: false, is_fixed: true }),
    tx('mercado', { date: '2026-11-03' }),
    // compra no crédito depois do fechamento de outubro: entra na fatura de novembro
    tx('loja', { date: '2026-10-20', method: 'credito', card_id: 'itau', amount: 30 }),
    tx('salario-ana', { person: 'p2', direction: 'in', date: '2026-11-05', series_id: 'serie-1' }),
    tx('outro-mes', { date: '2026-12-01', paid: false, is_fixed: true }),
  ],
}

test('contas do mês: pendentes, fatura com compras no crédito e parte da casa', () => {
  const bills = monthBills(data, 'p1', '2026-11')
  expect(bills.map((b: Row) => [b.name, b.amount, b.paid])).toEqual([
    ['Aluguel (casa)', 600, false],
    ['Fatura Itaú', 80, false],
    ['faculdade', 100, false],
  ])
  // o casal vê a casa inteira e a renda que repete
  const couple = monthBills(data, null, '2026-11')
  expect(couple.find((b: Row) => b.name === 'Aluguel (casa)')?.amount).toBe(1000)
  expect(couple.find((b: Row) => b.name === 'salario-ana')?.kind).toBe('income')
})

test('movimentações do mês filtram pessoa e mês, da mais nova para a mais antiga', () => {
  expect(monthMovements(data, 'p1', '2026-11').map((t: Row) => t.id)).toEqual(['faculdade', 'mercado'])
  expect(monthMovements(data, null, '2026-11')).toHaveLength(3)
})

test('marcar como paga monta a mudança certa para cada tipo de conta', () => {
  const bills = monthBills(data, 'p1', '2026-11')
  const byName = (name: string) => bills.find((b: Row) => b.name === name)

  const movement = payBillOp(data, byName('faculdade'), '2026-11')
  expect(movement.type).toBe('upsertTransactions')
  expect(movement.transactions[0]).toMatchObject({ id: 'faculdade', paid: true, is_fixed: true, amount: 100 })

  expect(payBillOp(data, byName('Fatura Itaú'), '2026-11')).toEqual({
    type: 'upsertCardInvoices',
    invoices: [{ card_id: 'itau', month: '2026-11', amount: 50, paid: true }],
  })
  expect(payBillOp(data, byName('Aluguel (casa)'), '2026-11')).toEqual({
    type: 'upsertHouseAmounts',
    amounts: [{ bill_id: 'aluguel', month: '2026-11', amount: 1000, paid: true }],
  })
})

test('movimentação nova gera linhas completas e, repetindo, uma por mês com as próximas pendentes', () => {
  const base = { person: 'p1', date: '2026-01-31', description: 'Faculdade', amount: 900, direction: 'out', method: 'pix' }
  const rows = newMovementRows(base, { repeat: 3 })
  expect(rows.map((r: Row) => [r.date, r.paid])).toEqual([
    ['2026-01-31', true],
    ['2026-02-28', false],
    ['2026-03-31', false],
  ])
  expect(new Set(rows.map((r: Row) => r.series_id)).size).toBe(1)
  expect(rows[0]).toMatchObject({ installment_no: null, installment_total: null })
  expect(rows[0].id).toMatch(/^[0-9a-f-]{36}$/)
  expect(newMovementRows(base)[0].series_id).toBeNull()
})

test('cartão pelo nome ignora acento e caixa e respeita o dono', () => {
  expect(findCards(data.cards, 'ITAU').map((c: Row) => c.id)).toEqual(['itau'])
  expect(findCards(data.cards, 'nubank', 'p1')).toEqual([])
})

test('as mudanças que o MCP monta passam na validação da API', async () => {
  const { opsRequestSchema } = await import('../../backend/src/application/ops')
  const { editMovement } = await import('../../backend/mcp/editMovement.mjs')
  const { balanceRow } = await import('../../backend/mcp/balanceRow.mjs')
  const uuid = () => crypto.randomUUID()
  const [cardId, billId] = [uuid(), uuid()]
  const base = {
    person: 'p1',
    date: '2026-11-10',
    description: 'Mercado',
    amount: 45.9,
    direction: 'out',
    method: 'credito',
    card_id: cardId,
    category: 'Mercado',
    is_fixed: false,
    outside_account: false,
  }
  const rows = newMovementRows(base, { repeat: 2 })
  const real = {
    people: [{ id: 'p1', emails: ['a@exemplo.com'], name: 'Bruno' }],
    cards: [{ id: cardId, person: 'p1', name: 'Itaú', style: 'black', closing_day: 5, due_day: 12, credit_limit: null, sort: 0 }],
    cardInvoices: [],
    houseBills: [{ id: billId, name: 'Aluguel', due_day: 5, share: 0.5, sort: 0 }],
    houseAmounts: [{ bill_id: billId, month: '2026-11', amount: 1000, paid: false }],
    transactions: [{ ...rows[0], method: 'pix', card_id: null, paid: false, is_fixed: true }],
  }
  const edited = editMovement({
    data: real,
    ctx: { me: { id: 'p1' }, people: real.people },
    resolvePerson: () => 'p1',
    args: { id: rows[0].id, valor: 50 },
  })
  const ops = [
    { type: 'upsertTransactions', transactions: rows },
    { type: 'upsertTransactions', transactions: [edited.row] },
    { type: 'deleteTransaction', id: rows[1].id },
    { type: 'addBalance', balance: { id: uuid(), created_at: new Date().toISOString(), ...balanceRow('p1', 130.03, 'vr') } },
    ...monthBills(real, 'p1', '2026-11').map((bill: Row) => payBillOp(real, bill, '2026-11')),
  ]
  const result = opsRequestSchema.safeParse({ ops })
  expect(result.error?.issues ?? []).toEqual([])
  expect(ops.length).toBeGreaterThanOrEqual(6)
})
