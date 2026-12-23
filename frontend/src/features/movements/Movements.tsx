import { useRef, useState, type FormEvent, type ReactElement } from 'react'
import BigMoney from '../../shared/BigMoney'
import CategoryPicker from '../../shared/CategoryPicker'
import Icon from '../../shared/icons'
import { PHONE_QUERY, useMediaQuery } from '../../shared/useMediaQuery'
import MovementFilters from './MovementFilters'
import RepeatNotice, { type RepeatActions } from './RepeatNotice'
import {
  allCategories,
  categoriesByUse,
  fmt,
  houseAmountOf,
  houseShare,
  invoiceMonth,
  isPending,
  METHODS,
  money,
  monthName,
  monthTransactions,
  parseMoney,
  shiftMonth,
  todayDate,
  touchesAccount,
  withDay,
  type Filter,
} from '../../domain/lib'
import type { HomeTarget } from '../home/Home'
import type { Data, Method, Person, Transaction } from '../../domain/types'

/** Divide o total em parcelas mensais (em centavos; a sobra vai para a primeira), uma movimentação por mês. */
export function installmentRows(
  base: Omit<Transaction, 'id' | 'created_at' | 'date' | 'amount' | 'installment_no' | 'installment_total'>,
  total: number,
  parts: number,
  date: string,
): Transaction[] {
  const cents = Math.round(total * 100)
  const each = Math.floor(cents / parts)
  const extra = cents - each * parts
  const now = new Date().toISOString()
  return Array.from({ length: parts }, (_, i) => ({
    ...base,
    id: crypto.randomUUID(),
    created_at: now,
    date: shiftMonth(date, i),
    amount: (each + (i === 0 ? extra : 0)) / 100,
    installment_no: i + 1,
    installment_total: parts,
  }))
}

const invoiceLabel = (m: string) => `${monthName(m).toLowerCase()} de ${m.slice(0, 4)}`

const methodLabel = (m: Method) => METHODS.find((x) => x.id === m)?.label ?? m

const PAGE_SIZE = 10

/** Minúsculas e sem acento, para a busca achar "cafe" em "Café". */
const fold = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()

function dayLabel(date: string): string {
  const d = new Date(`${date}T12:00:00`)
  const text = d.toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long' })
  return text.charAt(0).toUpperCase() + text.slice(1)
}

interface BillInfo {
  name: string
  tag: 'Fatura' | 'Casa'
  amount: number
  paid: boolean
  person: string | null
  target: HomeTarget
}

/** Há quanto tempo o banco foi lido neste aparelho. */
function syncedLabel(at: number): string {
  if (at === 0) return 'Banco ainda não sincronizado neste aparelho'
  const minutes = Math.floor((Date.now() - at) / 60_000)
  if (minutes < 1) return 'Banco sincronizado agora'
  if (minutes < 60) return `Banco sincronizado há ${minutes} min`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `Banco sincronizado há ${hours} h`
  const days = Math.floor(hours / 24)
  return `Banco sincronizado há ${days} ${days === 1 ? 'dia' : 'dias'}`
}

/** Linha da lista: uma movimentação, ou a fatura de um cartão ou conta da casa (abrem a aba delas e não somam no gasto). */
type MovementRow =
  | { key: string; date: string; transaction: Transaction; bill?: undefined }
  | { key: string; date: string; transaction?: undefined; bill: BillInfo }

const dueDate = (month: string, day: number | null) => (day == null ? '' : withDay(month, day))

/** Dia da linha, ou o grupo do fim da lista quando a conta não tem vencimento. */
const groupOf = (row: MovementRow) => row.date || (row.bill?.tag === 'Casa' ? 'casa-sem-dia' : 'fatura-sem-dia')

function groupLabel(group: string): string {
  if (group === 'casa-sem-dia') return 'Contas da casa sem dia de vencimento'
  if (group === 'fatura-sem-dia') return 'Faturas sem dia de vencimento'
  return dayLabel(group)
}

/** Faturas dos cartões e contas da casa do mês, na data do vencimento (vazia quando não há dia). */
function billRows(data: Data, month: string, filter: Filter): MovementRow[] {
  const invoices = data.cards
    .filter((c) => filter === 'all' || c.person === filter)
    .flatMap((card): MovementRow[] => {
      const invoice = data.cardInvoices.find((i) => i.card_id === card.id && i.month === month)
      if (!invoice || invoice.amount === 0) return []
      const bill: BillInfo = {
        name: `Fatura ${card.name}`,
        tag: 'Fatura',
        amount: invoice.amount,
        paid: invoice.paid,
        person: card.person,
        target: 'cards',
      }
      return [{ key: `fatura:${card.id}`, date: dueDate(month, card.due_day), bill }]
    })
  const house = data.houseBills.flatMap((houseBill): MovementRow[] => {
    const h = data.houseAmounts.find((x) => x.bill_id === houseBill.id && x.month === month)
    const share = filter === 'all' ? 1 : houseShare(houseBill.share, filter)
    if (!h || share <= 0) return []
    const bill: BillInfo = {
      name: houseBill.name,
      tag: 'Casa',
      amount: filter === 'all' ? h.amount : houseAmountOf(houseBill, h.amount, filter),
      paid: h.paid,
      person: null,
      target: 'house',
    }
    return [{ key: `casa:${houseBill.id}`, date: dueDate(month, houseBill.due_day), bill }]
  })
  return [...invoices, ...house]
}

/** Aba Movimentações: tudo do mês (compras, Pix, contas fixas, rendas), mais faturas e casa só para consulta. */
export function MovementsPage({
  data,
  month,
  filter,
  houseRepeats,
  repeated,
  onEdit,
  onOpen,
  onSyncBank,
  bankSyncedAt,
}: {
  data: Data
  month: string
  filter: Filter
  /** id da movimentação e da conta da casa que ela parece pagar */
  houseRepeats: Map<string, string>
  repeated: RepeatActions
  onEdit: (t: Transaction) => void
  onOpen: (target: HomeTarget) => void
  /** ausente quando as funções de /api não rodam (modo demonstração publicado) */
  onSyncBank?: () => Promise<string>
  bankSyncedAt: number
}) {
  const isPhone = useMediaQuery(PHONE_QUERY)
  const today = todayDate()
  const all = monthTransactions(data, month, filter)
  // os totais e os gráficos contam só o que já aconteceu
  const done = all.filter((t) => !isPending(t, today))
  const pendingCount = all.length - done.length
  const [isSyncing, setIsSyncing] = useState(false)
  const [syncResult, setSyncResult] = useState<{ text: string; isError: boolean } | null>(null)
  // categoria escolhida nos filtros: a lista mostra só as movimentações dela
  const [pickedCategory, setPickedCategory] = useState<string | null>(null)
  const categoryFilter = pickedCategory && all.some((t) => t.category === pickedCategory) ? pickedCategory : null
  const [query, setQuery] = useState('')
  const [methodFilter, setMethodFilter] = useState<Method | ''>('')
  const [directionFilter, setDirectionFilter] = useState<Transaction['direction'] | ''>('')
  const [filtersOpen, setFiltersOpen] = useState(false)
  const search = fold(query.trim())
  // sem nenhuma para resolver, a faixa some e a lista volta a mostrar tudo
  const isRepeated = (t: Transaction) => Boolean(t.duplicate_hint) || houseRepeats.has(t.id)
  const repeatedCount = all.filter(isRepeated).length
  const [wantsRepeated, setWantsRepeated] = useState(false)
  const onlyRepeated = wantsRepeated && repeatedCount > 0
  const activeFilters = [categoryFilter, methodFilter, directionFilter].filter(Boolean).length
  const hasFilters = Boolean(search || categoryFilter || methodFilter || directionFilter)
  const matchesRow = ({ transaction: t, bill }: MovementRow) =>
    t
      ? (!onlyRepeated || isRepeated(t)) &&
        (!categoryFilter || t.category === categoryFilter) &&
        (!methodFilter || t.method === methodFilter) &&
        (!directionFilter || t.direction === directionFilter) &&
        (!search || fold(t.description).includes(search))
      : !onlyRepeated &&
        (!categoryFilter || (bill.tag === 'Casa' && categoryFilter === 'Casa')) &&
        (!methodFilter || (bill.tag === 'Fatura' && methodFilter === 'credito')) &&
        directionFilter !== 'in' &&
        (!search || fold(bill.name).includes(search))
  const rows: MovementRow[] = [...all.map((t) => ({ key: t.id, date: t.date, transaction: t })), ...billRows(data, month, filter)]
  const list = rows.filter(matchesRow).sort((x, y) => y.date.localeCompare(x.date))
  const monthCategories = [...new Set(all.map((t) => t.category))].sort((a, b) => a.localeCompare(b, 'pt-BR'))
  // a página volta para a 1 quando muda o mês, a pessoa ou qualquer filtro
  const listKey = `${month}|${filter}|${categoryFilter ?? ''}|${methodFilter}|${directionFilter}|${search}|${onlyRepeated}`
  const [pageState, setPageState] = useState({ key: listKey, page: 1 })
  const listTop = useRef<HTMLElement>(null)
  const pageCount = Math.max(1, Math.ceil(list.length / PAGE_SIZE))
  const page = Math.min(pageState.key === listKey ? pageState.page : 1, pageCount)
  // no celular a página seguinte entra embaixo das que já estão na tela
  const pageFirst = isPhone ? 0 : (page - 1) * PAGE_SIZE
  const pageItems = list.slice(pageFirst, page * PAGE_SIZE)
  const out = done.filter((t) => t.direction === 'out')
  const totalOut = out.reduce((s, t) => s + t.amount, 0)
  const totalIn = done.filter((t) => t.direction === 'in').reduce((s, t) => s + t.amount, 0)
  const fromAccount = out.filter(touchesAccount).reduce((s, t) => s + t.amount, 0)
  const onCredit = out.filter((t) => t.method === 'credito').reduce((s, t) => s + t.amount, 0)

  const elsewhere = out.filter((t) => t.method !== 'credito' && !touchesAccount(t)).reduce((s, t) => s + t.amount, 0)
  const totals = [
    { label: 'Saiu da conta', value: fromAccount },
    { label: 'No crédito', value: onCredit },
    ...(elsewhere > 0 ? [{ label: 'Vale e outras contas', value: elsewhere }] : []),
    { label: 'Entrou', value: totalIn, className: 'pos' },
  ]

  const groups = [...new Set(pageItems.map(groupOf))]
  const profileLabel = filter === 'all' ? 'Casal' : data.people.find((p) => p.id === filter)?.name
  const person = (id: string) => data.people.find((p) => p.id === id)
  const cardName = (id: string | null) => data.cards.find((c) => c.id === id)?.name

  function goToPage(next: number) {
    setPageState({ key: listKey, page: next })
    if (!isPhone) listTop.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  /** Quantas movimentações e quanto foi gasto no dia inteiro, mesmo que ele continue na outra página. */
  function daySummary(group: string) {
    const ofDay = list.flatMap((r) => (r.transaction && r.date === group ? [r.transaction] : []))
    if (ofDay.length === 0) return null
    const spent = ofDay.filter((t) => t.direction === 'out' && !isPending(t, today)).reduce((s, t) => s + t.amount, 0)
    return (
      <span className="movement-day-total">
        {ofDay.length} {ofDay.length === 1 ? 'movimentação' : 'movimentações'}
        {spent > 0 && (
          <>
            {' · '}
            <b>− {money(spent)}</b>
          </>
        )}
      </span>
    )
  }

  function transactionRow(t: Transaction) {
    const pending = isPending(t, today)
    const card = t.method === 'credito' ? cardName(t.card_id) : undefined
    const payment = card ? `Cartão ${card}` : methodLabel(t.method)
    const origin = t.external_id ? 'Pluggy' : 'Manual'
    const extras = [
      t.installment_total != null && `parcela ${t.installment_no}/${t.installment_total}`,
      t.series_id != null && 'todo mês',
      t.outside_account && 'fora da conta',
    ].filter(Boolean)
    return (
      <button className={`movement-row ${pending ? 'pending' : ''}`} onClick={() => onEdit(t)}>
        <span className="name">
          {filter === 'all' && <span className={`dot ${t.person}`} title={person(t.person)?.name} />}
          <span>
            <span className="movement-title">
              {t.description}
              {pending && <em className="tag warn">{t.direction === 'in' ? 'A receber' : 'Pendente'}</em>}
              {t.is_fixed && <em className="tag tag-fixed">Fixo</em>}
            </span>
            <small className="movement-meta">{[t.category, payment, ...extras, origin].join(' · ')}</small>
            {extras.length > 0 && <small className="movement-cell">{extras.join(' · ')}</small>}
          </span>
        </span>
        <span className="movement-cell">
          <em className="tag">{t.category}</em>
        </span>
        <span className="movement-cell">{payment}</span>
        <span className="movement-cell">{origin}</span>
        <strong className={t.direction === 'in' ? 'pos' : ''}>
          {t.direction === 'in' ? '+ ' : '− '}
          {money(t.amount)}
        </strong>
      </button>
    )
  }

  function billRow(bill: BillInfo) {
    const note = `${bill.tag === 'Fatura' ? 'Soma das compras no crédito' : 'Parte na conta da casa'} · não entra no total`
    return (
      <button
        className={`movement-row ${bill.paid ? '' : 'pending'}`}
        onClick={() => onOpen(bill.target)}
        title={`Abrir ${bill.tag === 'Fatura' ? 'Cartões' : 'Casa'}`}
      >
        <span className="name">
          {filter === 'all' && bill.person && <span className={`dot ${bill.person}`} title={person(bill.person)?.name} />}
          <span>
            <span className="movement-title">
              {bill.name}
              <em className="tag movement-meta">{bill.tag}</em>
              {!bill.paid && <em className="tag warn">Pendente</em>}
            </span>
            <small className="movement-meta">{note}</small>
          </span>
        </span>
        <span className="movement-cell">
          <em className="tag">{bill.tag}</em>
        </span>
        <span className="movement-cell wide">{note}</span>
        <strong>− {money(bill.amount)}</strong>
      </button>
    )
  }

  function repeatNotice(t: Transaction) {
    const billId = houseRepeats.get(t.id)
    const billName = data.houseBills.find((b) => b.id === billId)?.name
    if (t.duplicate_hint) return <RepeatNotice transaction={t} actions={repeated} />
    return billId && billName ? <RepeatNotice transaction={t} houseBill={{ id: billId, name: billName }} actions={repeated} /> : null
  }

  async function syncBank() {
    if (!onSyncBank) return
    setIsSyncing(true)
    setSyncResult(null)
    try {
      setSyncResult({ text: await onSyncBank(), isError: false })
    } catch (e) {
      setSyncResult({ text: (e as Error).message, isError: true })
    } finally {
      setIsSyncing(false)
    }
  }

  return (
    <div className="house-page roomy">
      <section className="card movements-summary">
        <div className="ov-head">
          <h2>Movimentações</h2>
          <span className="muted small">{profileLabel}</span>
        </div>
        <p className="ov-label">Gasto em {monthName(month).toLowerCase()}</p>
        <BigMoney value={totalOut} />
        <div className="house-split">
          {totals.map((item) => (
            <div key={item.label}>
              <small className="muted">{item.label}</small>
              <strong className={item.className}>{money(item.value)}</strong>
            </div>
          ))}
        </div>
        {pendingCount > 0 && (
          <p className="muted small">
            {pendingCount === 1 ? '1 conta pendente ou a receber fica' : `${pendingCount} contas pendentes ou a receber ficam`} fora desses
            totais.
          </p>
        )}
        {onSyncBank && (
          <div className="movements-sync">
            <span>{syncedLabel(bankSyncedAt)}</span>
            <button className="linkish" aria-label={isSyncing ? undefined : 'Sincronizar banco'} onClick={syncBank} disabled={isSyncing}>
              {isSyncing ? 'Sincronizando...' : 'Sincronizar'}
            </button>
          </div>
        )}
        {syncResult && (
          <p className={`small ${syncResult.isError ? 'neg' : 'muted'}`} role={syncResult.isError ? 'alert' : 'status'}>
            {syncResult.text}
          </p>
        )}
      </section>

      <section className="card movements" ref={listTop}>
        <div className="movement-search" role="search">
          <input
            type="search"
            aria-label="Buscar movimentações"
            placeholder="Buscar pela descrição"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <button type="button" className="btn" aria-haspopup="dialog" onClick={() => setFiltersOpen(true)}>
            <Icon name="filter" /> Filtros{activeFilters > 0 && ` · ${activeFilters}`}
          </button>
        </div>
        {filtersOpen && (
          <MovementFilters
            categories={monthCategories}
            values={{ category: categoryFilter ?? '', method: methodFilter, direction: directionFilter }}
            onApply={(v) => {
              setPickedCategory(v.category || null)
              setMethodFilter(v.method)
              setDirectionFilter(v.direction)
              setFiltersOpen(false)
            }}
            onClose={() => setFiltersOpen(false)}
          />
        )}
        {repeatedCount > 0 && (
          <div className="repeat-strip">
            <b>{repeatedCount === 1 ? '1 parece repetida' : `${repeatedCount} parecem repetidas`}</b>
            <button className="linkish" onClick={() => setWantsRepeated(!onlyRepeated)}>
              {onlyRepeated ? 'Ver todas' : repeatedCount === 1 ? 'Ver só ela' : 'Ver só elas'}
            </button>
          </div>
        )}
        {hasFilters && (
          <div className="movements-filter">
            <span>
              {list.length} {list.length === 1 ? 'resultado' : 'resultados'}
            </span>
            <button
              className="linkish"
              onClick={() => {
                setQuery('')
                setPickedCategory(null)
                setMethodFilter('')
                setDirectionFilter('')
              }}
            >
              Limpar filtros
            </button>
          </div>
        )}
        {categoryFilter && (
          <div className="movements-filter">
            <span>
              Mostrando só <strong>{categoryFilter}</strong>
            </span>
            <button className="linkish" onClick={() => setPickedCategory(null)}>
              Mostrar todas
            </button>
          </div>
        )}
        {list.length === 0 && (
          <p className="muted small">{hasFilters ? 'Nenhuma movimentação com esses filtros.' : 'Nenhuma movimentação neste mês.'}</p>
        )}
        {list.length > 0 && (
          <div className="movement-columns" aria-hidden="true">
            <span>Descrição</span>
            <span>Categoria</span>
            <span>Pagamento</span>
            <span>Veio de</span>
            <span>Valor</span>
          </div>
        )}
        {groups.map((group) => (
          <div key={group} className="movement-day">
            <div className="movement-day-head">
              <h3>{groupLabel(group)}</h3>
              {daySummary(group)}
            </div>
            <ul className="list">
              {pageItems
                .filter((r) => groupOf(r) === group)
                .map((r) => (
                  <li key={r.key}>
                    {r.transaction ? transactionRow(r.transaction) : billRow(r.bill)}
                    {r.transaction && repeatNotice(r.transaction)}
                  </li>
                ))}
            </ul>
          </div>
        ))}
        {pageCount > 1 && isPhone && (
          <div className="movements-more">
            <span>
              Mostrando {pageItems.length} de {list.length}
            </span>
            {page < pageCount && (
              <button className="btn" onClick={() => goToPage(page + 1)}>
                Mostrar mais
              </button>
            )}
          </div>
        )}
        {pageCount > 1 && !isPhone && (
          <nav className="pager" aria-label="Paginação das movimentações">
            <span>
              Mostrando {pageFirst + 1} a {pageFirst + pageItems.length} de {list.length}
            </span>
            <div className="pager-nav">
              <button className="btn" disabled={page === 1} onClick={() => goToPage(page - 1)}>
                Anterior
              </button>
              <span aria-current="page">
                Página {page} de {pageCount}
              </span>
              <button className="btn" disabled={page === pageCount} onClick={() => goToPage(page + 1)}>
                Próxima
              </button>
            </div>
          </nav>
        )}
      </section>
    </div>
  )
}

/** Valores sugeridos para uma movimentação nova (ex.: total pago numa lista do Caderninho). */
export type TransactionDraft = Pick<Transaction, 'description' | 'amount' | 'category'>

/** "Hoje" ou dia e mês, com o ano só quando não é o atual. */
function shortDate(date: string): string {
  if (!date) return 'Escolher'
  const today = todayDate()
  if (date === today) return 'Hoje'
  const [year, month, day] = date.split('-')
  return year === today.slice(0, 4) ? `${day}/${month}` : `${day}/${month}/${year.slice(2)}`
}

/** Largura do valor digitado, para o conjunto ficar no centro; ponto e vírgula ocupam menos que um número. */
const amountWidth = (text: string) => `${[...text].reduce((width, char) => width + (/\d/.test(char) ? 1 : 0.5), 0)}ch`

/** Campo já preenchido da folha: mostra o valor, e o toque abre o seletor do próprio celular. */
function SheetTile({ label, value, control }: { label: string; value: string; control: ReactElement }) {
  return (
    <label className="sheet-tile">
      <small className="muted">{label}</small>
      <span aria-hidden="true">{value}</span>
      {control}
    </label>
  )
}

/** Cria ou edita uma movimentação: janela no computador e folha com o essencial no celular. */
export function TransactionModal({
  transaction,
  initial,
  data,
  people,
  defaultPerson,
  defaultDate,
  onSave,
  onDelete,
  onClose,
}: {
  transaction: Transaction | null
  initial?: TransactionDraft
  data: Data
  people: Person[]
  defaultPerson: string
  defaultDate: string
  onSave: (t: Transaction[]) => void
  onDelete: (ids: string[]) => void
  onClose: () => void
}) {
  const seed = transaction ?? initial
  const [description, setDescription] = useState(seed?.description ?? '')
  const [amount, setAmount] = useState(seed ? fmt(seed.amount) : '')
  const [direction, setDirection] = useState<Transaction['direction']>(transaction?.direction ?? 'out')
  const [method, setMethod] = useState<Method>(transaction?.method ?? 'debito')
  const [person, setPerson] = useState(transaction?.person ?? defaultPerson)
  const [date, setDate] = useState(transaction?.date ?? defaultDate)
  const [category, setCategory] = useState(seed?.category ?? 'Mercado')
  const isPhone = useMediaQuery(PHONE_QUERY)
  const cards = data.cards.filter((c) => c.person === person)
  /** Primeiro cartão da pessoa; na edição, o já gravado para o dono original. */
  const defaultCard = (owner: string) =>
    (owner === transaction?.person && transaction.card_id) || (data.cards.find((c) => c.person === owner)?.id ?? '')
  const [cardId, setCardId] = useState(() => defaultCard(person))
  const [installments, setInstallments] = useState(1)
  const [outsideAccount, setOutsideAccount] = useState(transaction?.outside_account ?? false)
  const [paid, setPaid] = useState(transaction?.paid ?? true)
  const [isFixed, setIsFixed] = useState(transaction?.is_fixed ?? false)
  const [repeat, setRepeat] = useState(1)
  // as próximas do mesmo lançamento (salário, faculdade...) que a edição pode levar junto
  const following = transaction?.series_id
    ? data.transactions.filter((t) => t.series_id === transaction.series_id && t.date > transaction.date)
    : []
  const [applyToFollowing, setApplyToFollowing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // parcelar só compra nova de saída no crédito; editar mexe numa parcela só
  const canSplit = !transaction && direction === 'out' && method === 'credito'
  const parts = canSplit ? installments : 1
  const canRepeat = !transaction && parts === 1
  // só débito, Pix e dinheiro mexem na conta acompanhada
  const canBeOutside = method === 'debito' || method === 'pix' || method === 'dinheiro'
  const total = parseMoney(amount)

  function submit(e: FormEvent) {
    e.preventDefault()
    const value = parseMoney(amount)
    if (!description.trim()) return setError('Descreva a movimentação. Ex.: Mercado Bom Preço')
    if (value == null || value <= 0) return setError('Valor inválido. Exemplo: 45,90')
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return setError('Escolha a data.')
    const now = new Date().toISOString()
    const base = {
      person,
      description: description.trim(),
      direction,
      method,
      card_id: method === 'credito' && cardId ? cardId : null,
      category: category.trim() || 'Outros',
      is_fixed: direction === 'out' && isFixed,
      // grava o campo só quando marcado, ou para desmarcar uma que já estava (o banco sem a coluna segue funcionando)
      ...(outsideAccount && canBeOutside ? { outside_account: true } : transaction?.outside_account ? { outside_account: false } : {}),
    }
    // renda segue a data; despesa usa a marca de pago
    const isPaid = direction === 'in' || paid
    if (transaction) {
      // pagar agora: entra no saldo em conta a partir deste momento
      const created_at = !transaction.paid && isPaid ? now : transaction.created_at
      const edited: Transaction = { ...transaction, ...base, date, amount: value, paid: isPaid, created_at }
      const next = applyToFollowing
        ? following.map((t) => ({ ...t, ...base, amount: value, date: withDay(t.date.slice(0, 7), Number(date.slice(8))) }))
        : []
      onSave([edited, ...next])
      return
    }
    if (parts > 1) {
      onSave(installmentRows({ ...base, paid: true, series_id: null }, value, parts, date))
      return
    }
    const seriesId = repeat > 1 ? crypto.randomUUID() : null
    onSave(
      Array.from({ length: repeat }, (_, i) => ({
        ...base,
        id: crypto.randomUUID(),
        created_at: now,
        date: shiftMonth(date, i),
        amount: value,
        installment_no: null,
        installment_total: null,
        // as dos próximos meses ainda não aconteceram
        paid: i === 0 ? isPaid : direction === 'in',
        series_id: seriesId,
      })),
    )
  }

  const title = transaction ? 'Editar movimentação' : 'Nova movimentação'

  // campos iguais no modal do computador e na folha do celular
  const descriptionField = (autoFocus: boolean) => (
    <label>
      Descrição
      <input
        value={description}
        onChange={(e) => setDescription(e.target.value)}
        placeholder="Ex.: Mercado Bom Preço"
        autoFocus={autoFocus}
      />
    </label>
  )
  const dateInput = <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
  function changePerson(next: string) {
    setPerson(next)
    setCardId(defaultCard(next))
  }
  const personSelect = (
    <select value={person} onChange={(e) => changePerson(e.target.value)}>
      {people.map((p) => (
        <option key={p.id} value={p.id}>
          {p.name}
        </option>
      ))}
    </select>
  )
  const methodSelect = (
    <select aria-label="Forma de pagamento" value={method} onChange={(e) => setMethod(e.target.value as Method)}>
      {METHODS.map((m) => (
        <option key={m.id} value={m.id}>
          {m.label}
        </option>
      ))}
    </select>
  )
  const duplicateNotice = transaction?.duplicate_hint && (
    <div className="movements-filter">
      <span>
        Veio do banco e parece repetir <strong>{transaction.duplicate_hint}</strong>. Exclua uma das duas.
      </span>
      <button type="button" className="linkish" onClick={() => onSave([{ ...transaction, duplicate_hint: null }])}>
        Não é repetida
      </button>
    </div>
  )
  const directionPicker = (
    <div className="seg" role="group" aria-label="Tipo">
      <button
        type="button"
        className={direction === 'out' ? 'on' : ''}
        aria-pressed={direction === 'out'}
        onClick={() => setDirection('out')}
      >
        Saída
      </button>
      <button type="button" className={direction === 'in' ? 'on' : ''} aria-pressed={direction === 'in'} onClick={() => setDirection('in')}>
        Entrada
      </button>
    </div>
  )
  const installmentsField = canSplit && (
    <label>
      Parcelas
      <select value={installments} onChange={(e) => setInstallments(Number(e.target.value))}>
        <option value={1}>À vista</option>
        {Array.from({ length: 23 }, (_, i) => i + 2).map((n) => (
          <option key={n} value={n}>
            {n}x
          </option>
        ))}
      </select>
      {parts > 1 && total != null && total > 0 && (
        <small className="muted">
          {parts}x de {money(Math.floor((total * 100) / parts) / 100)}, uma por mês a partir de {monthName(date.slice(0, 7)).toLowerCase()}
        </small>
      )}
    </label>
  )
  const cardField = method === 'credito' && (
    <label>
      Cartão
      <select value={cardId} onChange={(e) => setCardId(e.target.value)}>
        <option value="">Sem cartão definido</option>
        {cards.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>
      {cardId && /^\d{4}-\d{2}-\d{2}$/.test(date) && (
        <small className="muted">
          Entra na fatura de{' '}
          {invoiceLabel(
            invoiceMonth(
              cards.find((c) => c.id === cardId),
              date,
            ),
          )}
        </small>
      )}
    </label>
  )
  const outsideField = canBeOutside && (
    <label className="switch">
      <input type="checkbox" checked={outsideAccount} onChange={(e) => setOutsideAccount(e.target.checked)} />É de outra conta (ex.: conta
      de outro banco): não mexe no saldo em conta
    </label>
  )
  const paidFields = direction === 'out' && (
    <>
      <label className="switch">
        <input type="checkbox" checked={paid} onChange={(e) => setPaid(e.target.checked)} />
        Já foi pago
      </label>
      <label className="switch">
        <input type="checkbox" checked={isFixed} onChange={(e) => setIsFixed(e.target.checked)} />
        Gasto fixo (faculdade, financiamento...)
      </label>
    </>
  )
  const repeatField = canRepeat && (
    <label>
      Repetir
      <select value={repeat} onChange={(e) => setRepeat(Number(e.target.value))}>
        <option value={1}>Não repete</option>
        {Array.from({ length: 59 }, (_, i) => i + 2).map((n) => (
          <option key={n} value={n}>
            Todo mês, por {n} meses
          </option>
        ))}
      </select>
      {repeat > 1 && (
        <small className="muted">
          Uma por mês a partir de {monthName(date.slice(0, 7)).toLowerCase()};{' '}
          {direction === 'in' ? 'cada uma conta como recebida na data' : 'as dos próximos meses ficam pendentes'}
        </small>
      )}
    </label>
  )
  const followingField = following.length > 0 && (
    <label className="switch">
      <input type="checkbox" checked={applyToFollowing} onChange={(e) => setApplyToFollowing(e.target.checked)} />
      Aplicar também às próximas {following.length} deste lançamento
    </label>
  )
  const errorMessage = error && (
    <p className="neg" role="alert">
      {error}
    </p>
  )
  const deleteButtons = (
    <>
      {transaction && (
        <button
          type="button"
          className="btn danger"
          onClick={() => confirm(`Excluir "${transaction.description}"?`) && onDelete([transaction.id])}
        >
          Excluir
        </button>
      )}
      {transaction && following.length > 0 && (
        <button
          type="button"
          className="btn danger"
          onClick={() =>
            confirm(`Excluir "${transaction.description}" e as próximas ${following.length}?`) &&
            onDelete([transaction.id, ...following.map((t) => t.id)])
          }
        >
          Excluir esta e as próximas
        </button>
      )}
    </>
  )

  if (isPhone) {
    const shortcuts = categoriesByUse(data, defaultDate.slice(0, 7), person, direction).slice(0, 2)
    // o que está valendo dentro de Mais opções
    const optionsSummary = [
      outsideAccount && canBeOutside && 'outra conta',
      direction === 'out' && (paid ? 'pago' : 'não pago'),
      direction === 'out' && isFixed && 'fixo',
      canRepeat && (repeat > 1 ? `${repeat} meses` : 'não repete'),
    ]
      .filter(Boolean)
      .join(', ')
    return (
      <div className="overlay sheet-overlay" onClick={(e) => e.target === e.currentTarget && onClose()}>
        <form className="card modal sheet" onSubmit={submit} role="dialog" aria-modal="true" aria-label={title}>
          <div className="sheet-head">
            <button type="button" className="btn ghost" onClick={onClose}>
              Cancelar
            </button>
            <h2>{title}</h2>
            <button className="btn primary">Salvar</button>
          </div>
          {errorMessage}
          {duplicateNotice}
          {directionPicker}
          <label className="sheet-amount">
            Valor
            <span>
              <span aria-hidden="true">R$</span>
              <input
                aria-label="Valor (R$)"
                inputMode="decimal"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0,00"
                style={{ width: amountWidth(amount || '0,00') }}
                autoFocus
              />
            </span>
          </label>
          {descriptionField(false)}
          <CategoryPicker options={allCategories(data)} value={category} onChange={(c) => setCategory(c ?? '')} shortcuts={shortcuts} />
          <div className="sheet-tiles">
            <SheetTile label="De quem" value={people.find((p) => p.id === person)?.name ?? ''} control={personSelect} />
            <SheetTile label="Data" value={shortDate(date)} control={dateInput} />
            <SheetTile label="Pagamento" value={methodLabel(method)} control={methodSelect} />
          </div>
          {method === 'credito' && (
            <div className="row">
              {cardField}
              {installmentsField}
            </div>
          )}
          {(outsideField || paidFields || repeatField) && (
            <details className="sheet-more">
              <summary>
                Mais opções
                <small className="muted">{optionsSummary}</small>
              </summary>
              {outsideField}
              {paidFields}
              {repeatField}
            </details>
          )}
          {followingField}
          {transaction && <div className="modal-foot">{deleteButtons}</div>}
        </form>
      </div>
    )
  }

  return (
    <div className="overlay" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <form className="card modal" onSubmit={submit} role="dialog" aria-modal="true" aria-label={title}>
        <h2>{title}</h2>
        {duplicateNotice}
        {directionPicker}
        {descriptionField(true)}
        <div className="row row-amount">
          <label>
            Valor (R$)
            <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0,00" />
          </label>
          <label>
            Data
            {dateInput}
          </label>
          <label>
            De quem
            {personSelect}
          </label>
        </div>
        <label>
          Forma de pagamento
          {methodSelect}
        </label>
        {installmentsField}
        {cardField}
        {outsideField}
        <CategoryPicker options={allCategories(data)} value={category} onChange={(c) => setCategory(c ?? '')} />
        {paidFields}
        {repeatField}
        {followingField}
        {errorMessage}
        <div className="modal-foot">
          {deleteButtons}
          <span className="grow" />
          <button type="button" className="btn ghost" onClick={onClose}>
            Cancelar
          </button>
          <button className="btn primary">Salvar</button>
        </div>
      </form>
    </div>
  )
}
