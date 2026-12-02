// Regra da ferramenta editar_movimentacao: monta só o que mudou e grava. Recebe o cliente do banco para poder ser testada sem ele.

function check(res) {
  if (res.error) throw new Error(res.error.message)
  return res.data
}

/** Devolve { row } com a movimentação já alterada, ou { error } com o motivo de não ter alterado. */
export async function editMovement({ supabase, ctx, resolvePerson, args: a }) {
  const found = check(await supabase.from('transactions').select('id,person,method').eq('id', a.id))
  if (found.length === 0) return { error: 'Movimentação não encontrada.' }
  const [current] = found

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
    const owner = patch.person ?? current.person
    const cards = check(await supabase.from('cards').select('id,name').eq('person', owner).ilike('name', `%${a.cartao}%`))
    if (cards.length === 0) return { error: `Cartão "${a.cartao}" não encontrado para essa pessoa.` }
    patch.card_id = cards[0].id
  }

  if (Object.keys(patch).length === 0) return { error: 'Nada para alterar: informe ao menos um campo além do id.' }
  const rows = check(
    await supabase.from('transactions').update(patch).eq('id', a.id).select('description,amount,direction,method,category,date'),
  )
  if (rows.length === 0) return { error: 'Não consegui alterar: sem permissão para essa movimentação.' }
  return { row: rows[0] }
}
