import {
  accountBalance,
  allCategories,
  monthName,
  monthTransactions,
  money,
  summarize,
  voucherNow,
  withCardCharges,
  type Filter,
  type Line,
} from './lib'
import type { Data, Method, Transaction } from './types'

/** Tamanho máximo que o servidor aceita; o que passar é cortado. */
const CONTEXT_LIMIT = 12_000

const METHOD_LABEL: Record<Method, string> = {
  debito: 'débito',
  credito: 'crédito',
  pix: 'Pix',
  dinheiro: 'dinheiro',
  vale: 'vale',
}

/** Data de hoje no formato AAAA-MM-DD, no fuso do navegador. */
export function today(): string {
  const now = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

/** Texto que o assistente recebe: hoje, as categorias e os números do mês (valores já com as compras do crédito na fatura). */
export function buildAssistantContext(data: Data, month: string, filter: Filter): string {
  const header = [`Hoje: ${today()}`, `Categorias: ${allCategories(data).join(', ')}`].join('\n')
  return `${header}

${buildMonthSummary(data, month, filter)}`
}

function buildMonthSummary(data: Data, month: string, filter: Filter): string {
  const charged = withCardCharges(data)
  const summary = summarize(charged, month, filter)
  const personName = (id: string) => data.people.find((p) => p.id === id)?.name ?? 'alguém'
  const scope = filter === 'all' ? 'casal' : personName(filter)

  const line = ({ item, amount, paid }: Line) => {
    const tags = [item.category, personName(item.person), paid ? 'pago' : 'pendente']
    return `- ${item.name} (${tags.filter(Boolean).join(', ')}): ${money(amount)}`
  }

  const movement = (t: Transaction) => {
    const parcel = t.installment_total ? `, parcela ${t.installment_no}/${t.installment_total}` : ''
    const kind = t.direction === 'in' ? 'entrada' : 'saída'
    return `- ${t.date.slice(8)}/${t.date.slice(5, 7)} ${t.description}: ${kind} ${money(t.amount)}, ${METHOD_LABEL[t.method]}, ${t.category}${parcel}`
  }

  const balance = accountBalance(charged, month, filter)
  const vr = voucherNow(data, filter)
  const flex = voucherNow(data, filter, 'flex')
  const movements = monthTransactions(data, month, filter)

  const text = [
    `Mês: ${monthName(month)} | Visão: ${scope}`,
    `Renda: ${money(summary.income)} | Despesas: ${money(summary.expenses)} (pagas ${money(summary.paid)}, pendentes ${money(summary.unpaid)}) | Saldo do mês: ${money(summary.balance)}`,
    balance == null ? '' : `Saldo estimado em conta: ${money(balance)}`,
    vr == null ? '' : `Saldo do VR: ${money(vr)}`,
    flex == null ? '' : `Saldo do Flexível: ${money(flex)}`,
    '',
    'Receitas:',
    ...(summary.incomeLines.length > 0 ? summary.incomeLines.map(line) : ['- nenhuma']),
    '',
    'Despesas:',
    ...(summary.expenseLines.length > 0 ? summary.expenseLines.map(line) : ['- nenhuma']),
    '',
    'Movimentações do mês:',
    ...(movements.length > 0 ? movements.map(movement) : ['- nenhuma']),
  ].join('\n')

  // deixa folga para o cabeçalho (hoje e categorias)
  const room = CONTEXT_LIMIT - 1_000
  return text.length > room ? `${text.slice(0, room - 40)}\n[lista cortada por tamanho]` : text
}
