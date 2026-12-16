// Regra da ferramenta editar_movimentacao: aplica só o que mudou sobre a movimentação carregada da API.
import { findCards } from './rules.mjs'

/** Devolve { row } com a movimentação inteira já alterada, pronta para gravar, ou { error } com o motivo de não ter alterado. */
export function editMovement({ data, ctx, resolvePerson, args: a }) {
  const current = data.transactions.find((t) => t.id === a.id)
  if (!current) return { error: 'Movimentação não encontrada.' }

  const patch = {}
  if (a.descricao !== undefined) patch.description = a.descricao.trim()
  if (a.valor !== undefined) patch.amount = Math.round(a.valor * 100) / 100
  if (a.data !== undefined) patch.date = a.data
  if (a.categoria !== undefined) patch.category = a.categoria.trim() || 'Outros'
  if (a.tipo !== undefined) patch.direction = a.tipo === 'entrada' ? 'in' : 'out'
  if (a.fora_da_conta !== undefined) patch.outside_account = a.fora_da_conta
  if (a.pessoa !== undefined) {
    const person = resolvePerson(ctx, a.pessoa)
    if (person == null) return { error: 'Escolha uma pessoa, não "casal".' }
    patch.person = person
  }

  const method = a.forma ?? current.method
  if (a.forma !== undefined) patch.method = a.forma
  if (method !== 'credito') {
    if (a.cartao) return { error: 'Cartão só vale quando a forma é credito.' }
    if (a.forma !== undefined) patch.card_id = null
  } else if (a.cartao) {
    const cards = findCards(data.cards, a.cartao, patch.person ?? current.person)
    if (cards.length === 0) return { error: `Cartão "${a.cartao}" não encontrado para essa pessoa.` }
    patch.card_id = cards[0].id
  }

  if (Object.keys(patch).length === 0) return { error: 'Nada para alterar: informe ao menos um campo além do id.' }
  return { row: { ...current, ...patch }, patch }
}
