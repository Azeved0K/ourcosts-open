import { budgetStatus, spentByCategory } from './budgets'
import { addMonths, currentMonth, money, monthName, summarize, type Filter } from './lib'
import type { BudgetStatus } from './budgets'
import type { Data } from './types'

export interface CategoryGrowth {
  category: string
  previous: number
  current: number
  growth: number
}

export interface PersonContribution {
  person: string
  name: string
  amount: number
}

export interface MonthReview {
  /** mês fechado ('YYYY-MM') */
  month: string
  income: number
  expenses: number
  result: number
  /** categorias que mais cresceram contra o mês anterior, só crescimento positivo */
  grown: CategoryGrowth[]
  /** tetos do casal estourados no mês */
  overBudgets: BudgetStatus[]
  /** aportes menos retiradas nas metas do casal no mês */
  goalsTotal: number
  goalsByPerson: PersonContribution[]
}

const TOP_GROWTH = 3

const toCents = (n: number) => Math.round(n * 100)

/** O selecionado se já passou; no mês atual (ou futuro), o anterior ao atual. */
export function closedMonth(selected: string, current = currentMonth()): string {
  return selected < current ? selected : addMonths(current, -1)
}

function categoryGrowth(data: Data, month: string, filter: Filter): CategoryGrowth[] {
  const current = spentByCategory(data, month, filter)
  const previous = spentByCategory(data, addMonths(month, -1), filter)
  return [...current]
    .map(([category, cents]) => {
      const before = previous.get(category) ?? 0
      return { category, previous: before / 100, current: cents / 100, growth: (cents - before) / 100 }
    })
    .filter((c) => c.growth > 0)
    .sort((a, b) => b.growth - a.growth || a.category.localeCompare(b.category, 'pt-BR'))
    .slice(0, TOP_GROWTH)
}

function goalContributions(data: Data, month: string): { total: number; byPerson: PersonContribution[] } {
  const inMonth = data.goalContributions.filter((c) => c.date.startsWith(month))
  const byPerson = data.people.map((p) => ({
    person: p.id,
    name: p.name,
    amount: inMonth.filter((c) => c.person === p.id).reduce((sum, c) => sum + toCents(c.amount), 0) / 100,
  }))
  return { total: inMonth.reduce((sum, c) => sum + toCents(c.amount), 0) / 100, byPerson }
}

/** Fechamento do mês: entradas e saídas da pessoa (ou do casal); metas e tetos são sempre do casal. */
export function monthReview(data: Data, selected: string, filter: Filter, current = currentMonth()): MonthReview {
  const month = closedMonth(selected, current)
  const summary = summarize(data, month, filter)
  const goals = goalContributions(data, month)
  return {
    month,
    income: summary.income,
    expenses: summary.expenses,
    result: summary.balance,
    grown: categoryGrowth(data, month, filter),
    overBudgets: budgetStatus(data, month).filter((b) => b.state === 'over'),
    goalsTotal: goals.total,
    goalsByPerson: goals.byPerson,
  }
}

/** Pergunta pronta para o assistente com os números principais do fechamento. */
export function reviewQuestion(review: MonthReview, whose: string): string {
  const label = `${monthName(review.month).toLowerCase()} de ${review.month.slice(0, 4)}`
  const parts = [`entrou ${money(review.income)}, saiu ${money(review.expenses)} e o resultado foi ${money(review.result)}`]
  if (review.grown.length > 0) {
    parts.push(`as categorias que mais cresceram foram ${review.grown.map((c) => `${c.category} (+${money(c.growth)})`).join(', ')}`)
  }
  if (review.overBudgets.length > 0) {
    parts.push(
      `estouraram os tetos de ${review.overBudgets.map((b) => `${b.category} (${money(b.spent)} de ${money(b.amount)})`).join(', ')}`,
    )
  }
  parts.push(`entrou ${money(review.goalsTotal)} nas metas`)
  return `Me ajude a analisar o fechamento de ${label} ${whose}: ${parts.join('; ')}. O que chama atenção e o que posso ajustar no próximo mês?`
}
