import { useRef, useState, type FormEvent } from 'react'
import BigMoney from '../../shared/BigMoney'
import CategoryPicker from '../../shared/CategoryPicker'
import Icon from '../../shared/icons'
import MovementFilters from './MovementFilters'
import {
  allCategories,
  fmt,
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

/** Linha da lista: uma movimentação, ou a fatura de um cartão ou conta da casa (abrem a aba delas e não somam no gasto). */
type MovementRow =
  | { key: string; date: string; transaction: Transaction; bill?: undefined }
  | { key: string; date: string; transaction?: undefined; bill: BillInfo }

/** Faturas dos cartões e contas da casa do mês, na data do vencimento (fim do mês quando não há dia). */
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
      return [{ key: `fatura:${card.id}`, date: withDay(month, card.due_day ?? 31), bill }]
    })
  const house = data.houseBills.flatMap((houseBill): MovementRow[] => {
    const h = data.houseAmounts.find((x) => x.bill_id === houseBill.id && x.month === month)
    const share = filter === 'all' ? 1 : houseShare(houseBill.share, filter)
    if (!h || share <= 0) return []
    const bill: BillInfo = {
      name: houseBill.name,
      tag: 'Casa',
      amount: Math.round(h.amount * share * 100) / 100,
      paid: h.paid,
      person: null,
      target: 'house',
    }
    return [{ key: `casa:${houseBill.id}`, date: withDay(month, houseBill.due_day ?? 31), bill }]
  })
  return [...invoices, ...house]
}

/** Aba Movimentações: tudo do mês (compras, Pix, contas fixas, rendas), mais faturas e casa só para consulta. */
export function MovementsPage({
  data,
  month,
  filter,
  onNew,
  onEdit,
  onOpen,
  onSyncBank,
}: {
  data: Data
  month: string
  filter: Filter
  onNew: () => void
  onEdit: (t: Transaction) => void
  onOpen: (target: HomeTarget) => void
  /** ausente quando as funções de /api não rodam (modo demonstração publicado) */
  onSyncBank?: () => Promise<string>
}) {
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
  const activeFilters = [categoryFilter, methodFilter, directionFilter].filter(Boolean).length
  const hasFilters = Boolean(search || categoryFilter || methodFilter || directionFilter)
  const matchesRow = ({ transaction: t, bill }: MovementRow) =>
    t
      ? (!categoryFilter || t.category === categoryFilter) &&
        (!methodFilter || t.method === methodFilter) &&
        (!directionFilter || t.direction === directionFilter) &&
        (!search || fold(t.description).includes(search))
      : (!categoryFilter || (bill.tag === 'Casa' && categoryFilter === 'Casa')) &&
        (!methodFilter || (bill.tag === 'Fatura' && methodFilter === 'credito')) &&
        directionFilter !== 'in' &&
        (!search || fold(bill.name).includes(search))
  const rows: MovementRow[] = [...all.map((t) => ({ key: t.id, date: t.date, transaction: t })), ...billRows(data, month, filter)]
  const list = rows.filter(matchesRow).sort((x, y) => y.date.localeCompare(x.date))
  const monthCategories = [...new Set(all.map((t) => t.category))].sort((a, b) => a.localeCompare(b, 'pt-BR'))
  // a página volta para a 1 quando muda o mês, a pessoa ou qualquer filtro
  const listKey = `${month}|${filter}|${categoryFilter ?? ''}|${methodFilter}|${directionFilter}|${search}`
  const [pageState, setPageState] = useState({ key: listKey, page: 1 })
  const listTop = useRef<HTMLElement>(null)
  const pageCount = Math.max(1, Math.ceil(list.length / PAGE_SIZE))
  const page = Math.min(pageState.key === listKey ? pageState.page : 1, pageCount)
  const pageFirst = (page - 1) * PAGE_SIZE
  const pageItems = list.slice(pageFirst, pageFirst + PAGE_SIZE)
  const out = done.filter((t) => t.direction === 'out')
  const totalOut = out.reduce((s, t) => s + t.amount, 0)
  const totalIn = done.filter((t) => t.direction === 'in').reduce((s, t) => s + t.amount, 0)
  const fromAccount = out.filter(touchesAccount).reduce((s, t) => s + t.amount, 0)
  const onCredit = out.filter((t) => t.method === 'credito').reduce((s, t) => s + t.amount, 0)

  const days = [...new Set(pageItems.map((r) => r.date))]
  const profileLabel = filter === 'all' ? 'Casal' : data.people.find((p) => p.id === filter)?.name
  const person = (id: string) => data.people.find((p) => p.id === id)
  const cardName = (id: string | null) => data.cards.find((c) => c.id === id)?.name

  function goToPage(next: number) {
    setPageState({ key: listKey, page: next })
    listTop.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  function transactionRow(t: Transaction) {
    const pending = isPending(t, today)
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
            <small>
              {t.category} · {t.method === 'credito' && cardName(t.card_id) ? `Cartão ${cardName(t.card_id)}` : methodLabel(t.method)}
              {t.installment_total != null && ` · parcela ${t.installment_no}/${t.installment_total}`}
              {t.series_id != null && ' · todo mês'}
              {t.external_id ? ' · Pluggy' : ' · Manual'}
              {t.outside_account && ' · fora da conta'}
            </small>
            {t.duplicate_hint && <small className="neg">Parece repetida: {t.duplicate_hint}</small>}
          </span>
        </span>
        <strong className={t.direction === 'in' ? 'pos' : ''}>
          {t.direction === 'in' ? '+ ' : '− '}
          {money(t.amount)}
        </strong>
      </button>
    )
  }

  function billRow(bill: BillInfo) {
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
              <em className="tag">{bill.tag}</em>
              {!bill.paid && <em className="tag warn">Pendente</em>}
            </span>
            <small>{bill.tag === 'Fatura' ? 'Soma das compras no crédito' : 'Parte na conta da casa'} · não entra no total</small>
          </span>
        </span>
        <strong>− {money(bill.amount)}</strong>
      </button>
    )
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
      <section className="card">
        <h2>Movimentações</h2>
        <p className="ov-label">
          Gasto em {monthName(month).toLowerCase()}
          {profileLabel && ` · ${profileLabel}`}
        </p>
        <BigMoney value={totalOut} />
        <div className="house-split">
          <div>
            <small className="muted">Saiu da conta</small>
            <strong>{money(fromAccount)}</strong>
          </div>
          <div>
            <small className="muted">No crédito</small>
            <strong>{money(onCredit)}</strong>
          </div>
          <div>
            <small className="muted">Entrou</small>
            <strong className="pos">{money(totalIn)}</strong>
          </div>
        </div>
        {pendingCount > 0 && (
          <p className="muted small">
            {pendingCount === 1 ? '1 conta pendente ou a receber fica' : `${pendingCount} contas pendentes ou a receber ficam`} fora desses
            totais.
          </p>
        )}
        <div className="cards-actions movement-actions">
          <button className="btn primary" onClick={onNew}>
            <Icon name="plus" /> Nova movimentação
          </button>
          {onSyncBank && (
            <button className="btn" onClick={syncBank} disabled={isSyncing}>
              {isSyncing ? 'Sincronizando...' : 'Sincronizar banco'}
            </button>
          )}
        </div>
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
        {days.map((day) => (
          <div key={day} className="movement-day">
            <h3>{dayLabel(day)}</h3>
            <ul className="list">
              {pageItems
                .filter((r) => r.date === day)
                .map((r) => (
                  <li key={r.key}>{r.transaction ? transactionRow(r.transaction) : billRow(r.bill)}</li>
                ))}
            </ul>
          </div>
        ))}
        {pageCount > 1 && (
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
  const cards = data.cards.filter((c) => c.person === person)
  const [cardId, setCardId] = useState(transaction?.card_id ?? cards[0]?.id ?? '')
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

  return (
    <div className="overlay" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <form
        className="card modal"
        onSubmit={submit}
        role="dialog"
        aria-modal="true"
        aria-label={transaction ? 'Editar movimentação' : 'Nova movimentação'}
      >
        <h2>{transaction ? 'Editar movimentação' : 'Nova movimentação'}</h2>
        {transaction?.duplicate_hint && (
          <div className="movements-filter">
            <span>
              Veio do banco e parece repetir <strong>{transaction.duplicate_hint}</strong>. Exclua uma das duas.
            </span>
            <button type="button" className="linkish" onClick={() => onSave([{ ...transaction, duplicate_hint: null }])}>
              Não é repetida
            </button>
          </div>
        )}
        <div className="seg" role="group" aria-label="Tipo">
          <button
            type="button"
            className={direction === 'out' ? 'on' : ''}
            aria-pressed={direction === 'out'}
            onClick={() => setDirection('out')}
          >
            Saída
          </button>
          <button
            type="button"
            className={direction === 'in' ? 'on' : ''}
            aria-pressed={direction === 'in'}
            onClick={() => setDirection('in')}
          >
            Entrada
          </button>
        </div>
        <label>
          Descrição
          <input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Ex.: Mercado Bom Preço" autoFocus />
        </label>
        <div className="row row-amount">
          <label>
            Valor (R$)
            <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0,00" />
          </label>
          <label>
            Data
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
          <label>
            De quem
            <select value={person} onChange={(e) => setPerson(e.target.value)}>
              {people.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label>
          Forma de pagamento
          <select value={method} onChange={(e) => setMethod(e.target.value as Method)}>
            {METHODS.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </select>
        </label>
        {canSplit && (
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
                {parts}x de {money(Math.floor((total * 100) / parts) / 100)}, uma por mês a partir de{' '}
                {monthName(date.slice(0, 7)).toLowerCase()}
              </small>
            )}
          </label>
        )}
        {method === 'credito' && (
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
        )}
        {canBeOutside && (
          <label className="switch">
            <input type="checkbox" checked={outsideAccount} onChange={(e) => setOutsideAccount(e.target.checked)} />É de outra conta (ex.:
            conta de outro banco): não mexe no saldo em conta
          </label>
        )}
        <CategoryPicker options={allCategories(data)} value={category} onChange={(c) => setCategory(c ?? '')} />
        {direction === 'out' && (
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
        )}
        {canRepeat && (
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
        )}
        {following.length > 0 && (
          <label className="switch">
            <input type="checkbox" checked={applyToFollowing} onChange={(e) => setApplyToFollowing(e.target.checked)} />
            Aplicar também às próximas {following.length} deste lançamento
          </label>
        )}
        {error && (
          <p className="neg" role="alert">
            {error}
          </p>
        )}
        <div className="modal-foot">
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
