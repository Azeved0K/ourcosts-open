// Entidades do painel e as regras de formato de cada campo; os limites seguem as constraints de database/schema.sql.
import { z } from 'zod'

const id = z.guid()
const text = (max: number) => z.string().trim().min(1).max(max)
// numeric(12,2) no banco
const money = z.number().finite().min(-9_999_999_999.99).max(9_999_999_999.99)
const positive = money.positive()
const dayOfMonth = z.number().int().min(1).max(31)
const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((v) => !Number.isNaN(Date.parse(v)))
const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/)
const timestamp = z
  .string()
  .max(40)
  .refine((v) => !Number.isNaN(Date.parse(v)))
const sort = z.number().int().min(0).max(100_000)

export const personId = z.enum(['p1', 'p2'])

export const personSchema = z.object({
  id: personId,
  emails: z.array(z.email().max(254)).max(5),
  name: text(40),
})

export const balanceSchema = z.object({
  id,
  person: personId,
  amount: money,
  created_at: timestamp,
  kind: z.enum(['account', 'voucher', 'flex']).optional(),
})

export const cardSchema = z.object({
  id,
  person: personId,
  name: text(60),
  style: z.enum(['black', 'orange', 'purple', 'green', 'red', 'blue', 'gold', 'lime', 'forest', 'graphite']),
  closing_day: dayOfMonth.nullable(),
  due_day: dayOfMonth.nullable(),
  credit_limit: money.nonnegative().nullable(),
  sort,
})

export const cardInvoiceSchema = z.object({ card_id: id, month, amount: money, paid: z.boolean() })

export const houseBillSchema = z.object({
  id,
  name: text(80),
  due_day: dayOfMonth.nullable(),
  share: z.number().min(0).max(1),
  sort,
})

export const houseAmountSchema = z.object({ bill_id: id, month, amount: money, paid: z.boolean() })

export const transactionSchema = z.object({
  id,
  person: personId,
  date: isoDate,
  description: text(1000),
  amount: positive,
  direction: z.enum(['out', 'in']),
  method: z.enum(['debito', 'credito', 'pix', 'dinheiro', 'vale']),
  card_id: id.nullable(),
  category: text(40),
  installment_no: z.number().int().min(1).max(60).nullable(),
  installment_total: z.number().int().min(2).max(60).nullable(),
  created_at: timestamp,
  external_id: z.string().max(100).nullable().optional(),
  duplicate_hint: z.string().max(300).nullable().optional(),
  outside_account: z.boolean().optional(),
  paid: z.boolean(),
  series_id: id.nullable(),
  is_fixed: z.boolean(),
})

export const bankAccountSchema = z.object({
  id: z.string().min(1).max(100),
  person: personId.nullable(),
  card_id: id.nullable(),
  name: text(120),
  kind: z.enum(['BANK', 'CREDIT']),
  subtype: z.string().max(60).nullable(),
})

export const shoppingListSchema = z.object({ id, name: text(40), sort })

export const shoppingItemSchema = z.object({
  id,
  list_id: id,
  name: text(80),
  done: z.boolean(),
  price: money.nonnegative().nullable(),
  person: personId,
  created_at: timestamp,
})

export const wishItemSchema = z.object({
  id,
  name: text(80),
  url: z
    .string()
    .max(2000)
    .regex(/^https?:\/\//i)
    .nullable(),
  store: z.enum(['TikTok Shop', 'Shopee', 'Mercado Livre', 'Outro']),
  price: money.nonnegative().nullable(),
  person: personId,
  bought: z.boolean(),
  transaction_id: id.nullable(),
  created_at: timestamp,
})

export const budgetSchema = z.object({ category: text(40), amount: positive })

export const goalSchema = z.object({
  id,
  name: text(80),
  target: positive,
  deadline: isoDate.nullable(),
  sort,
  created_at: timestamp,
})

export const goalContributionSchema = z.object({
  id,
  goal_id: id,
  person: personId,
  amount: money.refine((v) => v !== 0),
  date: isoDate,
  created_at: timestamp,
})

export type Person = z.infer<typeof personSchema>
export type Balance = z.infer<typeof balanceSchema>
export type Card = z.infer<typeof cardSchema>
export type CardInvoice = z.infer<typeof cardInvoiceSchema>
export type HouseBill = z.infer<typeof houseBillSchema>
export type HouseAmount = z.infer<typeof houseAmountSchema>
export type Transaction = z.infer<typeof transactionSchema>
export type BankAccount = z.infer<typeof bankAccountSchema>
export type ShoppingList = z.infer<typeof shoppingListSchema>
export type ShoppingItem = z.infer<typeof shoppingItemSchema>
export type WishItem = z.infer<typeof wishItemSchema>
export type Budget = z.infer<typeof budgetSchema>
export type Goal = z.infer<typeof goalSchema>
export type GoalContribution = z.infer<typeof goalContributionSchema>

/** Tudo o que o painel mostra, lido de uma vez. */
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
  categories: string[]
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
