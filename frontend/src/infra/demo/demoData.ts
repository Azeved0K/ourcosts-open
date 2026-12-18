// Modo demonstração: dados de exemplo salvos só no navegador (localStorage), sem login e sem API.
import { buildSeed } from './seed'
import type { Budget, Data, Goal, GoalContribution, Person, ShoppingList, Transaction, WishItem } from '../../domain/types'

const DEMO_KEY = 'gastos-casal-demo-v1'

/** E-mail de quem usa o modo demonstração (não há login). */
export const DEMO_EMAIL = 'voce@exemplo.com'

export function demoLoad(): Data {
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
      if (!saved.ignoredBankTransactions) saved.ignoredBankTransactions = []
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
    ignoredBankTransactions: [],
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

export function demoSave(data: Data) {
  try {
    localStorage.setItem(DEMO_KEY, JSON.stringify(data))
  } catch {
    // sem armazenamento, as mudanças valem só até recarregar
  }
}

export function demoCoupleReady(): boolean {
  return demoLoad().people.length > 0
}

export function demoSetupCouple(myName: string, partnerName: string, partnerEmail: string): void {
  const email = partnerEmail.trim().toLowerCase()
  const people: Person[] = [{ id: 'p1', emails: [DEMO_EMAIL], name: myName.trim() }]
  if (partnerName.trim()) people.push({ id: 'p2', emails: email ? [email] : [], name: partnerName.trim() })
  demoSave({ ...demoLoad(), people })
}

export function resetDemo() {
  try {
    localStorage.removeItem(DEMO_KEY)
  } catch {
    // nada a limpar
  }
}
