import { houseShare, SETTLE_PREFIX, type Filter } from './lib'
import type { Data, Transaction } from './types'

/** ok abaixo de 80% do teto, alerta de 80% a 100%, estourado acima de 100%. */
export type BudgetState = 'ok' | 'alert' | 'over'

export interface BudgetStatus {
  category: string
  amount: number
  spent: number
  ratio: number
  state: BudgetState
}

/** Categoria onde entram as contas da aba Casa. */
export const HOUSE_CATEGORY = 'Casa'

/** Saída que conta como gasto: conta prevista também compromete, e o acerto da casa só repassa o que já foi gasto. */
const isSpend = (t: Transaction, month: string, filter: Filter) =>
  t.direction === 'out' &&
  t.date.startsWith(month) &&
  !t.description.startsWith(SETTLE_PREFIX) &&
  (filter === 'all' || t.person === filter)

/** Gasto do mês por categoria em centavos, pago ou não; Casa soma as contas da aba Casa (total no casal, a parte da pessoa com filtro). */
export function spentByCategory(data: Data, month: string, filter: Filter = 'all'): Map<string, number> {
  const cents = new Map<string, number>()
  const add = (category: string, amount: number) => cents.set(category, (cents.get(category) ?? 0) + Math.round(amount * 100))

  for (const t of data.transactions) if (isSpend(t, month, filter)) add(t.category, t.amount)
  for (const h of data.houseAmounts) {
    if (h.month !== month) continue
    const bill = data.houseBills.find((b) => b.id === h.bill_id)
    if (bill) add(HOUSE_CATEGORY, filter === 'all' ? h.amount : h.amount * houseShare(bill.share, filter))
  }
  return cents
}

/** Gasto do casal em cada categoria com teto no mês. */
export function budgetStatus(data: Data, month: string): BudgetStatus[] {
  const spentCents = spentByCategory(data, month)

  return data.budgets
    .map((b) => {
      const spent = spentCents.get(b.category) ?? 0
      const limit = Math.round(b.amount * 100)
      // em centavos inteiros para 80,00 de 100,00 cair em alerta sem erro de arredondamento
      const state: BudgetState = spent > limit ? 'over' : spent * 100 >= limit * 80 ? 'alert' : 'ok'
      return { category: b.category, amount: b.amount, spent: spent / 100, ratio: limit > 0 ? spent / limit : 0, state }
    })
    .sort((x, y) => x.category.localeCompare(y.category, 'pt-BR'))
}
