import { expect, test } from '@playwright/test'
import { editMovement } from '../../backend/mcp/editMovement.mjs'

type Row = Record<string, unknown>

const movement = {
  id: 'tx-1',
  person: 'p1',
  date: '2026-11-03',
  description: 'Posto',
  amount: 80,
  direction: 'out',
  method: 'pix',
  card_id: null,
  category: 'Combustível',
  paid: true,
}
const cards = [
  { id: 'card-itau', person: 'p1', name: 'Itaú' },
  { id: 'card-ana', person: 'p2', name: 'Itaú Ana' },
]
const data = (overrides: Row = {}, cardList = cards) => ({ transactions: [{ ...movement, ...overrides }], cards: cardList })

const ctx = {
  me: { id: 'p1' },
  people: [
    { id: 'p1', name: 'Bruno' },
    { id: 'p2', name: 'Ana' },
  ],
}
const resolvePerson = (_ctx: unknown, name: string) => (name === 'casal' ? null : name === 'Ana' ? 'p2' : 'p1')

const edit = (source: Row, args: Row) =>
  editMovement({ data: source, ctx, resolvePerson, args: { id: 'tx-1', ...args } }) as { row?: Row; patch?: Row; error?: string }

test('editar: muda só os campos informados e devolve a movimentação inteira', () => {
  const result = edit(data(), { descricao: '  POSTO CENTRAL ', valor: 80.004 })
  expect(result.error).toBeUndefined()
  expect(result.patch).toEqual({ description: 'POSTO CENTRAL', amount: 80 })
  expect(result.row).toEqual({ ...movement, description: 'POSTO CENTRAL', amount: 80 })

  expect(edit(data(), { fora_da_conta: true }).patch).toEqual({ outside_account: true })
})

test('editar: passar para crédito acha o cartão da pessoa, sem acento, e sair do crédito limpa o cartão', () => {
  expect(edit(data(), { forma: 'credito', cartao: 'itau' }).patch).toEqual({ method: 'credito', card_id: 'card-itau' })
  // o cartão é procurado entre os do dono da movimentação
  expect(edit(data(), { forma: 'credito', cartao: 'itaú', pessoa: 'Ana' }).patch).toEqual({
    person: 'p2',
    method: 'credito',
    card_id: 'card-ana',
  })
  expect(edit(data({ method: 'credito', card_id: 'card-itau' }), { forma: 'pix' }).patch).toEqual({ method: 'pix', card_id: null })
})

test('editar: recusa cartão fora do crédito, cartão inexistente e "casal"', () => {
  expect(edit(data(), { cartao: 'Itaú' }).error).toContain('Cartão só vale')
  expect(edit(data({}, []), { forma: 'credito', cartao: 'Nubank' }).error).toContain('não encontrado')
  expect(edit(data(), { pessoa: 'casal' }).error).toContain('não "casal"')
})

test('editar: sem campo para mudar ou com id desconhecido não devolve nada para gravar', () => {
  const noChange = edit(data(), {})
  expect(noChange.error).toContain('Nada para alterar')
  expect(noChange.row).toBeUndefined()

  const missing = editMovement({ data: { transactions: [], cards }, ctx, resolvePerson, args: { id: 'tx-1', descricao: 'x' } })
  expect(missing).toEqual({ error: 'Movimentação não encontrada.' })
})
