// Leitura e gravação dos dados do painel no Supabase.
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Op } from '../../application/ops.js'
import type { DataStore } from '../../application/ports.js'
import type {
  Balance,
  BankAccount,
  Budget,
  Card,
  CardInvoice,
  Data,
  Goal,
  GoalContribution,
  HouseAmount,
  HouseBill,
  Person,
  ShoppingItem,
  ShoppingList,
  Transaction,
  WishItem,
} from '../../domain/entities.js'
import { check, lazyUserClient } from './client.js'

const TRANSACTION_COLUMNS =
  'id,person,date,description,amount,direction,method,card_id,category,installment_no,installment_total,created_at,external_id,duplicate_hint,outside_account,paid,series_id,is_fixed'

// numeric chega como string pelo PostgREST
const num = (value: unknown) => Number(value)
const numOrNull = (value: unknown) => (value == null ? null : Number(value))

async function load(db: SupabaseClient): Promise<Data> {
  const [
    transactions,
    balances,
    people,
    cardInvoices,
    cards,
    houseBills,
    houseAmounts,
    categories,
    shoppingLists,
    shoppingItems,
    wishlist,
    bankAccounts,
    budgets,
    goals,
    goalContributions,
    ignoredBankTransactions,
  ] = await Promise.all([
    db.from('transactions').select(TRANSACTION_COLUMNS).order('date', { ascending: false }),
    db.from('balances').select('id,person,amount,created_at,kind'),
    db.from('people').select('id,emails,name').order('id'),
    db.from('card_invoices').select('card_id,month,amount,paid'),
    db.from('cards').select('id,person,name,style,closing_day,due_day,credit_limit,sort').order('sort'),
    db.from('house_bills').select('id,name,due_day,share,sort').order('sort'),
    db.from('house_amounts').select('bill_id,month,amount,paid'),
    db.from('categories').select('name').order('name'),
    db.from('shopping_lists').select('id,name,sort').order('sort'),
    db.from('shopping_items').select('id,list_id,name,done,price,person,created_at').order('created_at'),
    db.from('wishlist_items').select('id,name,url,store,price,person,bought,transaction_id,created_at').order('created_at'),
    db.from('bank_accounts').select('id,person,card_id,name,kind,subtype').order('created_at'),
    db.from('budgets').select('category,amount').order('category'),
    db.from('goals').select('id,name,target,deadline,sort,created_at').order('sort'),
    db.from('goal_contributions').select('id,goal_id,person,amount,date,created_at').order('date'),
    db.from('ignored_bank_transactions').select('external_id'),
  ])
  const allBalances = (check(balances) as Balance[]).map((b) => ({ ...b, amount: num(b.amount) }))
  return {
    people: check(people) as Person[],
    cardInvoices: (check(cardInvoices) as CardInvoice[]).map((i) => ({ ...i, amount: num(i.amount) })),
    balances: allBalances.filter((b) => b.kind === 'account'),
    voucherBalances: allBalances.filter((b) => b.kind === 'voucher'),
    flexBalances: allBalances.filter((b) => b.kind === 'flex'),
    cards: (check(cards) as Card[]).map((c) => ({ ...c, credit_limit: numOrNull(c.credit_limit) })),
    houseBills: (check(houseBills) as HouseBill[]).map((b) => ({ ...b, share: num(b.share) })),
    houseAmounts: (check(houseAmounts) as HouseAmount[]).map((h) => ({ ...h, amount: num(h.amount) })),
    transactions: (check(transactions) as unknown as Transaction[]).map((t) => ({ ...t, amount: num(t.amount) })),
    categories: (check(categories) as { name: string }[]).map((c) => c.name),
    shoppingLists: check(shoppingLists) as ShoppingList[],
    shoppingItems: (check(shoppingItems) as ShoppingItem[]).map((i) => ({ ...i, price: numOrNull(i.price) })),
    wishlist: (check(wishlist) as WishItem[]).map((w) => ({ ...w, price: numOrNull(w.price) })),
    bankAccounts: check(bankAccounts) as BankAccount[],
    budgets: (check(budgets) as Budget[]).map((b) => ({ ...b, amount: num(b.amount) })),
    goals: (check(goals) as Goal[]).map((g) => ({ ...g, target: num(g.target) })),
    goalContributions: (check(goalContributions) as GoalContribution[]).map((c) => ({ ...c, amount: num(c.amount) })),
    ignoredBankTransactions: (check(ignoredBankTransactions) as { external_id: string }[]).map((i) => i.external_id),
  }
}

async function applyOne(db: SupabaseClient, op: Op): Promise<void> {
  switch (op.type) {
    case 'upsertCardInvoices':
      check(await db.from('card_invoices').upsert(op.invoices, { onConflict: 'card_id,month' }))
      return
    case 'deleteTransactions':
      check(await db.from('transactions').delete().in('id', op.ids))
      return
    case 'deleteTransaction':
      check(await db.from('transactions').delete().eq('id', op.id))
      return
    case 'addBalance':
      check(await db.from('balances').insert(op.balance))
      return
    case 'upsertCards':
      check(await db.from('cards').upsert(op.cards))
      return
    case 'deleteCard':
      check(await db.from('cards').delete().eq('id', op.id))
      return
    case 'upsertHouseBills':
      check(await db.from('house_bills').upsert(op.bills))
      return
    case 'deleteHouseBill':
      check(await db.from('house_bills').delete().eq('id', op.id))
      return
    case 'upsertHouseAmounts':
      check(await db.from('house_amounts').upsert(op.amounts, { onConflict: 'bill_id,month' }))
      return
    case 'deleteHouseAmount':
      check(await db.from('house_amounts').delete().eq('bill_id', op.bill_id).eq('month', op.month))
      return
    case 'upsertTransactions':
      check(await db.from('transactions').upsert(op.transactions))
      return
    case 'addCategory':
      check(await db.from('categories').insert({ name: op.name }))
      return
    case 'deleteCategory':
      check(await db.from('categories').delete().eq('name', op.name))
      return
    case 'upsertShoppingLists':
      check(await db.from('shopping_lists').upsert(op.lists))
      return
    case 'deleteShoppingList':
      check(await db.from('shopping_lists').delete().eq('id', op.id))
      return
    case 'upsertShoppingItems':
      check(await db.from('shopping_items').upsert(op.items))
      return
    case 'deleteShoppingItems':
      check(await db.from('shopping_items').delete().in('id', op.ids))
      return
    case 'upsertWishItems':
      check(await db.from('wishlist_items').upsert(op.items))
      return
    case 'deleteWishItem':
      check(await db.from('wishlist_items').delete().eq('id', op.id))
      return
    case 'upsertBankAccounts':
      check(await db.from('bank_accounts').upsert(op.accounts))
      return
    case 'upsertBudget':
      check(await db.from('budgets').upsert({ ...op.budget, updated_at: new Date().toISOString() }, { onConflict: 'category' }))
      return
    case 'deleteBudget':
      check(await db.from('budgets').delete().eq('category', op.category))
      return
    case 'upsertGoals':
      check(await db.from('goals').upsert(op.goals))
      return
    case 'deleteGoal':
      // os aportes da meta saem junto (on delete cascade)
      check(await db.from('goals').delete().eq('id', op.id))
      return
    case 'addContribution':
      check(await db.from('goal_contributions').insert(op.contribution))
      return
    case 'deleteContribution':
      check(await db.from('goal_contributions').delete().eq('id', op.id))
      return
    case 'updatePerson':
      check(await db.from('people').update({ name: op.person.name, emails: op.person.emails }).eq('id', op.person.id))
      return
    case 'addPerson':
      check(await db.from('people').insert(op.person))
      return
    default: {
      const unknownOp: never = op
      throw new Error(`Operação sem tratamento: ${JSON.stringify(unknownOp)}`)
    }
  }
}

export function supabaseDataStore(token: string): DataStore {
  const db = lazyUserClient(token)
  return {
    load: () => load(db()),
    // na ordem pedida: uma operação pode depender da anterior (ex.: cartão antes da fatura)
    async apply(ops) {
      for (const op of ops) await applyOne(db(), op)
    },
  }
}
