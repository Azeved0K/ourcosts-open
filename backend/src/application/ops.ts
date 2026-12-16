// Mudanças que o painel pede ao banco. Cada uma é validada aqui antes de chegar à infra.
import { z } from 'zod'
import {
  balanceSchema,
  bankAccountSchema,
  budgetSchema,
  cardInvoiceSchema,
  cardSchema,
  goalContributionSchema,
  goalSchema,
  houseAmountSchema,
  houseBillSchema,
  personSchema,
  shoppingItemSchema,
  shoppingListSchema,
  transactionSchema,
  wishItemSchema,
} from '../domain/entities.js'

const id = z.guid()
// a primeira sincronização do banco pode trazer algumas centenas de movimentações de uma vez
const MAX_ROWS = 2000
const MAX_OPS = 50
const list = <T extends z.ZodType>(schema: T) => z.array(schema).min(1).max(MAX_ROWS)
const category = z.string().trim().min(1).max(40)

export const opSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('upsertCardInvoices'), invoices: list(cardInvoiceSchema) }),
  z.object({ type: z.literal('deleteTransactions'), ids: list(id) }),
  z.object({ type: z.literal('deleteTransaction'), id }),
  z.object({ type: z.literal('addBalance'), balance: balanceSchema }),
  z.object({ type: z.literal('upsertCards'), cards: list(cardSchema) }),
  z.object({ type: z.literal('deleteCard'), id }),
  z.object({ type: z.literal('upsertHouseBills'), bills: list(houseBillSchema) }),
  z.object({ type: z.literal('deleteHouseBill'), id }),
  z.object({ type: z.literal('upsertHouseAmounts'), amounts: list(houseAmountSchema) }),
  z.object({ type: z.literal('deleteHouseAmount'), bill_id: id, month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/) }),
  z.object({ type: z.literal('upsertTransactions'), transactions: list(transactionSchema) }),
  z.object({ type: z.literal('addCategory'), name: category }),
  z.object({ type: z.literal('deleteCategory'), name: category }),
  z.object({ type: z.literal('upsertShoppingLists'), lists: list(shoppingListSchema) }),
  z.object({ type: z.literal('deleteShoppingList'), id }),
  z.object({ type: z.literal('upsertShoppingItems'), items: list(shoppingItemSchema) }),
  z.object({ type: z.literal('deleteShoppingItems'), ids: list(id) }),
  z.object({ type: z.literal('upsertWishItems'), items: list(wishItemSchema) }),
  z.object({ type: z.literal('deleteWishItem'), id }),
  z.object({ type: z.literal('upsertBankAccounts'), accounts: list(bankAccountSchema) }),
  z.object({ type: z.literal('upsertBudget'), budget: budgetSchema }),
  z.object({ type: z.literal('deleteBudget'), category }),
  z.object({ type: z.literal('upsertGoals'), goals: list(goalSchema) }),
  z.object({ type: z.literal('deleteGoal'), id }),
  z.object({ type: z.literal('addContribution'), contribution: goalContributionSchema }),
  z.object({ type: z.literal('deleteContribution'), id }),
  z.object({ type: z.literal('updatePerson'), person: personSchema }),
  // o banco só aceita incluir a segunda pessoa (RLS); a regra fica aqui também
  z.object({ type: z.literal('addPerson'), person: personSchema.extend({ id: z.literal('p2') }) }),
])

export const opsRequestSchema = z.object({ ops: z.array(opSchema).min(1).max(MAX_OPS) })

export type Op = z.infer<typeof opSchema>
