// Contas da aba Casa pelo MCP: acha a conta pelo nome e monta a linha de house_amounts do mês.

const plain = (text) =>
  text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim()

/** Conta cujo nome bate com `name` (igual vence parcial, sem acento e sem caixa); erro claro quando não acha ou acha várias. */
export function findHouseBill(bills, name) {
  const wanted = plain(name)
  const exact = bills.filter((b) => plain(b.name) === wanted)
  if (exact.length === 1) return { bill: exact[0] }
  const partial = bills.filter((b) => plain(b.name).includes(wanted))
  if (partial.length === 1) return { bill: partial[0] }
  if (partial.length > 1) return { error: `Mais de uma conta da casa: ${partial.map((b) => b.name).join(', ')}` }
  return { error: `Conta da casa "${name}" não encontrada. Contas: ${bills.map((b) => b.name).join(', ') || 'nenhuma'}.` }
}

/** Linha do mês com o valor total e se foi paga; o que não vier fica como estava. */
export function houseAmountRow(billId, month, { valor, paga }, previous) {
  if (valor == null && paga == null) return { error: 'Informe o valor ou se a conta foi paga.' }
  const amount = valor ?? previous?.amount
  if (amount == null) return { error: 'Essa conta ainda não tem valor neste mês: informe o valor.' }
  return { row: { bill_id: billId, month, amount: Math.round(Number(amount) * 100) / 100, paid: paga ?? previous?.paid ?? false } }
}
