import { addMonths, SETTLE_PREFIX, type Filter } from './lib'
import type { Data, Transaction } from './types'

export interface Subscription {
  key: string
  /** descrição da cobrança mais recente */
  name: string
  /** último valor cobrado */
  amount: number
  /** mês da última cobrança ('YYYY-MM') */
  lastMonth: string
  /** em quantos meses da janela a cobrança apareceu */
  months: number
}

export interface SubscriptionsSummary {
  items: Subscription[]
  monthlyTotal: number
  yearlyTotal: number
}

/** Mês selecionado e os 3 anteriores. */
const WINDOW_MONTHS = 4
const MIN_MONTHS = 2
/** Variação máxima de cada cobrança em relação à mediana do grupo. */
const MAX_VARIATION = 0.15

/** Minúsculas, sem acento, sem dígitos e pontuação, espaços colapsados: "NETFLIX.COM 0123" vira "netflix com". */
export function normalizeDescription(description: string): string {
  return description
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Consumo do dia a dia: o mesmo mercado ou posto com valor parecido todo mês não é assinatura. */
const EVERYDAY_CATEGORIES = new Set(['Mercado', 'Alimentação', 'Transporte', 'Combustível'])

/** Saída avulsa: parcela, série e acerto da casa já são conhecidos pelo casal. */
const isCandidate = (t: Transaction) =>
  t.direction === 'out' &&
  t.installment_total == null &&
  t.series_id == null &&
  !t.description.startsWith(SETTLE_PREFIX) &&
  !EVERYDAY_CATEGORIES.has(t.category)

function median(sorted: number[]): number {
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
}

function toSubscription(key: string, charges: Transaction[]): Subscription | null {
  const months = new Set(charges.map((t) => t.date.slice(0, 7)))
  // assinatura cobra uma vez por mês; várias no mesmo mês é gasto do dia a dia (Uber, padaria)
  if (months.size < MIN_MONTHS || months.size !== charges.length) return null

  const cents = charges.map((t) => Math.round(t.amount * 100)).sort((a, b) => a - b)
  const middle = median(cents)
  if (cents.some((c) => Math.abs(c - middle) > middle * MAX_VARIATION)) return null

  const latest = [...charges].sort((a, b) => b.date.localeCompare(a.date) || b.created_at.localeCompare(a.created_at))[0]
  return { key, name: latest.description, amount: latest.amount, lastMonth: latest.date.slice(0, 7), months: months.size }
}

/** Cobranças que se repetem com valor parecido em pelo menos 2 dos 4 meses que terminam no mês selecionado. */
export function detectSubscriptions(data: Data, month: string, filter: Filter): SubscriptionsSummary {
  const first = addMonths(month, -(WINDOW_MONTHS - 1))
  const groups = new Map<string, Transaction[]>()
  for (const t of data.transactions) {
    const chargeMonth = t.date.slice(0, 7)
    if (chargeMonth < first || chargeMonth > month || !isCandidate(t)) continue
    if (filter !== 'all' && t.person !== filter) continue
    const key = normalizeDescription(t.description)
    if (!key) continue
    groups.set(key, [...(groups.get(key) ?? []), t])
  }

  const items = [...groups]
    .map(([key, charges]) => toSubscription(key, charges))
    .filter((s): s is Subscription => s != null)
    .sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name, 'pt-BR'))
  const monthlyCents = items.reduce((sum, s) => sum + Math.round(s.amount * 100), 0)
  return { items, monthlyTotal: monthlyCents / 100, yearlyTotal: (monthlyCents * 12) / 100 }
}
