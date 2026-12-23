import { useCallback, useEffect, useRef, useState } from 'react'
import { apiAvailable, authClient, isDemo } from '../infra/auth'
import { isCoupleReady, loadAll, persist, setupCouple, type Op } from '../infra/data'
import { DEMO_EMAIL, resetDemo } from '../infra/demo/demoData'
import { fetchBankFeed } from '../infra/bankFeed'
import {
  addMonths,
  allCategories,
  cardCharges,
  currentMonth,
  isPending,
  latestBalance,
  maskDescriptions,
  movementsSince,
  SETTLE_PREFIX,
  todayDate,
  withCardCharges,
  withDay,
  type AdjustRow,
  type Filter,
  type Series,
  type VoucherKind,
} from '../domain/lib'
import { findHouseRepeats, planBankImport } from '../domain/bankImport'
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
  Transaction,
  WishItem,
} from '../domain/types'
import Icon, { type IconName } from '../shared/icons'
import { CardModal, CardsPage } from '../features/cards/Cards'
import { HouseBillModal, HousePage, type BillDraft } from '../features/house/House'
import MonthPicker from '../shared/MonthPicker'
import PersonMenu from '../shared/PersonMenu'
import { PHONE_QUERY, useMediaQuery } from '../shared/useMediaQuery'
import { MovementsPage, TransactionModal, type TransactionDraft } from '../features/movements/Movements'
import { AssistantPage } from '../features/assistant/Assistant'
import { buildAssistantContext } from '../domain/assistantContext'
import { HomePage } from '../features/home/Home'
import { InterestsPage, type InterestActions } from '../features/interests/Interests'
import { useAssistant, type BalanceTarget, type MovementProposal } from '../features/assistant/useAssistant'
import { NotebookPage, type NotebookActions } from '../features/notebook/Notebook'
import { SettingsPage } from '../features/settings/Settings'
import Login from '../features/auth/Login'
import CoupleSetup, { type CoupleDraft } from '../features/auth/CoupleSetup'
import { LogoMark, Wordmark } from '../shared/Logo'
import Overview from '../features/home/Overview'
import SlidingPill from '../shared/SlidingPill'
import Entries from '../features/movements/Entries'
import Goals from '../features/goals/Goals'
import { GOAL_NAME_MAX_CHARS, nextGoalSort, sameGoalName } from '../features/goals/Goals'
import { pathOfView, viewFromPath, type View } from './routes'
import TabBar from './TabBar'
import { lastBankSync, markBankSynced, useAutoBankSync } from './useAutoBankSync'

const NAV_ITEMS: { view: View; icon: IconName; label: string }[] = [
  { view: 'home', icon: 'compass', label: 'Início' },
  { view: 'overview', icon: 'grid', label: 'Visão geral' },
  { view: 'assistant', icon: 'chat', label: 'Assistente' },
  { view: 'movements', icon: 'swap', label: 'Movimentações' },
  { view: 'entries', icon: 'list', label: 'Lançamentos' },
  { view: 'cards', icon: 'card', label: 'Cartões' },
  { view: 'house', icon: 'home', label: 'Casa' },
  { view: 'notebook', icon: 'notebook', label: 'Caderninho' },
  { view: 'interests', icon: 'heart', label: 'Interesses' },
  { view: 'goals', icon: 'target', label: 'Metas' },
  { view: 'settings', icon: 'settings', label: 'Ajustes' },
]

export interface Actions {
  /** id da linha: movimentação prevista ou "fatura:<cartão>" */
  togglePaid: (lineId: string, month: string) => void
  toggleHousePaid: (billId: string, month: string) => void
  addBalance: (person: string, amount: number) => void
  addVoucherBalance: (person: string, amount: number, kind: VoucherKind) => void
  /** grava de uma vez os saldos informados (conta, VR e Flexível); os ausentes ficam como estão */
  updateBalances: (person: string, values: Partial<Record<'account' | VoucherKind, number>>) => void
  /** teto do mês da categoria; valor precisa ser maior que zero (para tirar o teto, use deleteBudget) */
  setBudget: (category: string, amount: number) => void
  deleteBudget: (category: string) => void
  /** cria ou atualiza a meta pelo id */
  upsertGoal: (goal: Goal) => void
  /** exclui a meta e os aportes dela */
  deleteGoal: (id: string) => void
  /** valor negativo é retirada */
  addContribution: (contribution: Omit<GoalContribution, 'id' | 'created_at'>) => void
  deleteContribution: (id: string) => void
}

function initialTheme(): 'light' | 'dark' {
  try {
    const saved = localStorage.getItem('gastos-tema')
    if (saved === 'light' || saved === 'dark') return saved
  } catch {
    // sem preferência salva
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

export default function App() {
  const [email, setEmail] = useState<string | null>(isDemo ? DEMO_EMAIL : null)
  // primeiro nome da conta Google, sugerido no cadastro do casal
  const [googleName, setGoogleName] = useState('')
  // null enquanto não se sabe; só é consultado quando a pessoa não enxerga ninguém em people
  const [coupleReady, setCoupleReady] = useState<boolean | null>(null)
  const [authReady, setAuthReady] = useState(isDemo)
  const [data, setData] = useState<Data | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [view, setViewState] = useState<View>(() => viewFromPath(window.location.pathname))
  const setView = useCallback((next: View) => {
    if (window.location.pathname !== pathOfView(next)) window.history.pushState(null, '', pathOfView(next))
    setViewState(next)
  }, [])
  // voltar e avançar do navegador trocam a aba
  useEffect(() => {
    const onPop = () => setViewState(viewFromPath(window.location.pathname))
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])
  const assistant = useAssistant(view === 'assistant')
  // cada clique no Adicionar da barra aumenta o número; Interesses abre o formulário ao notar a mudança
  const [addRequest, setAddRequest] = useState(0)
  // pergunta que o assistente coloca no campo ao abrir (vinda do fechamento do mês)
  const [assistantDraft, setAssistantDraft] = useState('')
  const clearAssistantDraft = useCallback(() => setAssistantDraft(''), [])
  const [month, setMonth] = useState(currentMonth)
  const [filter, setFilter] = useState<Filter | null>(null)
  const [cardModal, setCardModal] = useState<{ card: Card | null } | null>(null)
  const [billModal, setBillModal] = useState<{ bill: HouseBill | null } | null>(null)
  // initial preenche uma movimentação nova; clearItems são os itens do Caderninho que saem ao salvar
  // boughtId é o interesse que vira comprado quando a movimentação é salva
  const [txModal, setTxModal] = useState<{
    transaction: Transaction | null
    initial?: TransactionDraft
    clearItems?: string[]
    boughtId?: string
  } | null>(null)
  const [theme, setTheme] = useState(initialTheme)
  const [menuOpen, setMenuOpen] = useState(false)
  const isPhone = useMediaQuery(PHONE_QUERY)
  // modo demonstração: esconder as descrições dos pagamentos (para mostrar o app a outras pessoas)
  const [hideDesc, setHideDesc] = useState(() => {
    try {
      return localStorage.getItem('gastos-ocultar-descricoes') === '1'
    } catch {
      return false
    }
  })
  // menu lateral recolhido (só ícones) no desktop; a escolha fica salva
  const [isMenuCollapsed, setIsMenuCollapsed] = useState(() => {
    try {
      return localStorage.getItem('gastos-menu-recolhido') === '1'
    } catch {
      return false
    }
  })
  useEffect(() => {
    try {
      localStorage.setItem('gastos-menu-recolhido', isMenuCollapsed ? '1' : '0')
    } catch {
      // preferência não persistida
    }
  }, [isMenuCollapsed])
  useEffect(() => {
    try {
      localStorage.setItem('gastos-ocultar-descricoes', hideDesc ? '1' : '0')
    } catch {
      // preferência não persistida
    }
  }, [hideDesc])

  // menu do celular: Esc fecha e a página atrás não rola enquanto ele está aberto
  useEffect(() => {
    if (!menuOpen) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setMenuOpen(false)
    document.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    document.getElementById('menu-close')?.focus()
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = ''
      document.getElementById('menu-open')?.focus()
    }
  }, [menuOpen])

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    try {
      localStorage.setItem('gastos-tema', theme)
    } catch {
      // preferência não persistida
    }
  }, [theme])

  useEffect(() => {
    if (!authClient) return
    const firstName = (meta: Record<string, unknown> | undefined) =>
      String(meta?.full_name ?? meta?.name ?? '')
        .trim()
        .split(/\s+/)[0] ?? ''
    authClient.auth.getSession().then(({ data }) => {
      setEmail(data.session?.user.email ?? null)
      setGoogleName(firstName(data.session?.user.user_metadata))
      setAuthReady(true)
    })
    const { data: sub } = authClient.auth.onAuthStateChange((_event, session) => {
      setEmail(session?.user.email ?? null)
      setGoogleName(firstName(session?.user.user_metadata))
    })
    return () => sub.subscription.unsubscribe()
  }, [])

  // uma leitura que cruza com uma gravação pode trazer dado velho: ela espera as gravações e lê depois
  const pendingWrites = useRef(0)
  const writeCount = useRef(0)
  const reloadAfterWrites = useRef(false)

  // a busca no banco demora: o que ela grava parte dos dados de quando a resposta chega
  const latestData = useRef(data)
  useEffect(() => {
    latestData.current = data
  }, [data])
  const runningSync = useRef<Promise<string> | null>(null)
  const [bankSyncedAt, setBankSyncedAt] = useState(lastBankSync)

  const reload = useCallback(async function loadFresh(): Promise<void> {
    if (pendingWrites.current > 0) {
      reloadAfterWrites.current = true
      return
    }
    try {
      const startedAt = writeCount.current
      const loaded = await loadAll()
      if (writeCount.current !== startedAt) return loadFresh()
      setData(loaded)
    } catch (e) {
      setError(`Não foi possível carregar os dados: ${(e as Error).message}`)
    }
  }, [])

  // ninguém visível em people: ou o casal ainda não se cadastrou, ou este e-mail não faz parte dele
  const noPeople = data != null && data.people.length === 0
  useEffect(() => {
    if (!noPeople) return
    isCoupleReady()
      .then(setCoupleReady)
      .catch((e: Error) => setError(`Não foi possível consultar o cadastro: ${e.message}`))
  }, [noPeople])

  async function saveCouple(draft: CoupleDraft) {
    await setupCouple(draft.myName, draft.partnerName, draft.partnerEmail)
    await reload()
  }

  useEffect(() => {
    if (!email) {
      setData(null)
      return
    }
    reload()
    // a outra pessoa ou o MCP podem ter lançado algo: recarrega ao voltar para a aba ou para a janela
    let lastReload = Date.now()
    const onReturn = () => {
      if (document.visibilityState !== 'visible' || Date.now() - lastReload < 2000) return
      lastReload = Date.now()
      reload()
    }
    document.addEventListener('visibilitychange', onReturn)
    window.addEventListener('focus', onReturn)
    return () => {
      document.removeEventListener('visibilitychange', onReturn)
      window.removeEventListener('focus', onReturn)
    }
  }, [email, reload])

  const me = data?.people.find((p) => (p.emails ?? []).some((e) => e.toLowerCase() === email?.toLowerCase()))
  const activeFilter: Filter = filter ?? me?.id ?? 'all'

  /** Aplica a mudança na tela na hora e grava em seguida; se falhar, recarrega depois das gravações em andamento. */
  function apply(ops: Op[], next: Data) {
    setData(next)
    writeCount.current++
    pendingWrites.current++
    persist(ops, next)
      .catch((e: Error) => {
        setError(`Não foi possível salvar: ${e.message}`)
        reloadAfterWrites.current = true
      })
      .finally(() => {
        pendingWrites.current--
        if (pendingWrites.current > 0 || !reloadAfterWrites.current) return
        reloadAfterWrites.current = false
        reload()
      })
  }

  /** Valor da fatura digitado em Cartões: guarda só a parte que não vem das compras no crédito lançadas no app. */
  function setInvoiceAmount(cardId: string, month: string, amount: number | null) {
    if (!data) return
    const prev = data.cardInvoices.find((i) => i.card_id === cardId && i.month === month)
    const base = amount == null ? 0 : Math.max(0, Math.round((amount - cardCharges(data, cardId, month)) * 100) / 100)
    const row: CardInvoice = { card_id: cardId, month, amount: base, paid: prev?.paid ?? false }
    apply([{ type: 'upsertCardInvoices', invoices: [row] }], {
      ...data,
      cardInvoices: [...data.cardInvoices.filter((i) => i !== prev), row],
    })
  }

  function toggleInvoicePaid(cardId: string, month: string) {
    if (!data) return
    const prev = data.cardInvoices.find((i) => i.card_id === cardId && i.month === month)
    // fatura só com compras do app ainda não tem linha: cria com valor 0
    if (!prev && cardCharges(data, cardId, month) === 0) return
    const row: CardInvoice = prev ? { ...prev, paid: !prev.paid } : { card_id: cardId, month, amount: 0, paid: true }
    apply([{ type: 'upsertCardInvoices', invoices: [row] }], {
      ...data,
      cardInvoices: prev ? data.cardInvoices.map((i) => (i === prev ? row : i)) : [...data.cardInvoices, row],
    })
  }

  /** Marca ou desmarca como paga a conta de uma linha (movimentação prevista ou fatura; casa usa toggleHousePaid). */
  function togglePaid(lineId: string, month: string) {
    if (!data) return
    if (lineId.startsWith('fatura:')) return toggleInvoicePaid(lineId.slice('fatura:'.length), month)
    const prev = data.transactions.find((t) => t.id === lineId)
    if (!prev) return
    const today = todayDate()
    // pagar agora: entra no saldo em conta a partir deste momento (e hoje, se vencia mais adiante no mês)
    const row: Transaction = prev.paid
      ? { ...prev, paid: false }
      : {
          ...prev,
          paid: true,
          created_at: new Date().toISOString(),
          date: prev.date > today && prev.date.slice(0, 7) === today.slice(0, 7) ? today : prev.date,
        }
    apply([{ type: 'upsertTransactions', transactions: [row] }], {
      ...data,
      transactions: data.transactions.map((t) => (t === prev ? row : t)),
    })
  }

  function addBalance(person: string, amount: number) {
    if (!data) return
    const balance = { id: crypto.randomUUID(), person, amount, created_at: new Date().toISOString() }
    apply([{ type: 'addBalance', balance }], { ...data, balances: [...data.balances, balance] })
  }

  function addVoucherBalance(person: string, amount: number, kind: VoucherKind) {
    if (!data) return
    const balance = { id: crypto.randomUUID(), person, amount, created_at: new Date().toISOString(), kind }
    const field = kind === 'flex' ? 'flexBalances' : 'voucherBalances'
    apply([{ type: 'addBalance', balance }], { ...data, [field]: [...data[field], balance] })
  }

  function updateBalances(person: string, values: Partial<Record<'account' | VoucherKind, number>>) {
    if (!data) return
    const created_at = new Date().toISOString()
    const make = (amount: number | undefined, kind?: VoucherKind): Balance[] =>
      amount == null ? [] : [{ id: crypto.randomUUID(), person, amount, created_at, ...(kind ? { kind } : {}) }]
    const account = make(values.account)
    const voucher = make(values.voucher, 'voucher')
    const flex = make(values.flex, 'flex')
    const added = [...account, ...voucher, ...flex]
    if (added.length === 0) return
    apply(
      added.map((balance) => ({ type: 'addBalance' as const, balance })),
      {
        ...data,
        balances: [...data.balances, ...account],
        voucherBalances: [...data.voucherBalances, ...voucher],
        flexBalances: [...data.flexBalances, ...flex],
      },
    )
  }

  function setBudget(category: string, amount: number) {
    if (!data) return
    const name = category.trim()
    const value = Math.round(amount * 100) / 100
    if (!name || !(value > 0)) return
    const budget: Budget = { category: name, amount: value }
    apply([{ type: 'upsertBudget', budget }], {
      ...data,
      budgets: [...data.budgets.filter((b) => b.category !== name), budget],
    })
  }

  function deleteBudget(category: string) {
    if (!data) return
    apply([{ type: 'deleteBudget', category }], { ...data, budgets: data.budgets.filter((b) => b.category !== category) })
  }

  function upsertGoal(goal: Goal) {
    if (!data) return
    const exists = data.goals.some((g) => g.id === goal.id)
    apply([{ type: 'upsertGoals', goals: [goal] }], {
      ...data,
      goals: exists ? data.goals.map((g) => (g.id === goal.id ? goal : g)) : [...data.goals, goal],
    })
  }

  function deleteGoal(id: string) {
    if (!data) return
    apply([{ type: 'deleteGoal', id }], {
      ...data,
      goals: data.goals.filter((g) => g.id !== id),
      goalContributions: data.goalContributions.filter((c) => c.goal_id !== id),
    })
  }

  function addContribution(draft: Omit<GoalContribution, 'id' | 'created_at'>) {
    if (!data) return
    const contribution: GoalContribution = { ...draft, id: crypto.randomUUID(), created_at: new Date().toISOString() }
    apply([{ type: 'addContribution', contribution }], { ...data, goalContributions: [...data.goalContributions, contribution] })
  }

  function deleteContribution(id: string) {
    if (!data) return
    apply([{ type: 'deleteContribution', id }], { ...data, goalContributions: data.goalContributions.filter((c) => c.id !== id) })
  }

  /** Valor de um mês de um lançamento que repete (13º em Ajustes); null exclui o mês, mês novo vira mais uma repetição. */
  function setSeriesAmount(series: Series, month: string, amount: number | null) {
    if (!data) return
    const prev = series.rows.find((t) => t.date.startsWith(month))
    if (amount == null || amount <= 0) {
      if (prev) deleteTransactions([prev.id])
      return
    }
    const first = series.rows[0]
    const row: Transaction = prev
      ? { ...prev, amount }
      : {
          ...first,
          id: crypto.randomUUID(),
          date: withDay(month, Number(first.date.slice(8))),
          amount,
          paid: false,
          external_id: null,
          duplicate_hint: null,
          created_at: new Date().toISOString(),
        }
    apply([{ type: 'upsertTransactions', transactions: [row] }], {
      ...data,
      transactions: prev ? data.transactions.map((t) => (t === prev ? row : t)) : [...data.transactions, row],
    })
  }

  function saveCard(card: Card) {
    if (!data) return
    const exists = data.cards.some((c) => c.id === card.id)
    apply([{ type: 'upsertCards', cards: [card] }], {
      ...data,
      cards: exists ? data.cards.map((c) => (c.id === card.id ? card : c)) : [...data.cards, card],
    })
    setCardModal(null)
  }

  function deleteCard(id: string) {
    if (!data) return
    apply([{ type: 'deleteCard', id }], { ...data, cards: data.cards.filter((c) => c.id !== id) })
    setCardModal(null)
  }

  function setHouseAmount(billId: string, month: string, amount: number | null) {
    if (!data) return
    const rest = data.houseAmounts.filter((h) => !(h.bill_id === billId && h.month === month))
    if (amount == null) {
      apply([{ type: 'deleteHouseAmount', bill_id: billId, month }], { ...data, houseAmounts: rest })
      return
    }
    const prev = data.houseAmounts.find((h) => h.bill_id === billId && h.month === month)
    const row: HouseAmount = { bill_id: billId, month, amount, paid: prev?.paid ?? false }
    apply([{ type: 'upsertHouseAmounts', amounts: [row] }], { ...data, houseAmounts: [...rest, row] })
  }

  function toggleHousePaid(billId: string, month: string) {
    if (!data) return
    const prev = data.houseAmounts.find((h) => h.bill_id === billId && h.month === month)
    if (!prev) return
    const row = { ...prev, paid: !prev.paid }
    apply([{ type: 'upsertHouseAmounts', amounts: [row] }], {
      ...data,
      houseAmounts: data.houseAmounts.map((h) => (h === prev ? row : h)),
    })
  }

  function saveBill({ bill, amount, start, repeat }: BillDraft) {
    if (!data) return
    const exists = data.houseBills.some((b) => b.id === bill.id)
    const ops: Op[] = [{ type: 'upsertHouseBills', bills: [bill] }]
    let houseAmounts = data.houseAmounts
    if (!exists && amount != null) {
      const rows: HouseAmount[] = Array.from({ length: repeat }, (_, i) => ({
        bill_id: bill.id,
        month: addMonths(start, i),
        amount,
        paid: false,
      }))
      ops.push({ type: 'upsertHouseAmounts', amounts: rows })
      houseAmounts = [...houseAmounts, ...rows]
    }
    apply(ops, {
      ...data,
      houseBills: exists ? data.houseBills.map((b) => (b.id === bill.id ? bill : b)) : [...data.houseBills, bill],
      houseAmounts,
    })
    setBillModal(null)
  }

  function deleteBill(id: string) {
    if (!data) return
    apply([{ type: 'deleteHouseBill', id }], {
      ...data,
      houseBills: data.houseBills.filter((b) => b.id !== id),
      houseAmounts: data.houseAmounts.filter((h) => h.bill_id !== id),
    })
    setBillModal(null)
  }

  function saveTransaction(list: Transaction[], boughtId = txModal?.boughtId) {
    if (!data) return
    const ids = new Set(list.map((t) => t.id))
    const clear = txModal?.clearItems ?? []
    const ops: Op[] = [{ type: 'upsertTransactions', transactions: list }]
    if (clear.length > 0) ops.push({ type: 'deleteShoppingItems', ids: clear })
    const wish = data.wishlist.find((w) => w.id === boughtId)
    // o interesse guarda o valor pago (parcelas somadas, sem as devoluções entre o casal) e a primeira movimentação criada
    const paid = list.filter((t) => !t.description.startsWith('Devolução'))
    const boughtWish: WishItem | null = wish
      ? { ...wish, bought: true, price: Math.round(paid.reduce((sum, t) => sum + t.amount, 0) * 100) / 100, transaction_id: list[0].id }
      : null
    if (boughtWish) ops.push({ type: 'upsertWishItems', items: [boughtWish] })
    apply(ops, {
      ...data,
      // troca as que já existem (edição) e põe as novas na frente
      transactions: [
        ...list.filter((t) => !data.transactions.some((x) => x.id === t.id)),
        ...data.transactions.map((x) => (ids.has(x.id) ? list.find((t) => t.id === x.id)! : x)),
      ],
      shoppingItems: data.shoppingItems.filter((i) => !clear.includes(i.id)),
      wishlist: boughtWish ? data.wishlist.map((w) => (w.id === boughtWish.id ? boughtWish : w)) : data.wishlist,
    })
    setTxModal(null)
  }

  /** Lançamento que o assistente propôs e a pessoa confirmou. */
  function registerFromAssistant(draft: MovementProposal) {
    if (!me) return
    saveTransaction([
      {
        id: crypto.randomUUID(),
        person: me.id,
        ...draft,
        card_id: null,
        installment_no: null,
        installment_total: null,
        created_at: new Date().toISOString(),
        paid: true,
        series_id: null,
        is_fixed: false,
      },
    ])
  }

  /** Saldo da conta ou do VR que o assistente propôs e a pessoa confirmou. */
  function setBalanceFromAssistant(target: BalanceTarget, amount: number) {
    if (!me) return
    const person = activeFilter === 'all' ? me.id : activeFilter
    if (target === 'vr') addVoucherBalance(person, amount, 'voucher')
    else if (target === 'flexivel') addVoucherBalance(person, amount, 'flex')
    else addBalance(person, amount)
  }

  /** Acerto da casa: Pix de quem pagou menos para quem pagou mais, na categoria Casa. */
  function settleHouse(from: string, to: string, amount: number) {
    const fromName = data?.people.find((p) => p.id === from)?.name
    const toName = data?.people.find((p) => p.id === to)?.name
    const date = month === currentMonth() ? new Date().toLocaleDateString('sv-SE') : `${month}-01`
    const base = {
      amount,
      method: 'pix' as const,
      category: 'Casa',
      card_id: null,
      installment_no: null,
      installment_total: null,
      date,
      created_at: new Date().toISOString(),
      paid: true,
      series_id: null,
      is_fixed: false,
    }
    saveTransaction([
      { ...base, id: crypto.randomUUID(), person: from, direction: 'out', description: `${SETTLE_PREFIX} para ${toName}` },
      { ...base, id: crypto.randomUUID(), person: to, direction: 'in', description: `${SETTLE_PREFIX} de ${fromName}` },
    ])
  }

  function deleteTransactions(ids: string[]) {
    if (!data) return
    // no banco quem guarda o ignorado é o gatilho; aqui a tela e o modo demonstração ficam iguais a ele
    const fromBank = data.transactions.flatMap((x) => (ids.includes(x.id) && x.external_id ? [x.external_id] : []))
    apply([{ type: 'deleteTransactions', ids }], {
      ...data,
      transactions: data.transactions.filter((x) => !ids.includes(x.id)),
      ignoredBankTransactions: [...data.ignoredBankTransactions, ...fromBank],
    })
    setTxModal(null)
  }

  /** As duas são compras de verdade: tira a suspeita. O vazio guarda que a conta da casa já foi conferida. */
  function keepRepeated(id: string) {
    const kept = data?.transactions.find((t) => t.id === id)
    if (kept) saveTransaction([{ ...kept, duplicate_hint: kept.duplicate_hint ? null : '' }])
  }

  /** A movimentação é o pagamento da conta da casa: a conta fica paga e a movimentação sai, sem mudar no saldo em conta. */
  function mergeIntoHouseBill(id: string, billId: string) {
    const payment = data?.transactions.find((t) => t.id === id)
    if (!data || !payment) return
    const month = payment.date.slice(0, 7)
    const transactions = data.transactions.filter((t) => t !== payment)
    const ops: Op[] = [{ type: 'deleteTransactions', ids: [id] }]

    // a prevista que ainda não aconteceu só sai da lista: a conta continua a pagar
    const unpaid = isPending(payment) ? undefined : data.houseAmounts.find((h) => h.bill_id === billId && h.month === month && !h.paid)
    const paid = unpaid && { ...unpaid, paid: true }
    if (paid) ops.push({ type: 'upsertHouseAmounts', amounts: [paid] })

    // o dinheiro saiu da conta: o que a movimentação descontava passa para o saldo informado, na mesma data
    const latest = latestBalance(data, payment.person)
    const moved = movementsSince(data, payment.person, latest) - movementsSince({ ...data, transactions }, payment.person, latest)
    const balances: Balance[] =
      latest && moved !== 0
        ? [
            {
              ...latest,
              id: crypto.randomUUID(),
              amount: Math.round((latest.amount + moved) * 100) / 100,
              created_at: new Date(Date.parse(latest.created_at) + 1000).toISOString(),
            },
          ]
        : []
    ops.push(...balances.map((balance) => ({ type: 'addBalance' as const, balance })))

    apply(ops, {
      ...data,
      transactions,
      houseAmounts: paid ? data.houseAmounts.map((h) => (h === unpaid ? paid : h)) : data.houseAmounts,
      balances: [...data.balances, ...balances],
      ignoredBankTransactions: payment.external_id ? [...data.ignoredBankTransactions, payment.external_id] : data.ignoredBankTransactions,
    })
  }

  /** Reajuste: grava os novos valores mantendo se cada mês estava pago. */
  function applyAdjustment(rows: AdjustRow[]) {
    if (!data) return
    const changed = new Map(rows.map((r) => [r.transaction.id, { ...r.transaction, amount: r.after }]))
    apply([{ type: 'upsertTransactions', transactions: [...changed.values()] }], {
      ...data,
      transactions: data.transactions.map((t) => changed.get(t.id) ?? t),
    })
  }

  /** Busca no banco e grava as contas novas, as movimentações e o saldo; devolve o resumo para a tela. */
  async function importFromBank(): Promise<string> {
    if (!latestData.current) return ''
    const feed = await fetchBankFeed(latestData.current)
    const current = latestData.current
    if (!current) return ''
    const plan = planBankImport(current, feed)
    const ops: Op[] = []
    if (plan.newAccounts.length > 0) ops.push({ type: 'upsertBankAccounts', accounts: plan.newAccounts })
    if (plan.transactions.length > 0 || plan.settled.length > 0) {
      ops.push({ type: 'upsertTransactions', transactions: [...plan.transactions, ...plan.settled] })
    }
    if (plan.paidHouse.length > 0) ops.push({ type: 'upsertHouseAmounts', amounts: plan.paidHouse })
    ops.push(...plan.balances.map((balance) => ({ type: 'addBalance' as const, balance })))
    const settled = new Map(plan.settled.map((t) => [t.id, t]))
    const paidHouse = new Map(plan.paidHouse.map((h) => [`${h.bill_id}:${h.month}`, h]))
    apply(ops, {
      ...current,
      bankAccounts: [...current.bankAccounts, ...plan.newAccounts],
      transactions: [...plan.transactions, ...current.transactions.map((t) => settled.get(t.id) ?? t)],
      houseAmounts: current.houseAmounts.map((h) => paidHouse.get(`${h.bill_id}:${h.month}`) ?? h),
      balances: [...current.balances, ...plan.balances],
    })
    const suspects = plan.transactions.filter((t) => t.duplicate_hint).length
    const parts = [plan.transactions.length === 1 ? '1 movimentação nova' : `${plan.transactions.length} movimentações novas`]
    if (plan.settled.length > 0)
      parts.push(plan.settled.length === 1 ? '1 conta pendente quitada' : `${plan.settled.length} contas pendentes quitadas`)
    if (plan.paidHouse.length > 0)
      parts.push(plan.paidHouse.length === 1 ? '1 conta da casa quitada' : `${plan.paidHouse.length} contas da casa quitadas`)
    if (suspects > 0) parts.push(`${suspects} parecem repetidas`)
    if (plan.unmappedAccounts > 0) parts.push(`${plan.unmappedAccounts} conta(s) sem dono: escolha em Ajustes`)
    if (feed.missingItems > 0) parts.push(`${feed.missingItems} banco(s) não encontrado(s) na Pluggy: confira os PLUGGY_ITEM_IDS`)
    return `${parts.join(', ')}.`
  }

  /** O botão e a sincronização automática dividem a mesma busca, para não importar em dobro. */
  function syncBank(): Promise<string> {
    runningSync.current ??= importFromBank()
      .then((summary) => {
        setBankSyncedAt(markBankSynced())
        return summary
      })
      .finally(() => {
        runningSync.current = null
      })
    return runningSync.current
  }

  function updateBankAccount(account: BankAccount) {
    if (!data) return
    apply([{ type: 'upsertBankAccounts', accounts: [account] }], {
      ...data,
      bankAccounts: data.bankAccounts.map((a) => (a.id === account.id ? account : a)),
    })
  }

  function addCategory(name: string) {
    if (!data) return
    apply([{ type: 'addCategory', name }], { ...data, categories: [...data.categories, name].sort((a, b) => a.localeCompare(b)) })
  }

  function updatePerson(person: Person) {
    if (!data) return
    apply([{ type: 'updatePerson', person }], { ...data, people: data.people.map((p) => (p.id === person.id ? person : p)) })
  }

  /** Quem começou sozinho inclui a outra pessoa do casal. */
  function addPartner(name: string, emails: string[]) {
    if (!data || data.people.some((p) => p.id === 'p2')) return
    const person: Person = { id: 'p2', name, emails }
    apply([{ type: 'addPerson', person }], { ...data, people: [...data.people, person] })
  }

  function deleteCategory(name: string) {
    if (!data) return
    apply([{ type: 'deleteCategory', name }], { ...data, categories: data.categories.filter((c) => c !== name) })
  }

  const interests: InterestActions = {
    save(item) {
      if (!data) return
      const exists = data.wishlist.some((w) => w.id === item.id)
      apply([{ type: 'upsertWishItems', items: [item] }], {
        ...data,
        wishlist: exists ? data.wishlist.map((w) => (w.id === item.id ? item : w)) : [...data.wishlist, item],
      })
    },
    remove(id) {
      if (!data) return
      apply([{ type: 'deleteWishItem', id }], { ...data, wishlist: data.wishlist.filter((w) => w.id !== id) })
    },
    buy(item, list) {
      saveTransaction(list, item.id)
    },
    toGoal(item) {
      if (!data || item.price == null || item.price <= 0) return
      const name = item.name.trim().slice(0, GOAL_NAME_MAX_CHARS)
      // clicar de novo só abre a meta que já existe
      if (!data.goals.some((g) => sameGoalName(g.name, name))) {
        upsertGoal({
          id: crypto.randomUUID(),
          name,
          target: item.price,
          deadline: null,
          sort: nextGoalSort(data.goals),
          created_at: new Date().toISOString(),
        })
      }
      setView('goals')
    },
  }

  /** Pedido feito na tela inicial: abre o assistente numa conversa nova já com a pergunta. */
  function askFromHome(question: string) {
    setView('assistant')
    if (!data || !apiAvailable) return
    assistant.clear()
    assistant.send(question, buildAssistantContext(data, month, activeFilter), allCategories(data))
  }

  /** Abre o assistente numa conversa nova com a pergunta no campo, para revisar antes de enviar. */
  function draftForAssistant(question: string) {
    assistant.clear()
    setAssistantDraft(question)
    setView('assistant')
  }

  const notebook: NotebookActions = {
    saveList(list) {
      if (!data) return
      const exists = data.shoppingLists.some((l) => l.id === list.id)
      apply([{ type: 'upsertShoppingLists', lists: [list] }], {
        ...data,
        shoppingLists: exists ? data.shoppingLists.map((l) => (l.id === list.id ? list : l)) : [...data.shoppingLists, list],
      })
    },
    deleteList(id) {
      if (!data) return
      apply([{ type: 'deleteShoppingList', id }], {
        ...data,
        shoppingLists: data.shoppingLists.filter((l) => l.id !== id),
        shoppingItems: data.shoppingItems.filter((i) => i.list_id !== id),
      })
    },
    saveItems(items) {
      if (!data) return
      const byId = new Map(items.map((i) => [i.id, i]))
      const kept = data.shoppingItems.map((i) => byId.get(i.id) ?? i)
      const added = items.filter((i) => !data.shoppingItems.some((x) => x.id === i.id))
      apply([{ type: 'upsertShoppingItems', items }], { ...data, shoppingItems: [...kept, ...added] })
    },
    deleteItems(ids) {
      if (!data) return
      apply([{ type: 'deleteShoppingItems', ids }], { ...data, shoppingItems: data.shoppingItems.filter((i) => !ids.includes(i.id)) })
    },
    launch(list, items) {
      if (!data) return
      const amount = items.reduce((t, i) => t + (i.price ?? 0), 0)
      const category = allCategories(data).includes(list.name) ? list.name : 'Mercado'
      setTxModal({ transaction: null, initial: { description: list.name, amount, category }, clearItems: items.map((i) => i.id) })
    },
    refresh: reload,
  }

  const themeToggle = (
    <div className="theme-toggle" role="group" aria-label="Tema">
      <SlidingPill activeKey={theme} />
      <button aria-pressed={theme === 'light'} aria-label="Tema claro" onClick={() => setTheme('light')}>
        <Icon name="sun" size={14} />
      </button>
      <button aria-pressed={theme === 'dark'} aria-label="Tema escuro" onClick={() => setTheme('dark')}>
        <Icon name="moon" size={14} />
      </button>
    </div>
  )

  useAutoBankSync(data, syncBank, setError)

  if (!authReady) return <div className="center muted">Carregando…</div>
  if (!email) return <Login themeToggle={themeToggle} />
  if (!data) return <div className="center muted">{error ?? 'Carregando…'}</div>

  const signOut = () => authClient?.auth.signOut()

  if (noPeople && coupleReady !== true) {
    if (coupleReady === null) return <div className="center muted">{error ?? 'Carregando…'}</div>
    return (
      <CoupleSetup
        myEmail={email}
        suggestedName={googleName}
        themeToggle={themeToggle}
        onSave={saveCouple}
        onSignOut={authClient ? signOut : undefined}
      />
    )
  }

  if (!me) {
    return (
      <div className="center">
        <div className="card login">
          <h1>E-mail não autorizado</h1>
          <p className="muted">
            {email} não está na lista de pessoas deste painel. Adicione o e-mail na tabela
            <code> people</code> do Supabase ou entre com outra conta.
          </p>
          <button className="btn primary" onClick={signOut}>
            Sair
          </button>
        </div>
      </div>
    )
  }

  // o que as telas exibem; os modais sempre recebem os dados reais (pelo id)
  const charged = withCardCharges(data)
  const shown = isDemo && hideDesc ? maskDescriptions(charged) : charged
  const realBill = (bill: HouseBill | null) => (bill && data.houseBills.find((b) => b.id === bill.id)) ?? bill

  // o botão Adicionar (na barra de cima; no celular, na de abas): em Interesses, um interesse; em Metas, uma meta; nas demais, uma movimentação
  const addAction =
    view === 'interests'
      ? { label: 'Adicionar interesse', run: () => setAddRequest((n) => n + 1) }
      : view === 'goals'
        ? { label: 'Adicionar meta', run: () => setAddRequest((n) => n + 1) }
        : { label: 'Adicionar movimentação', run: () => setTxModal({ transaction: null }) }

  const actions: Actions = {
    togglePaid,
    toggleHousePaid,
    addBalance,
    addVoucherBalance,
    updateBalances,
    setBudget,
    deleteBudget,
    upsertGoal,
    deleteGoal,
    addContribution,
    deleteContribution,
  }
  const other = data.people.find((p) => p.id !== me.id)
  const isSolo = !other
  /** escolher uma opção no menu do celular também fecha o menu */
  const pick = (fn: () => void) => () => {
    fn()
    setMenuOpen(false)
  }

  return (
    <div className={`shell ${isMenuCollapsed ? 'menu-collapsed' : ''}`}>
      <header className="mobilebar">
        <strong className="mobilebar-title">
          <button className="logo-link" aria-label="OurCosts, ir para o início" onClick={() => setView('home')}>
            <LogoMark size={28} />
            <Wordmark />
          </button>
        </strong>
        {themeToggle}
      </header>
      {menuOpen && <div className="menu-backdrop" onClick={() => setMenuOpen(false)} aria-hidden="true" />}

      <aside id="menu" className={`sidebar ${menuOpen ? 'open' : ''}`} aria-label="Menu" aria-hidden={isPhone && !menuOpen}>
        <div className="sidebar-top">
          <button className="lockup sidebar-logo logo-link" aria-label="OurCosts, ir para o início" onClick={pick(() => setView('home'))}>
            <LogoMark size={32} />
            <Wordmark />
          </button>
          <button
            className="icon-btn ghost menu-collapse"
            aria-label={isMenuCollapsed ? 'Expandir menu' : 'Recolher menu'}
            aria-expanded={!isMenuCollapsed}
            onClick={() => setIsMenuCollapsed(!isMenuCollapsed)}
          >
            <Icon name="panel" size={18} />
          </button>
        </div>
        <div className="brand">
          <div className="avatars">
            {data.people.map((p) => (
              <span key={p.id} className={`avatar ${p.id}`}>
                {p.name[0]}
              </span>
            ))}
          </div>
          <div className="brand-text">
            <strong>{other ? `${me.name} & ${other.name}` : me.name}</strong>
            <small>{isSolo ? 'Finanças pessoais' : 'Finanças em casal'}</small>
          </div>
          <button id="menu-close" className="icon-btn ghost menu-close" aria-label="Fechar menu" onClick={() => setMenuOpen(false)}>
            <Icon name="panel" size={18} />
          </button>
        </div>

        <nav>
          <span className="nav-label">Menu</span>
          {NAV_ITEMS.map((item) => (
            <button
              key={item.view}
              className={view === item.view ? 'active' : ''}
              aria-label={item.label}
              title={item.label}
              onClick={pick(() => setView(item.view))}
            >
              <Icon name={item.icon} /> <span className="nav-text">{item.label}</span>
            </button>
          ))}
        </nav>

        <div className="sidebar-foot">
          <div className="theme-row">
            <span>
              <Icon name={theme === 'dark' ? 'moon' : 'sun'} /> Tema
            </span>
            {themeToggle}
          </div>
          <div className="user">
            <span className={`avatar ${me.id}`}>{me.name[0]}</span>
            <div className="user-text">
              <strong>{me.name}</strong>
              <small>{isDemo ? (import.meta.env.DEV ? 'Modo local' : 'Modo demonstração') : email}</small>
            </div>
          </div>
          {isDemo ? (
            <>
              <label className="switch">
                <input type="checkbox" checked={hideDesc} onChange={(e) => setHideDesc(e.target.checked)} />
                Ocultar descrições
              </label>
              <button
                className="btn ghost restore"
                onClick={() => {
                  resetDemo()
                  reload()
                }}
              >
                Restaurar dados de exemplo
              </button>
            </>
          ) : (
            <button className="btn ghost" aria-label="Sair" title="Sair" onClick={signOut}>
              <Icon name="logout" /> <span className="nav-text">Sair</span>
            </button>
          )}
        </div>
      </aside>

      <main>
        <header className="topbar card">
          <div className="month-nav">
            <button aria-label="Mês anterior" onClick={() => setMonth(addMonths(month, -1))}>
              <Icon name="left" size={18} />
            </button>
            <button aria-label="Próximo mês" onClick={() => setMonth(addMonths(month, 1))}>
              <Icon name="right" size={18} />
            </button>
            <MonthPicker month={month} onChange={setMonth} />
            {month !== currentMonth() && (
              <button className="btn ghost" onClick={() => setMonth(currentMonth())}>
                Hoje
              </button>
            )}
          </div>
          <div className="topbar-tools">
            {!isSolo && (
              <div className="profile-switch" role="group" aria-label="De quem">
                <SlidingPill activeKey={activeFilter} />
                {data.people.map((p) => (
                  <button
                    key={p.id}
                    className={activeFilter === p.id ? 'active' : ''}
                    aria-pressed={activeFilter === p.id}
                    onClick={() => setFilter(p.id)}
                  >
                    <span className={`avatar ${p.id}`}>{p.name[0]}</span> {p.name}
                  </button>
                ))}
                <button
                  className={activeFilter === 'all' ? 'active' : ''}
                  aria-pressed={activeFilter === 'all'}
                  onClick={() => setFilter('all')}
                >
                  <span className="avatars">
                    {data.people.map((p) => (
                      <span key={p.id} className={`avatar ${p.id}`} />
                    ))}
                  </span>{' '}
                  Casal
                </button>
              </div>
            )}
            {themeToggle}
          </div>
          {!isSolo && <PersonMenu people={data.people} filter={activeFilter} onChange={setFilter} />}
          {!isPhone && (
            <button className="btn primary" aria-label={addAction.label} onClick={addAction.run}>
              <Icon name="plus" /> Adicionar
            </button>
          )}
        </header>

        {isDemo && (
          <div className="banner">
            {import.meta.env.DEV
              ? 'Modo local: os dados ficam só neste navegador e o banco de produção não é usado. Para ligar no banco, defina VITE_USE_REMOTE_DB=true no .env.'
              : 'Modo demonstração: os dados ficam só neste navegador. Configure o Supabase (veja o README) para ativar o login por e-mail e compartilhar com a outra pessoa.'}
          </div>
        )}
        {error && (
          <div className="banner error" role="alert">
            {error}{' '}
            <button className="btn ghost" onClick={() => setError(null)}>
              Fechar
            </button>
          </div>
        )}

        <div key={view} className="t-page-enter">
          {view === 'home' ? (
            <HomePage data={shown} month={month} filter={activeFilter} name={me.name} onOpen={setView} onAsk={askFromHome} />
          ) : view === 'overview' ? (
            <Overview
              data={shown}
              month={month}
              filter={activeFilter}
              actions={actions}
              onMonth={setMonth}
              onEditCard={(card) => setCardModal({ card })}
              onOpen={setView}
              onSettle={settleHouse}
              onAsk={draftForAssistant}
            />
          ) : view === 'notebook' ? (
            <NotebookPage data={data} me={me.id} actions={notebook} />
          ) : view === 'interests' ? (
            <InterestsPage data={data} me={me.id} actions={interests} addRequest={addRequest} />
          ) : view === 'goals' ? (
            <Goals data={data} actions={actions} filter={activeFilter} me={me.id} addRequest={addRequest} />
          ) : view === 'assistant' ? (
            <AssistantPage
              data={data}
              month={month}
              filter={activeFilter}
              name={me.name}
              chat={assistant}
              actions={{ togglePaid, toggleHousePaid }}
              onRegister={registerFromAssistant}
              onSetBalance={setBalanceFromAssistant}
              draft={assistantDraft}
              onDraftUsed={clearAssistantDraft}
            />
          ) : view === 'settings' ? (
            <SettingsPage
              data={data}
              myEmail={email}
              actions={{ applyAdjustment, setSeriesAmount, addCategory, deleteCategory, updateBankAccount, updatePerson, addPartner }}
            />
          ) : view === 'movements' ? (
            <MovementsPage
              data={shown}
              month={month}
              filter={activeFilter}
              onEdit={(t) => setTxModal({ transaction: data.transactions.find((x) => x.id === t.id) ?? t })}
              onOpen={setView}
              houseRepeats={findHouseRepeats(data, month)}
              repeated={{ remove: (id) => deleteTransactions([id]), keep: keepRepeated, mergeIntoHouse: mergeIntoHouseBill }}
              onSyncBank={apiAvailable ? syncBank : undefined}
              bankSyncedAt={bankSyncedAt}
            />
          ) : view === 'house' ? (
            <HousePage
              data={shown}
              month={month}
              actions={{
                setAmount: setHouseAmount,
                togglePaid: toggleHousePaid,
                edit: (bill) => setBillModal({ bill: realBill(bill) }),
                editPurchase: (purchase) => setTxModal({ transaction: data.transactions.find((x) => x.id === purchase.id) ?? purchase }),
              }}
            />
          ) : view === 'cards' ? (
            <CardsPage
              data={shown}
              cards={data.cards.filter((c) => activeFilter === 'all' || c.person === activeFilter)}
              month={month}
              onEdit={(card) => setCardModal({ card })}
              invoices={{ setAmount: setInvoiceAmount, togglePaid: toggleInvoicePaid }}
            />
          ) : (
            <Entries data={shown} month={month} filter={activeFilter} onOpen={setView} />
          )}
        </div>
      </main>

      {isPhone && (
        <TabBar
          view={view}
          addLabel={addAction.label}
          isMenuOpen={menuOpen}
          onOpen={(next) => {
            setView(next)
            window.scrollTo(0, 0)
          }}
          onAdd={addAction.run}
          onMore={() => setMenuOpen(true)}
        />
      )}

      {txModal && (
        <TransactionModal
          transaction={txModal.transaction}
          initial={txModal.initial}
          data={data}
          people={data.people}
          defaultPerson={txModal.initial || activeFilter === 'all' ? me.id : activeFilter}
          defaultDate={txModal.initial || month === currentMonth() ? new Date().toLocaleDateString('sv-SE') : `${month}-01`}
          onSave={saveTransaction}
          onDelete={deleteTransactions}
          onClose={() => setTxModal(null)}
        />
      )}
      {billModal && (
        <HouseBillModal
          bill={billModal.bill}
          data={data}
          defaultMonth={month}
          onSave={saveBill}
          onDelete={deleteBill}
          onClose={() => setBillModal(null)}
        />
      )}
      {cardModal && (
        <CardModal
          card={cardModal.card}
          data={data}
          people={data.people}
          defaultPerson={activeFilter === 'all' ? me.id : activeFilter}
          onSave={saveCard}
          onDelete={deleteCard}
          onClose={() => setCardModal(null)}
        />
      )}
    </div>
  )
}
