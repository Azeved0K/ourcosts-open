// Camada de dados: Supabase quando há VITE_SUPABASE_URL/ANON_KEY; senão (ou em desenvolvimento), modo local no localStorage.
import { createClient } from '@supabase/supabase-js'
import { buildSeed } from './seed'
import type {
  BankAccount,
  Balance,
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
} from './types'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

/** Em desenvolvimento o app usa só o navegador, para teste local nunca gravar no banco de produção; VITE_USE_REMOTE_DB=true liga o banco. */
const useRemote = !!url && !!key && (!import.meta.env.DEV || import.meta.env.VITE_USE_REMOTE_DB === 'true')

export const isDemo = !useRemote
export const supabase = useRemote ? createClient(url!, key!) : null

/** As funções de /api (assistente, banco) rodam no modo local do desenvolvimento (a função de dev dispensa o login); em produção exigem o Supabase. */
export const apiAvailable = !isDemo || import.meta.env.DEV

/** Token para chamar /api; no modo local de desenvolvimento não há login e a função de dev aceita este valor. */
export async function apiToken(): Promise<string | null> {
  if (!supabase) return import.meta.env.DEV ? 'dev-local' : null
  const { data } = await supabase.auth.getSession()
  return data.session?.access_token ?? null
}

const DEMO_KEY = 'gastos-casal-demo-v1'

/** E-mail de quem usa o modo demonstração (não há login). */
export const DEMO_EMAIL = 'voce@exemplo.com'

function demoLoad(): Data {
  try {
    const raw = localStorage.getItem(DEMO_KEY)
    if (raw) {
      const saved = JSON.parse(raw) as Data
      // demo salva antes de os lançamentos virarem movimentações não tem como ser completada: recomeça com os dados iniciais
      if (!saved.houseBills || !saved.transactions || !saved.cardInvoices) return { ...demoFresh(), people: saved.people }
      if (!saved.categories) saved.categories = []
      if (!saved.shoppingLists) saved.shoppingLists = defaultShoppingLists()
      if (!saved.shoppingItems) saved.shoppingItems = []
      if (!saved.wishlist) saved.wishlist = demoWishlist()
      if (!saved.bankAccounts) saved.bankAccounts = []
      if (!saved.voucherBalances) saved.voucherBalances = []
      if (!saved.flexBalances) saved.flexBalances = []
      if (!saved.budgets) saved.budgets = []
      if (!saved.goals) saved.goals = []
      if (!saved.goalContributions) saved.goalContributions = []
      return saved
    }
  } catch {
    // armazenamento indisponível: segue com os dados iniciais em memória
  }
  return demoFresh()
}

function demoFresh(): Data {
  const seed = buildSeed()
  return {
    people: [
      { id: 'p1', emails: [DEMO_EMAIL], name: 'Bruno' },
      { id: 'p2', emails: ['ana@exemplo.com'], name: 'Ana' },
    ],
    ...seed,
    transactions: [...seed.transactions, ...demoTransactions()],
    categories: [],
    shoppingLists: defaultShoppingLists(),
    shoppingItems: [],
    wishlist: demoWishlist(),
    bankAccounts: [],
    voucherBalances: [],
    flexBalances: [],
    budgets: demoBudgets(),
    ...demoGoals(),
  }
}

/** Listas com que o Caderninho começa (no Supabase, o schema.sql cria as mesmas). */
function defaultShoppingLists(): ShoppingList[] {
  return [
    { id: crypto.randomUUID(), name: 'Mercado', sort: 0 },
    { id: crypto.randomUUID(), name: 'Falta em casa', sort: 1 },
  ]
}

/** Interesse de exemplo do modo local. */
function demoWishlist(): WishItem[] {
  return [
    {
      id: crypto.randomUUID(),
      name: 'Aspirador de pó robô',
      url: 'https://www.mercadolivre.com.br',
      store: 'Mercado Livre',
      price: 899.9,
      person: 'p1',
      bought: false,
      transaction_id: null,
      created_at: new Date().toISOString(),
    },
  ]
}

/** Tetos de exemplo do modo local. */
function demoBudgets(): Budget[] {
  return [
    { category: 'Mercado', amount: 600 },
    { category: 'Alimentação', amount: 300 },
  ]
}

/** Meta de exemplo do modo local, com um aporte de cada pessoa. */
function demoGoals(): { goals: Goal[]; goalContributions: GoalContribution[] } {
  const goal: Goal = {
    id: crypto.randomUUID(),
    name: 'Viagem de fim de ano',
    target: 3000,
    deadline: '2027-06-30',
    sort: 0,
    created_at: '2026-11-01T12:00:00Z',
  }
  const contribution = (person: string, amount: number, date: string): GoalContribution => ({
    id: crypto.randomUUID(),
    goal_id: goal.id,
    person,
    amount,
    date,
    created_at: `${date}T20:00:00Z`,
  })
  return {
    goals: [goal],
    goalContributions: [contribution('p1', 400, '2026-11-05'), contribution('p2', 350, '2026-11-10')],
  }
}

/** Movimentações de exemplo do modo demonstração (novembro de 2026). */
function demoTransactions(): Transaction[] {
  const t = (
    date: string,
    description: string,
    amount: number,
    method: Transaction['method'],
    category: string,
    direction: Transaction['direction'] = 'out',
  ): Transaction => ({
    id: crypto.randomUUID(),
    person: 'p1',
    date,
    description,
    amount,
    direction,
    method,
    card_id: null,
    category,
    installment_no: null,
    installment_total: null,
    created_at: `${date}T20:00:00Z`,
    paid: true,
    series_id: null,
    is_fixed: false,
  })
  return [
    t('2026-11-03', 'Mercado Bom Preço', 145.9, 'debito', 'Mercado'),
    t('2026-11-05', 'Uber', 23.4, 'pix', 'Transporte'),
    t('2026-11-07', 'Padaria', 12.5, 'dinheiro', 'Alimentação'),
    t('2026-11-09', 'Pix recebido da vó', 50, 'pix', 'Outros', 'in'),
    t('2026-11-12', 'Farmácia', 34.9, 'debito', 'Saúde'),
    t('2026-11-12', 'iFood', 58.7, 'credito', 'Alimentação'),
  ]
}

function demoSave(data: Data) {
  try {
    localStorage.setItem(DEMO_KEY, JSON.stringify(data))
  } catch {
    // sem armazenamento, as mudanças valem só até recarregar
  }
}

function check<T>(res: { data: T; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message)
  return res.data
}

export async function loadAll(): Promise<Data> {
  if (!supabase) return demoLoad()
  const [transactions, balanceRows] = await Promise.all([
    supabase
      .from('transactions')
      .select(
        'id,person,date,description,amount,direction,method,card_id,category,installment_no,installment_total,created_at,external_id,duplicate_hint,outside_account,paid,series_id,is_fixed',
      )
      .order('date', { ascending: false }),
    supabase.from('balances').select('id,person,amount,created_at,kind'),
  ])
  const allBalances = ((check(balanceRows) ?? []) as Balance[]).map((b) => ({ ...b, amount: Number(b.amount) }))
  const [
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
  ] = await Promise.all([
    supabase.from('people').select('id,emails,name').order('id'),
    supabase.from('card_invoices').select('card_id,month,amount,paid'),
    supabase.from('cards').select('id,person,name,style,closing_day,due_day,credit_limit,sort').order('sort'),
    supabase.from('house_bills').select('id,name,due_day,share,sort').order('sort'),
    supabase.from('house_amounts').select('bill_id,month,amount,paid'),
    supabase.from('categories').select('name').order('name'),
    supabase.from('shopping_lists').select('id,name,sort').order('sort'),
    supabase.from('shopping_items').select('id,list_id,name,done,price,person,created_at').order('created_at'),
    supabase.from('wishlist_items').select('id,name,url,store,price,person,bought,transaction_id,created_at').order('created_at'),
    supabase.from('bank_accounts').select('id,person,card_id,name,kind,subtype').order('created_at'),
    supabase.from('budgets').select('category,amount').order('category'),
    supabase.from('goals').select('id,name,target,deadline,sort,created_at').order('sort'),
    supabase.from('goal_contributions').select('id,goal_id,person,amount,date,created_at').order('date'),
  ])
  // numeric chega como string pelo PostgREST
  return {
    people: check(people) ?? [],
    cardInvoices: (check(cardInvoices) as CardInvoice[]).map((i) => ({ ...i, amount: Number(i.amount) })),
    balances: allBalances.filter((b) => b.kind === 'account'),
    voucherBalances: allBalances.filter((b) => b.kind === 'voucher'),
    flexBalances: allBalances.filter((b) => b.kind === 'flex'),
    cards: (check(cards) as Card[]).map((c) => ({ ...c, credit_limit: c.credit_limit == null ? null : Number(c.credit_limit) })),
    houseBills: (check(houseBills) as HouseBill[]).map((b) => ({ ...b, share: Number(b.share) })),
    houseAmounts: (check(houseAmounts) as HouseAmount[]).map((h) => ({ ...h, amount: Number(h.amount) })),
    transactions: (check(transactions) as Transaction[]).map((t) => ({ ...t, amount: Number(t.amount) })),
    categories: (check(categories) ?? []).map((c) => c.name as string),
    shoppingLists: check(shoppingLists) as ShoppingList[],
    shoppingItems: (check(shoppingItems) as ShoppingItem[]).map((i) => ({ ...i, price: i.price == null ? null : Number(i.price) })),
    wishlist: (check(wishlist) as WishItem[]).map((w) => ({ ...w, price: w.price == null ? null : Number(w.price) })),
    bankAccounts: check(bankAccounts) as BankAccount[],
    budgets: (check(budgets) as Budget[]).map((b) => ({ ...b, amount: Number(b.amount) })),
    goals: (check(goals) as Goal[]).map((g) => ({ ...g, target: Number(g.target) })),
    goalContributions: (check(goalContributions) as GoalContribution[]).map((c) => ({ ...c, amount: Number(c.amount) })),
  }
}

/** Persiste o estado novo. No Supabase, `op` descreve a mudança exata. */
export type Op =
  | { type: 'upsertCardInvoices'; invoices: CardInvoice[] }
  | { type: 'deleteTransactions'; ids: string[] }
  | { type: 'addBalance'; balance: Balance }
  | { type: 'upsertCards'; cards: Card[] }
  | { type: 'deleteCard'; id: string }
  | { type: 'upsertHouseBills'; bills: HouseBill[] }
  | { type: 'deleteHouseBill'; id: string }
  | { type: 'upsertHouseAmounts'; amounts: HouseAmount[] }
  | { type: 'deleteHouseAmount'; bill_id: string; month: string }
  | { type: 'upsertTransactions'; transactions: Transaction[] }
  | { type: 'deleteTransaction'; id: string }
  | { type: 'addCategory'; name: string }
  | { type: 'deleteCategory'; name: string }
  | { type: 'upsertShoppingLists'; lists: ShoppingList[] }
  | { type: 'deleteShoppingList'; id: string }
  | { type: 'upsertShoppingItems'; items: ShoppingItem[] }
  | { type: 'upsertWishItems'; items: WishItem[] }
  | { type: 'deleteWishItem'; id: string }
  | { type: 'deleteShoppingItems'; ids: string[] }
  | { type: 'upsertBankAccounts'; accounts: BankAccount[] }
  | { type: 'upsertBudget'; budget: Budget }
  | { type: 'deleteBudget'; category: string }
  | { type: 'upsertGoals'; goals: Goal[] }
  | { type: 'deleteGoal'; id: string }
  | { type: 'addContribution'; contribution: GoalContribution }
  | { type: 'deleteContribution'; id: string }
  | { type: 'updatePerson'; person: Person }
  | { type: 'addPerson'; person: Person }

export async function persist(ops: Op[], next: Data): Promise<void> {
  if (!supabase) return demoSave(next)
  for (const op of ops) {
    if (op.type === 'upsertCardInvoices') check(await supabase.from('card_invoices').upsert(op.invoices, { onConflict: 'card_id,month' }))
    else if (op.type === 'deleteTransactions') check(await supabase.from('transactions').delete().in('id', op.ids))
    else if (op.type === 'upsertCards') check(await supabase.from('cards').upsert(op.cards))
    else if (op.type === 'deleteCard') check(await supabase.from('cards').delete().eq('id', op.id))
    else if (op.type === 'upsertHouseBills') check(await supabase.from('house_bills').upsert(op.bills))
    else if (op.type === 'deleteHouseBill') check(await supabase.from('house_bills').delete().eq('id', op.id))
    else if (op.type === 'upsertHouseAmounts')
      check(await supabase.from('house_amounts').upsert(op.amounts, { onConflict: 'bill_id,month' }))
    else if (op.type === 'upsertTransactions') check(await supabase.from('transactions').upsert(op.transactions))
    else if (op.type === 'addCategory') check(await supabase.from('categories').insert({ name: op.name }))
    else if (op.type === 'deleteCategory') check(await supabase.from('categories').delete().eq('name', op.name))
    else if (op.type === 'upsertShoppingLists') check(await supabase.from('shopping_lists').upsert(op.lists))
    else if (op.type === 'deleteShoppingList') check(await supabase.from('shopping_lists').delete().eq('id', op.id))
    else if (op.type === 'upsertShoppingItems') check(await supabase.from('shopping_items').upsert(op.items))
    else if (op.type === 'upsertWishItems') check(await supabase.from('wishlist_items').upsert(op.items))
    else if (op.type === 'deleteWishItem') check(await supabase.from('wishlist_items').delete().eq('id', op.id))
    else if (op.type === 'deleteShoppingItems') check(await supabase.from('shopping_items').delete().in('id', op.ids))
    else if (op.type === 'upsertBankAccounts') check(await supabase.from('bank_accounts').upsert(op.accounts))
    else if (op.type === 'deleteTransaction') check(await supabase.from('transactions').delete().eq('id', op.id))
    else if (op.type === 'deleteHouseAmount')
      check(await supabase.from('house_amounts').delete().eq('bill_id', op.bill_id).eq('month', op.month))
    else if (op.type === 'upsertBudget')
      check(await supabase.from('budgets').upsert({ ...op.budget, updated_at: new Date().toISOString() }, { onConflict: 'category' }))
    else if (op.type === 'deleteBudget') check(await supabase.from('budgets').delete().eq('category', op.category))
    else if (op.type === 'upsertGoals') check(await supabase.from('goals').upsert(op.goals))
    // os aportes da meta saem junto (on delete cascade)
    else if (op.type === 'deleteGoal') check(await supabase.from('goals').delete().eq('id', op.id))
    else if (op.type === 'addContribution') check(await supabase.from('goal_contributions').insert(op.contribution))
    else if (op.type === 'deleteContribution') check(await supabase.from('goal_contributions').delete().eq('id', op.id))
    else if (op.type === 'updatePerson')
      check(await supabase.from('people').update({ name: op.person.name, emails: op.person.emails }).eq('id', op.person.id))
    else if (op.type === 'addPerson') check(await supabase.from('people').insert(op.person))
    else check(await supabase.from('balances').insert(op.balance))
  }
}

/** Se o casal já foi cadastrado; quem ainda não é membro não enxerga a tabela people, por isso a função do banco. */
export async function isCoupleReady(): Promise<boolean> {
  if (!supabase) return demoLoad().people.length > 0
  const { data, error } = await supabase.rpc('couple_ready')
  if (error) throw new Error(error.message)
  return data === true
}

/** Primeiro acesso: quem entrou vira p1; com nome da outra pessoa, ela vira p2. */
export async function setupCouple(myName: string, partnerName: string, partnerEmail: string): Promise<void> {
  const email = partnerEmail.trim().toLowerCase()
  if (!supabase) {
    const people: Person[] = [{ id: 'p1', emails: [DEMO_EMAIL], name: myName.trim() }]
    if (partnerName.trim()) people.push({ id: 'p2', emails: email ? [email] : [], name: partnerName.trim() })
    demoSave({ ...demoLoad(), people })
    return
  }
  const { error } = await supabase.rpc('setup_couple', {
    my_name: myName.trim(),
    partner_name: partnerName.trim() || null,
    partner_email: email || null,
  })
  if (error) throw new Error(error.message)
}

export function resetDemo() {
  try {
    localStorage.removeItem(DEMO_KEY)
  } catch {
    // nada a limpar
  }
}
