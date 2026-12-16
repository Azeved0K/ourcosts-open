// Tradução das contas e transações do banco (Open Finance) para o formato das movimentações do painel.
import { cleanBankDescription } from './description.js'

type Method = 'debito' | 'pix' | 'credito'

/** Conta como o painel precisa: só o que serve para escolher dono e cartão. */
export interface BankFeedAccount {
  id: string
  name: string
  kind: 'BANK' | 'CREDIT'
  subtype: string | null
  balance: number
}

/** Transação já traduzida para o formato das movimentações do painel. */
export interface BankFeedTransaction {
  id: string
  accountId: string
  date: string // 'YYYY-MM-DD'
  description: string
  amount: number // sempre positivo
  direction: 'out' | 'in'
  method: Method
  category: string
  installment_no: number | null
  installment_total: number | null
}

export interface BankFeed {
  accounts: BankFeedAccount[]
  transactions: BankFeedTransaction[]
  /** ids de item que o provedor não conhece (ex.: copiados do meu.pluggy.ai) */
  missingItems: number
}

/** Período pedido: desde `from`; as contas em `fresh` buscam desde `freshFrom` quando ele é mais antigo. */
export interface BankFeedQuery {
  from: string
  freshFrom: string | null
  fresh: Set<string>
}

/** Conta como o provedor devolve. */
export interface ProviderAccount {
  id: string
  name: string
  marketingName?: string | null
  number?: string | null
  type: 'BANK' | 'CREDIT'
  subtype?: string | null
  balance?: number | null
}

/** Transação como o provedor devolve. */
export interface ProviderTransaction {
  id: string
  date: string
  description: string
  amount: number
  status?: 'PENDING' | 'POSTED'
  category?: string | null
  operationType?: string | null
  paymentData?: { paymentMethod?: string | null } | null
  creditCardMetadata?: { installmentNumber?: number | null; totalInstallments?: number | null } | null
}

// pagamento de fatura, transferência entre contas próprias e aplicação não são gasto
const SKIPPED_CATEGORY = /credit card payment|same person transfer|investment|fixed income|mutual funds|variable income|pension/i
const SKIPPED_DESCRIPTION = /pagamento (de )?fatura|pgto\.? fatura|pag\.? fatura/i

// o provedor devolve a categoria mais específica em inglês; a primeira regra que bater vence
const CATEGORY_RULES: [RegExp, string][] = [
  [/groceries/i, 'Mercado'],
  [/gas station/i, 'Combustível'],
  [/eating out|food delivery|food and drinks/i, 'Alimentação'],
  [/taxi|ride-hailing|public transportation|transportation|automotive|car rental|parking|toll/i, 'Transporte'],
  [/pharmacy|healthcare|dentist|optometry|hospital/i, 'Saúde'],
  [/pet supplies|vet/i, 'Pets'],
  [/housing|rent|utilities|houseware|electricity|water|gas\b/i, 'Casa'],
  [/digital services|streaming|gaming/i, 'Assinaturas'],
  [/education/i, 'Educação'],
  [/loans|financing|interests charged/i, 'Financiamentos'],
  [/leisure|travel/i, 'Lazer'],
  [/shopping|online shopping|electronics|clothing/i, 'Compras'],
]

function ourCategory(providerCategory: string | null | undefined): string {
  if (!providerCategory) return 'Outros'
  return CATEGORY_RULES.find(([rule]) => rule.test(providerCategory))?.[1] ?? 'Outros'
}

export function toFeedAccount(account: ProviderAccount): BankFeedAccount {
  const name = account.marketingName || account.name
  const lastDigits = account.number ? account.number.slice(-4) : ''
  return {
    id: account.id,
    name: lastDigits ? `${name} final ${lastDigits}` : name,
    kind: account.type,
    subtype: account.subtype ?? null,
    balance: Number(account.balance ?? 0),
  }
}

/** Traduz uma transação; devolve null quando ela não deve virar movimentação. */
export function toFeedTransaction(account: ProviderAccount, t: ProviderTransaction, paidOnCard: boolean): BankFeedTransaction | null {
  if (SKIPPED_CATEGORY.test(t.category ?? '') || SKIPPED_DESCRIPTION.test(t.description)) return null
  // na conta corrente, pendente é agendamento ou bloqueio; no cartão, é compra da fatura aberta
  if (account.type === 'BANK' && t.status === 'PENDING') return null
  if (!Number.isFinite(t.amount) || t.amount === 0) return null

  const isCredit = account.type === 'CREDIT'
  // no cartão, positivo é compra; na conta corrente, negativo é saída
  const isOut = isCredit ? t.amount > 0 : t.amount < 0
  const isPix = /pix/i.test(t.paymentData?.paymentMethod ?? '') || /pix/i.test(t.operationType ?? '')
  const installmentTotal = t.creditCardMetadata?.totalInstallments ?? null
  const hasInstallments = isCredit && installmentTotal != null && installmentTotal >= 2 && installmentTotal <= 60

  return {
    id: t.id,
    accountId: account.id,
    date: t.date.slice(0, 10),
    description: cleanBankDescription(t.description).slice(0, 200) || 'Movimentação do banco',
    amount: Math.round(Math.abs(t.amount) * 100) / 100,
    direction: isOut ? 'out' : 'in',
    method: isCredit || paidOnCard ? 'credito' : isPix ? 'pix' : 'debito',
    category: isOut ? ourCategory(t.category) : 'Outros',
    installment_no: hasInstallments ? (t.creditCardMetadata?.installmentNumber ?? null) : null,
    installment_total: hasInstallments ? installmentTotal : null,
  }
}
