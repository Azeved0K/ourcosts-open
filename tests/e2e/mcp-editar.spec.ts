import { expect, test } from '@playwright/test'
import { editMovement } from '../../backend/mcp/editMovement.mjs'

type Row = Record<string, unknown>

/** Cliente do banco de mentira: guarda cada consulta e devolve as linhas combinadas. */
function fakeSupabase(tables: { transactions?: Row[]; cards?: Row[] }) {
  const updates: Row[] = []
  const filters: [string, unknown][] = []
  const from = (table: 'transactions' | 'cards') => {
    let patch: Row | null = null
    const builder = {
      select: () => builder,
      eq: (column: string, value: unknown) => {
        filters.push([`${table}.${column}`, value])
        return builder
      },
      ilike: (column: string, value: unknown) => {
        filters.push([`${table}.${column}~`, value])
        return builder
      },
      update: (next: Row) => {
        patch = next
        updates.push(next)
        return builder
      },
      // imita o query builder do Supabase, que é aguardado com await
      // oxlint-disable-next-line unicorn/no-thenable
      then: (resolve: (value: { data: Row[]; error: null }) => void) =>
        resolve({
          data: patch
            ? [
                {
                  description: 'Posto',
                  amount: 80,
                  direction: 'out',
                  method: 'credito',
                  category: 'Combustível',
                  date: '2026-11-03',
                  ...patch,
                },
              ]
            : (tables[table] ?? []),
          error: null,
        }),
    }
    return builder
  }
  return { client: { from }, updates, filters }
}

const ctx = {
  me: { id: 'p1' },
  people: [
    { id: 'p1', name: 'Bruno' },
    { id: 'p2', name: 'Ana' },
  ],
}
const resolvePerson = (_ctx: unknown, name: string) => (name === 'casal' ? null : name === 'Ana' ? 'p2' : 'p1')
const existing = { transactions: [{ id: 'tx-1', person: 'p1', method: 'pix' }], cards: [{ id: 'card-itaú', name: 'Itaú' }] }

const edit = (supabase: unknown, args: Row) =>
  editMovement({ supabase, ctx, resolvePerson, args: { id: 'tx-1', ...args } }) as Promise<{ row?: Row; error?: string }>

test('editar: muda só os campos informados', async () => {
  const { client, updates } = fakeSupabase(existing)
  const result = await edit(client, { descricao: '  POSTO CENTRAL ', valor: 80.004 })
  expect(result.error).toBeUndefined()
  expect(updates).toEqual([{ description: 'POSTO CENTRAL', amount: 80 }])

  await edit(client, { fora_da_conta: true })
  expect(updates[1]).toEqual({ outside_account: true })
})

test('editar: passar para crédito grava o card_id e sair do crédito limpa o cartão', async () => {
  const toCredit = fakeSupabase(existing)
  await edit(toCredit.client, { forma: 'credito', cartao: 'itaú' })
  expect(toCredit.updates).toEqual([{ method: 'credito', card_id: 'card-itaú' }])
  expect(toCredit.filters).toContainEqual(['cards.person', 'p1'])
  expect(toCredit.filters).toContainEqual(['cards.name~', '%itaú%'])

  const fromCredit = fakeSupabase({ ...existing, transactions: [{ id: 'tx-1', person: 'p1', method: 'credito' }] })
  await edit(fromCredit.client, { forma: 'pix' })
  expect(fromCredit.updates).toEqual([{ method: 'pix', card_id: null }])
})

test('editar: recusa cartão fora do crédito, cartão inexistente e "casal"', async () => {
  expect((await edit(fakeSupabase(existing).client, { cartao: 'Itaú' })).error).toContain('Cartão só vale')
  expect((await edit(fakeSupabase({ ...existing, cards: [] }).client, { forma: 'credito', cartao: 'Nubank' })).error).toContain(
    'não encontrado',
  )
  expect((await edit(fakeSupabase(existing).client, { pessoa: 'casal' })).error).toContain('não "casal"')
})

test('editar: sem campo para mudar ou com id desconhecido não grava nada', async () => {
  const noChange = fakeSupabase(existing)
  expect((await edit(noChange.client, {})).error).toContain('Nada para alterar')
  expect(noChange.updates).toEqual([])

  const missing = fakeSupabase({ transactions: [] })
  expect((await edit(missing.client, { descricao: 'x' })).error).toBe('Movimentação não encontrada.')
  expect(missing.updates).toEqual([])
})
