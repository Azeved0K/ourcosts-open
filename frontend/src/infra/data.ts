// Dados do painel: no modo demonstração ficam no navegador; no modo real passam pelo backend (/api/data e /api/couple).
import { isDemo } from './auth'
import { demoCoupleReady, demoLoad, demoSave, demoSetupCouple } from './demo/demoData'
import { apiGet, apiSend } from './http'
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
} from '../domain/types'

/** Mudança exata que o backend aplica (contrato de POST /api/data). */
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

interface DataRepository {
  load(): Promise<Data>
  /** `next` é o estado já atualizado na tela; o modo demonstração grava ele inteiro. */
  persist(ops: Op[], next: Data): Promise<void>
  coupleReady(): Promise<boolean>
  setupCouple(myName: string, partnerName: string, partnerEmail: string): Promise<void>
}

const apiRepository: DataRepository = {
  load: () => apiGet<Data>('/api/data'),
  async persist(ops) {
    if (ops.length > 0) await apiSend('/api/data', 'POST', { ops })
  },
  coupleReady: async () => (await apiGet<{ ready: boolean }>('/api/couple')).ready,
  setupCouple: (myName, partnerName, partnerEmail) => apiSend('/api/couple', 'POST', { myName, partnerName, partnerEmail }),
}

const demoRepository: DataRepository = {
  load: async () => demoLoad(),
  persist: async (_ops, next) => demoSave(next),
  coupleReady: async () => demoCoupleReady(),
  setupCouple: async (myName, partnerName, partnerEmail) => demoSetupCouple(myName, partnerName, partnerEmail),
}

const repository = isDemo ? demoRepository : apiRepository

export const loadAll = () => repository.load()
export const persist = (ops: Op[], next: Data) => repository.persist(ops, next)
/** Se o casal já foi cadastrado. */
export const isCoupleReady = () => repository.coupleReady()
/** Primeiro acesso: quem entrou vira p1; com nome da outra pessoa, ela vira p2. */
export const setupCouple = (myName: string, partnerName: string, partnerEmail: string) =>
  repository.setupCouple(myName, partnerName, partnerEmail)
