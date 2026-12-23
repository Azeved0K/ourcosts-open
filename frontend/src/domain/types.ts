export type Kind = 'expense' | 'income'

export interface Person {
  id: string
  /** todos os e-mails com que a pessoa pode entrar */
  emails: string[]
  name: string
}

/** Conta exibida numa linha de Lançamentos ou da Visão geral, montada a partir das movimentações, faturas e casa. */
export interface Item {
  id: string
  person: string
  kind: Kind
  name: string
  due_day: number | null
  /** gasto fixo (faculdade, consórcio, financiamento...): destacado em Lançamentos */
  is_fixed: boolean
  category: string | null
  sort: number
}

export interface Balance {
  id: string
  person: string
  amount: number
  created_at: string
  /** conta (ausente), VR/VA (voucher) ou Flexível (flex) */
  kind?: 'account' | 'voucher' | 'flex'
}

export type CardStyle = 'black' | 'orange' | 'purple' | 'green' | 'red' | 'blue' | 'gold' | 'lime' | 'forest' | 'graphite'

/** Cartão de crédito. A fatura do mês é a soma das compras no crédito mais o valor de `CardInvoice`. */
export interface Card {
  id: string
  person: string
  name: string
  style: CardStyle
  closing_day: number | null
  due_day: number | null
  credit_limit: number | null
  sort: number
}

/** Fatura do cartão no mês: valor lançado à mão (fora as compras no crédito) e se foi paga. */
export interface CardInvoice {
  card_id: string
  month: string // 'YYYY-MM'
  amount: number
  paid: boolean
}

/** Conta da casa com o valor total do mês; `share` é a fração de p1 (0 a 1) e p2 fica com o resto. */
export interface HouseBill {
  id: string
  name: string
  due_day: number | null
  share: number
  sort: number
}

export interface HouseAmount {
  bill_id: string
  month: string // 'YYYY-MM'
  amount: number // valor total da conta
  paid: boolean
}

export type Method = 'debito' | 'credito' | 'pix' | 'dinheiro' | 'vale'

/** Movimentação: compra, Pix, débito, entrada avulsa ou conta do mês (paga ou pendente). */
export interface Transaction {
  id: string
  person: string
  date: string // 'YYYY-MM-DD'
  description: string
  amount: number // sempre positivo; direction diz se entrou ou saiu
  direction: 'out' | 'in'
  method: Method
  card_id: string | null
  category: string
  /** parcela atual e total, quando é compra parcelada no crédito */
  installment_no: number | null
  installment_total: number | null
  created_at: string // quando foi registrada (decide se já estava no saldo informado)
  /** id da transação na Pluggy, quando veio do banco */
  external_id?: string | null
  /** lançamento que a importada parece repetir; nulo sem suspeita, vazio quando a pessoa disse que não é a conta da casa */
  duplicate_hint?: string | null
  /** movimentação de outra conta (ex.: outro banco): conta nos meses e categorias, mas não no saldo em conta */
  outside_account?: boolean
  /** false = conta prevista ainda não paga; renda segue a data (a receber até o dia) */
  paid: boolean
  /** liga as repetições mensais de um mesmo lançamento (salário, faculdade...) */
  series_id: string | null
  /** gasto fixo (faculdade, consórcio, financiamento...): destacado em Lançamentos */
  is_fixed: boolean
}

/** Conta do banco lida pela Pluggy; `person` nulo = conta ignorada na importação. */
export interface BankAccount {
  id: string
  person: string | null
  card_id: string | null
  name: string
  kind: 'BANK' | 'CREDIT'
  subtype: string | null
}

/** Lista do Caderninho (Mercado, Falta em casa...). */
export interface ShoppingList {
  id: string
  name: string
  sort: number
}

/** Item anotado numa lista; `price` é quanto foi pago quando o item foi pego. */
export interface ShoppingItem {
  id: string
  list_id: string
  name: string
  done: boolean
  price: number | null
  person: string // quem anotou
  created_at: string
}

export type Store = 'TikTok Shop' | 'Shopee' | 'Mercado Livre' | 'Outro'

/** Produto que o casal tem interesse em comprar; ao comprar, vira uma movimentação. */
export interface WishItem {
  id: string
  name: string
  url: string | null
  store: Store
  price: number | null
  person: string // quem anotou
  bought: boolean
  transaction_id: string | null
  created_at: string
}

/** Teto de gasto do mês para uma categoria. */
export interface Budget {
  category: string
  amount: number
}

/** Meta do casal (viagem, reserva...); o quanto já foi guardado vem da soma dos aportes. */
export interface Goal {
  id: string
  name: string
  target: number
  deadline: string | null // 'YYYY-MM-DD'; nulo = sem prazo
  sort: number
  created_at: string
}

/** Aporte de uma pessoa numa meta; valor negativo é retirada. */
export interface GoalContribution {
  id: string
  goal_id: string
  person: string
  amount: number
  date: string // 'YYYY-MM-DD'
  created_at: string
}

export interface Data {
  people: Person[]
  balances: Balance[]
  voucherBalances: Balance[]
  flexBalances: Balance[]
  cards: Card[]
  cardInvoices: CardInvoice[]
  houseBills: HouseBill[]
  houseAmounts: HouseAmount[]
  transactions: Transaction[]
  categories: string[] // categorias criadas pelo casal (as padrão ficam em CATEGORIES)
  shoppingLists: ShoppingList[]
  shoppingItems: ShoppingItem[]
  wishlist: WishItem[]
  bankAccounts: BankAccount[]
  budgets: Budget[]
  goals: Goal[]
  goalContributions: GoalContribution[]
  /** external_id das movimentações do banco excluídas: a sincronização pula */
  ignoredBankTransactions: string[]
}
