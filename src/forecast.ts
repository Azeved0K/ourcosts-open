import {
  accountBalance,
  isPending,
  latestBalance,
  movementsSince,
  SETTLE_PREFIX,
  summarize,
  todayDate,
  touchesAccount,
  type Filter,
} from './lib'
import type { Data, Transaction } from './types'

export interface Forecast {
  /** saldo informado mais o que mexeu na conta depois dele */
  today: number
  toReceive: number
  /** contas e saídas do mês ainda não pagas, fora as faturas */
  bills: number
  invoices: number
  dailyPace: number
  daysLeft: number
  /** ritmo diário vezes os dias que faltam */
  paceTotal: number
  total: number
}

const round2 = (n: number) => Math.round(n * 100) / 100

/** Gasto do dia a dia: saiu da conta, já pago, sem repetir e sem ser fixo; o acerto da casa é repasse, não ritmo. */
const isVariableSpend = (t: Transaction, today: string) =>
  t.direction === 'out' &&
  touchesAccount(t) &&
  !isPending(t, today) &&
  t.date <= today &&
  !t.is_fixed &&
  t.series_id == null &&
  !t.description.startsWith(SETTLE_PREFIX)

/** Quanto deve sobrar na conta no fim do mês atual; null fora do mês atual ou sem saldo informado. */
export function monthForecast(data: Data, month: string, filter: Filter): Forecast | null {
  // previsão = saldo hoje + a receber - contas não pagas - faturas abertas do mês (isso é o accountBalance) - ritmo diário x dias que faltam
  const base = accountBalance(data, month, filter)
  if (base == null) return null

  const ids = filter === 'all' ? data.people.map((p) => p.id) : [filter]
  const today = todayDate()
  let now = 0
  let toReceive = 0
  let unpaid = 0
  let invoices = 0
  for (const id of ids) {
    const latest = latestBalance(data, id)
    now += (latest?.amount ?? 0) + movementsSince(data, id, latest)
    const s = summarize(data, month, id)
    toReceive += s.incomeLines.filter((l) => !l.paid).reduce((t, l) => t + l.amount, 0)
    unpaid += s.unpaid
    invoices += s.expenseLines.filter((l) => l.card && !l.paid).reduce((t, l) => t + l.amount, 0)
  }

  const variable = data.transactions
    .filter((t) => t.date.startsWith(month) && ids.includes(t.person) && isVariableSpend(t, today))
    .reduce((t, x) => t + x.amount, 0)
  const day = Number(today.slice(8))
  const lastDay = new Date(Number(month.slice(0, 4)), Number(month.slice(5)), 0).getDate()
  const daysLeft = lastDay - day
  const dailyPace = round2(variable / day)
  const paceTotal = round2((variable / day) * daysLeft)

  return {
    today: round2(now),
    toReceive: round2(toReceive),
    bills: round2(unpaid - invoices),
    invoices: round2(invoices),
    dailyPace,
    daysLeft,
    paceTotal,
    total: round2(base - paceTotal),
  }
}
