import { useEffect, useRef, useState, type ReactElement } from 'react'
import type { Actions } from '../../app/App'
import type { HomeTarget } from './Home'
import BigMoney from '../../shared/BigMoney'
import BalanceModal from './BalanceModal'
import BudgetBox from './BudgetBox'
import ForecastBox from './ForecastBox'
import Icon from '../../shared/icons'
import { PHONE_QUERY, useMediaQuery, WIDE_QUERY } from '../../shared/useMediaQuery'
import MonthReview from './MonthReview'
import SubscriptionsBox from './SubscriptionsBox'
import { CardFace, nextInvoices } from '../cards/Cards'
import {
  addMonths,
  cashIncome,
  currentMonth,
  houseMonth,
  houseAmountOf,
  housePurchases,
  hasVoucher,
  latestBalance,
  money,
  monthName,
  monthShort,
  monthTopSpends,
  movementsSince,
  SETTLE_PREFIX,
  summarize,
  voucherNow,
  type Filter,
  type Line,
} from '../../domain/lib'
import type { Card, Data, Transaction } from '../../domain/types'

interface Props {
  data: Data
  month: string
  filter: Filter
  actions: Actions
  onMonth: (month: string) => void
  onEditCard: (card: Card | null) => void
  onOpen: (target: HomeTarget) => void
  /** lança o acerto da casa: Pix de quem deve para quem pagou a mais */
  onSettle: (from: string, to: string, amount: number) => void
  /** abre o assistente com a pergunta pronta no campo */
  onAsk: (question: string) => void
}

const pct = (part: number, total: number) => (total > 0 ? Math.max(0, (part / total) * 100) : 0)
const dd = (day: number) => String(day).padStart(2, '0')
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

type OverviewTab = 'current' | 'upcoming'

const OVERVIEW_TABS: { id: OverviewTab; label: string }[] = [
  { id: 'current', label: 'Este mês' },
  { id: 'upcoming', label: 'Próximos meses' },
]

export default function Overview({ data, month, filter, actions, onMonth, onEditCard, onOpen, onSettle, onAsk }: Props) {
  const summary = summarize(data, month, filter)
  const monthLabel = monthName(month).toLowerCase()
  const [isBalanceOpen, setIsBalanceOpen] = useState(false)

  const isWide = useMediaQuery(WIDE_QUERY)
  const isPhone = useMediaQuery(PHONE_QUERY)
  const [tab, setTab] = useState<OverviewTab>('current')

  const billLines = summary.expenseLines.filter((l) => !l.movement)

  const expenses = <MonthExpenses key="expenses" data={data} lines={summary.expenseLines} filter={filter} onOpen={onOpen} />
  const budgets = <BudgetBox key="budgets" data={data} month={month} actions={actions} />
  const bills = <Bills key="bills" lines={billLines} data={data} month={month} filter={filter} actions={actions} isCompact={isPhone} />
  const forecast = <ForecastBox key="forecast" data={data} month={month} filter={filter} />
  const subscriptions = <SubscriptionsBox key="subscriptions" data={data} month={month} filter={filter} />
  const installments = <Installments key="installments" data={data} month={month} filter={filter} />
  const house = <HouseSplit key="house" data={data} month={month} filter={filter} onSettle={onSettle} onOpen={onOpen} isCompact={isPhone} />
  const topSpends = <TopSpends key="top-spends" data={data} month={month} filter={filter} onOpen={onOpen} />
  const cards = (
    <CardsCompact
      key="cards"
      data={data}
      cards={data.cards.filter((c) => filter === 'all' || c.person === filter)}
      month={month}
      onMonth={onMonth}
      onEdit={onEditCard}
      onManage={() => onOpen('cards')}
    />
  )
  const nextMonths = (
    <NextMonths
      key="next-months"
      data={data}
      month={month}
      filter={filter}
      incomeLines={summary.incomeLines}
      monthLabel={monthLabel}
      onMonth={onMonth}
    />
  )
  const review = <MonthReview key="review" data={data} month={month} filter={filter} onAsk={onAsk} />

  // colunas da tela larga; na média, cada card da direita segue embaixo do vizinho da esquerda
  const left = [expenses, bills, subscriptions, house, cards]
  const right = [budgets, forecast, installments, topSpends, nextMonths]
  // no celular os cards se dividem entre as abas
  const tabCards: Record<OverviewTab, ReactElement[]> = {
    current: [bills, forecast, expenses, budgets, topSpends, house, review],
    upcoming: [nextMonths, installments, subscriptions, cards],
  }

  return (
    <div className="ov roomy">
      <MonthSummary
        data={data}
        month={month}
        filter={filter}
        monthLabel={monthLabel}
        isCompact={isPhone}
        onUpdate={() => setIsBalanceOpen(true)}
      />

      <Attention lines={billLines} data={data} month={month} filter={filter} actions={actions} />

      {isPhone && (
        <div className="seg seg-round" role="group" aria-label="Período">
          {OVERVIEW_TABS.map((t) => (
            <button key={t.id} type="button" className={tab === t.id ? 'on' : ''} aria-pressed={tab === t.id} onClick={() => setTab(t.id)}>
              {t.label}
            </button>
          ))}
        </div>
      )}

      {isWide ? (
        <div className="ov-columns">
          <div className="ov-column">{left}</div>
          <div className="ov-column">{right}</div>
        </div>
      ) : (
        <div className="ov-column">{isPhone ? tabCards[tab] : left.flatMap((card, i) => [card, right[i]])}</div>
      )}

      {!isPhone && review}

      {isBalanceOpen && <BalanceModal data={data} filter={filter} actions={actions} onClose={() => setIsBalanceOpen(false)} />}
    </div>
  )
}

/** Resultado do mês (renda menos gastos) e quanto deve sobrar na conta. */
function MonthSummary({
  data,
  month,
  filter,
  monthLabel,
  isCompact,
  onUpdate,
}: {
  data: Data
  month: string
  filter: Filter
  monthLabel: string
  /** só resultado e saldos, para o celular */
  isCompact: boolean
  onUpdate: () => void
}) {
  const s = summarize(data, month, filter)
  const ids = filter === 'all' ? data.people.map((p) => p.id) : [filter]
  const today = ids.reduce((t, id) => {
    const latest = latestBalance(data, id)
    return t + (latest ? latest.amount + movementsSince(data, id, latest) : 0)
  }, 0)
  const over = Math.max(0, s.expenses - s.income)
  const left = Math.max(0, s.balance)
  const scale = Math.max(s.income, s.expenses)
  const overPercent = s.income > 0 ? Math.round((s.expenses / s.income) * 100 - 100) : null
  const resultText =
    s.balance < 0
      ? overPercent == null
        ? 'Gastos sem renda lançada'
        : `Gastos passaram a renda em ${overPercent}%`
      : `Sobra ${Math.round(pct(s.balance, s.income))}% da renda`
  const vrNow = voucherNow(data, filter)
  const flexNow = voucherNow(data, filter, 'flex')
  const hasAccountBalance = ids.some((id) => latestBalance(data, id))
  const result = <BigMoney value={s.balance} size="xl" isSigned className={s.balance >= 0 ? 'pos' : ''} />
  const accountBalance = (
    <div className="ov-mini">
      <p className="ov-label">Saldo da conta</p>
      {hasAccountBalance ? <strong className="ov-mini-value">{money(today)}</strong> : <p className="ov-note">Não registrado</p>}
    </div>
  )

  if (isCompact) {
    const voucherText = (label: string, value: number | null) => `${label} ${value == null ? 'não registrado' : money(value)}`
    return (
      <section className="card ov-summary ov-summary-compact">
        <h2 className="sr-only">Resumo de {monthLabel}</h2>
        <div className="ov-summary-row">
          <div>
            <p className="ov-label">Resultado do mês</p>
            {result}
          </div>
          {accountBalance}
        </div>
        <div className="ov-summary-row">
          {hasVoucher(data, filter) && (
            <p className="muted small">
              {voucherText('VR', vrNow)} · {voucherText('Flexível', flexNow)}
            </p>
          )}
          <button type="button" className="linkish" onClick={onUpdate}>
            Atualizar saldos
          </button>
        </div>
      </section>
    )
  }

  return (
    <section className="card ov-summary">
      <div className="category-head">
        <h2>Resumo de {monthLabel}</h2>
        <button type="button" className="btn primary" onClick={onUpdate}>
          Atualizar saldos
        </button>
      </div>
      <div className="ov-summary-grid">
        <div>
          <p className="ov-label">Resultado do mês</p>
          {result}
          <p className="ov-note">{resultText}</p>
        </div>
        {accountBalance}
        {hasVoucher(data, filter) && (
          <div className="ov-mini">
            <p className="ov-label">Saldo do VR</p>
            {vrNow != null ? <strong className="ov-mini-value">{money(vrNow)}</strong> : <p className="ov-note">Não registrado</p>}
          </div>
        )}
        {hasVoucher(data, filter) && (
          <div className="ov-mini">
            <p className="ov-label">Saldo Flexível</p>
            {flexNow != null ? <strong className="ov-mini-value">{money(flexNow)}</strong> : <p className="ov-note">Não registrado</p>}
          </div>
        )}
      </div>

      <div className="ov-meter">
        <div className="ov-meter-bar" role="img" aria-label="Renda dividida entre já pago, falta pagar e o que passou da renda">
          <span className="seg-paid" style={{ flexGrow: s.paid }} />
          <span className="seg-unpaid" style={{ flexGrow: s.unpaid }} />
          {over > 0 ? <span className="seg-over" style={{ flexGrow: over }} /> : <span className="seg-left" style={{ flexGrow: left }} />}
        </div>
        {over > 0 && s.income > 0 && <i className="ov-meter-mark" style={{ left: `${pct(s.income, scale)}%` }} aria-hidden="true" />}
      </div>
      <dl className="ov-legend">
        <div>
          <dt>
            <i className="seg-income" />
            Renda
          </dt>
          <dd>{money(s.income)}</dd>
        </div>
        <div>
          <dt>
            <i className="seg-paid" />
            Já pago
          </dt>
          <dd>{money(s.paid)}</dd>
        </div>
        <div>
          <dt>
            <i className="seg-unpaid" />
            Falta pagar
          </dt>
          <dd>{money(s.unpaid)}</dd>
        </div>
        {over > 0 ? (
          <div>
            <dt>
              <i className="seg-over" />
              Acima da renda
            </dt>
            <dd className="neg">{money(over)}</dd>
          </div>
        ) : (
          <div>
            <dt>
              <i className="seg-left" />
              Sobra
            </dt>
            <dd className="pos">{money(left)}</dd>
          </div>
        )}
      </dl>
    </section>
  )
}

/** Faixa "Precisa de atenção": contas vencidas. */
function Attention({
  lines,
  data,
  month,
  filter,
  actions,
}: {
  lines: Line[]
  data: Data
  month: string
  filter: Filter
  actions: Actions
}) {
  const isCurrent = month === currentMonth()
  const today = new Date().getDate()
  const pending = lines.filter((l) => !l.paid)
  const late = isCurrent ? pending.filter((l) => (l.item.due_day ?? 0) > 0 && l.item.due_day! < today) : []
  const owner = (id: string) => data.people.find((p) => p.id === id)?.name
  const markPaid = (l: Line) => (l.house ? actions.toggleHousePaid(l.house, month) : actions.togglePaid(l.item.id, month))
  if (late.length === 0) return null

  return (
    <section className="ov-attention" aria-label="Precisa de atenção">
      {late.map((l) => {
        const days = today - l.item.due_day!
        return (
          <div key={l.item.id} className="ov-alert late">
            <div>
              <p className="ov-alert-title">Vencida há {plural(days, 'dia', 'dias')}</p>
              <p className="ov-alert-text">
                {l.item.name} · {money(l.amount)}
                {filter === 'all' && ` · ${owner(l.item.person)}`}
              </p>
            </div>
            <button className="btn" onClick={() => markPaid(l)}>
              Marcar paga
            </button>
          </div>
        )
      })}
    </section>
  )
}

/** Contas pendentes do mês, filtráveis por dia de vencimento. As pagas ficam recolhidas. */
function Bills({
  lines,
  data,
  month,
  filter,
  actions,
  isCompact,
}: {
  lines: Line[]
  data: Data
  month: string
  filter: Filter
  actions: Actions
  /** começa só com o total pendente; a lista abre em Ver contas */
  isCompact: boolean
}) {
  const [isOpen, setIsOpen] = useState(false)
  const showsList = !isCompact || isOpen
  const [picked, setPicked] = useState<{ month: string; day: number } | null>(null)
  const [showPaid, setShowPaid] = useState(false)
  const chipsRef = useRef<HTMLDivElement>(null)

  const pending = lines.filter((l) => !l.paid)
  const paid = lines.filter((l) => l.paid)
  const dayOf = (l: Line) => l.item.due_day ?? 0
  // sem vencimento (0) vai para o fim
  const days = [...new Set(pending.map(dayOf))].sort((a, b) => (a || 99) - (b || 99))
  const isCurrent = month === currentMonth()
  const today = new Date().getDate()
  const late = (d: number) => isCurrent && d > 0 && d < today

  // dia escolhido só vale se ainda tiver pendência; senão abre no primeiro dia pendente
  const day = picked?.month === month && days.includes(picked.day) ? picked.day : days[0]
  const index = day === undefined ? -1 : days.indexOf(day)
  const visible = day === undefined ? [] : pending.filter((l) => dayOf(l) === day)
  const total = visible.reduce((t, l) => t + l.amount, 0)
  const monthTotal = pending.reduce((t, l) => t + l.amount, 0)
  const inDays = isCurrent && day ? day - today : null
  // uma informação só embaixo do valor: quando vence
  const whenText =
    pending.length === 0
      ? 'Tudo pago neste mês'
      : day === 0
        ? 'Sem data de vencimento'
        : inDays == null
          ? `Vence em ${dd(day!)}/${month.slice(5)}`
          : inDays > 1
            ? `Vence em ${inDays} dias`
            : inDays === 1
              ? 'Vence amanhã'
              : inDays === 0
                ? 'Vence hoje'
                : `Vencida há ${-inDays} ${inDays === -1 ? 'dia' : 'dias'}`
  const go = (i: number) => days[i] !== undefined && setPicked({ month, day: days[i] })

  // mantém o chip escolhido visível dentro da faixa (sem rolar a página)
  useEffect(() => {
    const strip = chipsRef.current
    const chip = strip?.children[index] as HTMLElement | undefined
    if (!strip || !chip) return
    const left = chip.offsetLeft - strip.offsetLeft
    if (left < strip.scrollLeft || left + chip.offsetWidth > strip.scrollLeft + strip.clientWidth)
      strip.scrollTo({ left: left - (strip.clientWidth - chip.offsetWidth) / 2, behavior: 'smooth' })
  }, [index, showsList])

  const row = (l: Line) => (
    <li key={l.item.id} className={l.paid ? 'done' : late(dayOf(l)) ? 'late' : ''}>
      <label>
        <input
          type="checkbox"
          checked={l.paid}
          onChange={() => (l.house ? actions.toggleHousePaid(l.house, month) : actions.togglePaid(l.item.id, month))}
        />
        <span className="name">
          {l.item.name}
          <small>
            {l.item.due_day ? `Dia ${dd(l.item.due_day)}` : 'Sem vencimento'}
            {!l.paid && late(dayOf(l)) && ' · vencida'}
            {filter === 'all' && ` · ${data.people.find((p) => p.id === l.item.person)?.name}`}
          </small>
        </span>
      </label>
      <strong>{money(l.amount)}</strong>
    </li>
  )

  return (
    <section className="card bills">
      <div className="ov-head">
        <h2>
          Contas a pagar
          {showsList && day !== undefined && <span className="muted"> · {day ? `Dia ${dd(day)}` : 'Sem vencimento'}</span>}
        </h2>
        {!showsList && <strong>{money(monthTotal)}</strong>}
      </div>
      {isCompact && (
        <div className="ov-head">
          <span className="muted small">
            {lines.length === 0
              ? 'Nenhuma despesa neste mês'
              : pending.length === 0
                ? 'Tudo pago neste mês'
                : plural(pending.length, 'conta pendente', 'contas pendentes')}
          </span>
          {lines.length > 0 && (
            <button className="linkish" aria-expanded={isOpen} onClick={() => setIsOpen(!isOpen)}>
              {isOpen ? 'Esconder contas' : 'Ver contas'}
            </button>
          )}
        </div>
      )}
      {showsList && (
        <>
          <BigMoney value={total} />
          <p className={`bills-when ${inDays != null && inDays < 0 ? 'neg' : ''}`}>{whenText}</p>

          {days.length > 0 && (
            <div className="chips-nav">
              <button className="icon-btn" aria-label="Vencimento anterior" disabled={index <= 0} onClick={() => go(index - 1)}>
                <Icon name="left" />
              </button>
              <div className="chips" role="tablist" aria-label="Dia de vencimento" ref={chipsRef}>
                {days.map((d) => {
                  const n = pending.filter((l) => dayOf(l) === d).length
                  return (
                    <button
                      key={d}
                      role="tab"
                      aria-selected={day === d}
                      className={`${day === d ? 'on' : ''} ${late(d) ? 'late' : ''}`}
                      onClick={() => setPicked({ month, day: d })}
                    >
                      <strong>{d ? dd(d) : 'S/D'}</strong>
                      <span className="pips" aria-label={`${n} ${n === 1 ? 'conta' : 'contas'}`}>
                        {Array.from({ length: Math.min(n, 5) }, (_, k) => (
                          <i key={k} />
                        ))}
                      </span>
                    </button>
                  )
                })}
              </div>
              <button
                className="icon-btn"
                aria-label="Próximo vencimento"
                disabled={index >= days.length - 1}
                onClick={() => go(index + 1)}
              >
                <Icon name="right" />
              </button>
            </div>
          )}

          <ul className="list checklist">
            {visible.map(row)}
            {lines.length === 0 && <li className="muted">Nenhuma despesa neste mês.</li>}
            {lines.length > 0 && pending.length === 0 && <li className="muted">Nenhuma conta pendente.</li>}
            {showPaid && paid.map(row)}
          </ul>
          {lines.length > 0 && (
            <div className="bills-foot">
              <span className="muted">
                Pendente no mês: <b>{money(monthTotal)}</b>
              </span>
              {paid.length > 0 && (
                <button className="linkish" onClick={() => setShowPaid(!showPaid)}>
                  {showPaid ? 'Esconder pagas' : `Mostrar pagas (${paid.length})`}
                </button>
              )}
            </div>
          )}
        </>
      )}
    </section>
  )
}

/** Resultado dos próximos 4 meses em barras (acima ou abaixo de zero) e o que entrou no mês. */
function NextMonths({
  data,
  month,
  filter,
  incomeLines,
  monthLabel,
  onMonth,
}: {
  data: Data
  month: string
  filter: Filter
  incomeLines: Line[]
  monthLabel: string
  onMonth: (month: string) => void
}) {
  const points = [0, 1, 2, 3].map((i) => {
    const m = addMonths(month, i)
    return { month: m, value: summarize(data, m, filter).balance }
  })
  const top = Math.max(0, ...points.map((p) => p.value))
  const bottom = Math.max(0, ...points.map((p) => -p.value))
  const range = top + bottom || 1
  const incomes = [...incomeLines].sort((a, b) => b.amount - a.amount)

  return (
    <section className="card ov-col">
      <h2>Sobra dos próximos meses</h2>
      <div className="ov-bars" style={{ gridTemplateRows: `${(top / range) * 100}% ${(bottom / range) * 100}%` }}>
        {points.map((p, i) => (
          <button
            key={p.month}
            className={`ov-bar ${p.value < 0 ? 'down' : 'up'} ${i === 0 ? 'on' : ''}`}
            style={{
              gridColumn: i + 1,
              gridRow: p.value < 0 ? 2 : 1,
              height: `${(Math.abs(p.value) / ((p.value < 0 ? bottom : top) || 1)) * 100}%`,
            }}
            onClick={() => onMonth(p.month)}
            aria-label={`${monthShort(p.month)}: ${money(p.value)}`}
          />
        ))}
      </div>
      <div className="ov-bars-labels">
        {points.map((p) => (
          <div key={p.month}>
            <strong>{monthShort(p.month)}</strong>
            <small className={p.value < 0 ? 'neg' : 'muted'}>{money(p.value).replace('R$ ', '').replace('-', '−')}</small>
          </div>
        ))}
      </div>
      <h3>O que entrou em {monthLabel}</h3>
      <ul className="list">
        {incomes.map((l) => (
          <li key={l.item.id}>
            <span className="name">
              <span>{l.item.name}</span>
            </span>
            <strong className={l.amount < 0 ? 'neg' : ''}>{money(l.amount)}</strong>
          </li>
        ))}
        {incomes.length === 0 && <li className="muted">Nenhuma renda neste mês.</li>}
      </ul>
    </section>
  )
}

/** Cartões lado a lado e as próximas faturas do escolhido. */
function CardsCompact({
  data,
  cards,
  month,
  onMonth,
  onEdit,
  onManage,
}: {
  data: Data
  cards: Card[]
  month: string
  onMonth: (month: string) => void
  onEdit: (card: Card | null) => void
  onManage: () => void
}) {
  const [pickedId, setPickedId] = useState<string | null>(null)
  const index = Math.max(
    0,
    cards.findIndex((c) => c.id === pickedId),
  )
  const card = cards[index]
  const track = useRef<HTMLDivElement>(null)
  // a seta troca o cartão; aqui o carrossel rola até ele
  const isArrowScroll = useRef(false)

  useEffect(() => {
    const el = track.current
    const target = el?.children[index] as HTMLElement | undefined
    if (!el || !target || !isArrowScroll.current) return
    el.scrollTo({ left: target.offsetLeft - el.offsetLeft, behavior: 'smooth' })
  }, [index])

  function go(next: number) {
    isArrowScroll.current = true
    setPickedId(cards[next].id)
  }

  /** Arrastar o carrossel escolhe o cartão que ficou à esquerda. */
  function onScroll() {
    const el = track.current
    const first = el?.firstElementChild as HTMLElement | undefined
    if (!el || !first) return
    const nearest = Math.min(cards.length - 1, Math.round(el.scrollLeft / (first.offsetWidth + 12)))
    const atEnd = el.scrollLeft + el.clientWidth >= el.scrollWidth - 4
    if (isArrowScroll.current) {
      if (nearest === index || atEnd) isArrowScroll.current = false
      return
    }
    if (!atEnd && nearest !== index) setPickedId(cards[nearest].id)
  }

  return (
    <section className="card ov-col">
      <div className="ov-head">
        <h2>Cartões</h2>
        {card && (
          <button className="linkish" onClick={onManage}>
            Gerenciar
          </button>
        )}
      </div>
      {!card ? (
        <div className="cards-empty">
          <p className="muted small">Cadastre seus cartões e ligue cada um à despesa da fatura.</p>
          <button className="btn primary" onClick={() => onEdit(null)}>
            Adicionar cartão
          </button>
        </div>
      ) : (
        <>
          <div className="ov-carousel">
            <div className="ov-cards" ref={track} onScroll={onScroll}>
              {cards.map((c) => (
                <button
                  key={c.id}
                  className="ov-card"
                  aria-pressed={c.id === card.id}
                  aria-label={`Cartão ${c.name}`}
                  onClick={() => setPickedId(c.id)}
                >
                  <CardFace card={c} data={data} month={month} />
                </button>
              ))}
            </div>
            {cards.length > 1 && (
              <>
                <button className="ov-arrow prev" aria-label="Cartão anterior" disabled={index === 0} onClick={() => go(index - 1)}>
                  <Icon name="left" />
                </button>
                <button
                  className="ov-arrow next"
                  aria-label="Próximo cartão"
                  disabled={index === cards.length - 1}
                  onClick={() => go(index + 1)}
                >
                  <Icon name="right" />
                </button>
              </>
            )}
          </div>
          <h3>Próximas faturas · {card.name}</h3>
          <div className="ov-invoices">
            {nextInvoices(data, card, month).map((p, i) => (
              <button key={p.month} className={i === 0 ? 'on' : ''} onClick={() => onMonth(p.month)}>
                <small>{monthShort(p.month)}</small>
                <strong>{p.value == null ? '–' : money(p.value).replace('R$ ', '')}</strong>
              </button>
            ))}
          </div>
        </>
      )}
    </section>
  )
}

/** Os maiores gastos já pagos do mês, como em Movimentações; cada um abre aquela aba. */
function TopSpends({ data, month, filter, onOpen }: { data: Data; month: string; filter: Filter; onOpen: (target: HomeTarget) => void }) {
  const top = monthTopSpends(data, month, filter)

  return (
    <section className="card">
      <div className="category-head">
        <div className="card-title">
          <h2>Maiores gastos</h2>
          <small className="muted">Já pagos no mês</small>
        </div>
      </div>
      {top.items.length === 0 ? (
        <p className="muted small">Nenhum gasto pago neste mês.</p>
      ) : (
        <>
          <ol className="top-spends">
            {top.items.map((t) => (
              <li key={t.id}>
                <button className="top-spend" onClick={() => onOpen('movements')}>
                  <span className="top-spend-name">
                    {t.description}
                    <small>
                      {t.date.slice(8, 10)}/{t.date.slice(5, 7)} · {t.category}
                    </small>
                  </span>
                  <strong>{money(t.amount)}</strong>
                </button>
              </li>
            ))}
          </ol>
          {top.items.length > 1 && (
            <div className="top-spends-foot">
              <span className="muted">
                Esses {top.items.length} somam {Math.round(pct(top.total, top.monthTotal))}% do gasto do mês
              </span>
              <strong>{money(top.total)}</strong>
            </div>
          )}
        </>
      )}
    </section>
  )
}

const TOP_EXPENSES = 5
// mesmas cores de Por categoria (.tone-0 a .tone-5)
const EXPENSE_TONES = 6

/** Despesas do mês por categoria, com as faturas de cartão numa linha própria. */
function MonthExpenses({
  data,
  lines,
  filter,
  onOpen,
}: {
  data: Data
  lines: Line[]
  filter: Filter
  onOpen: (target: HomeTarget) => void
}) {
  const groups = new Map<string, { value: number; isUncategorized: boolean }>()
  for (const l of lines) {
    const named = l.movement ?? (l.house ? 'Casa' : l.card ? 'Faturas de cartão' : l.item.category)
    const key = named || 'Outros'
    const entry = groups.get(key) ?? { value: 0, isUncategorized: false }
    groups.set(key, { value: entry.value + l.amount, isUncategorized: entry.isUncategorized || !named })
  }
  const all = [...groups]
    .map(([name, g]) => ({ name, ...g }))
    .filter((g) => g.value > 0)
    .sort((x, y) => y.value - x.value)
  const total = all.reduce((t, g) => t + g.value, 0)
  const top = all.slice(0, TOP_EXPENSES).map((g, i) => ({ ...g, tone: `tone-${i % EXPENSE_TONES}` }))
  const rest = all.slice(TOP_EXPENSES)
  const restTotal = rest.reduce((t, g) => t + g.value, 0)
  const who = filter === 'all' ? 'do casal' : `de ${data.people.find((p) => p.id === filter)?.name}`

  return (
    <section className="card ov-expenses">
      <div className="ov-head">
        <h2>Despesas do mês</h2>
        <button className="linkish" onClick={() => onOpen('entries')}>
          Ver detalhes
        </button>
      </div>
      <div>
        <BigMoney value={total} />
        <p className="ov-note">
          Gastos {who} em {plural(all.length, 'categoria', 'categorias')}
        </p>
      </div>
      {all.length === 0 ? (
        <p className="muted small">Nenhuma despesa neste mês.</p>
      ) : (
        <>
          <div className="category-stack" aria-hidden="true">
            {top.map((g) => (
              <i key={g.name} className={g.tone} style={{ flexGrow: g.value }} />
            ))}
            {restTotal > 0 && <i className="tone-rest" style={{ flexGrow: restTotal }} />}
          </div>
          <ul className="list ov-expense-list">
            {top.map((g) => (
              <li key={g.name} className={g.tone}>
                <span className="name">
                  <i className="category-dot" aria-hidden="true" />
                  <span>{g.name}</span>
                  {g.isUncategorized && <em className="tag warn">sem categoria</em>}
                </span>
                <span className="ov-expense-values">
                  <small className="muted">{Math.round(pct(g.value, total))}%</small>
                  <strong>{money(g.value)}</strong>
                </span>
              </li>
            ))}
            {rest.length > 0 && (
              <li className="tone-rest muted">
                <span className="name">
                  <i className="category-dot" aria-hidden="true" />
                  <span>Outras {plural(rest.length, 'categoria', 'categorias')}</span>
                </span>
                <span className="ov-expense-values">
                  <small>{Math.round(pct(restTotal, total))}%</small>
                  <strong>{money(restTotal)}</strong>
                </span>
              </li>
            )}
          </ul>
        </>
      )}
    </section>
  )
}

interface HouseLine {
  key: string
  person: string
  name: string
  date?: string
  amount: number
}

/** Divisão da casa: contas fixas da aba Casa e movimentações da categoria Casa, contra a meta de metade para cada. */
function HouseSplit({
  data,
  month,
  filter,
  onSettle,
  onOpen,
  isCompact,
}: {
  data: Data
  month: string
  filter: Filter
  onSettle: (from: string, to: string, amount: number) => void
  onOpen: (target: HomeTarget) => void
  /** só o total e o acerto; o detalhe fica na aba Casa */
  isCompact: boolean
}) {
  // peso das contas fixas da casa na renda (no casal o total; de uma pessoa, a parte dela)
  const fixedBills = houseMonth(data, month, filter)
  const income = cashIncome(data, month, filter)
  const houseCost = filter === 'all' ? fixedBills.total : fixedBills.mine
  const incomeShare = fixedBills.bills.length > 0 && income > 0 ? Math.round(pct(houseCost, income)) : null
  const fixed: HouseLine[] = data.houseBills.flatMap((bill) => {
    const h = data.houseAmounts.find((x) => x.bill_id === bill.id && x.month === month)
    if (!h) return []
    return data.people
      .map((p) => ({
        key: `${bill.id}:${p.id}`,
        person: p.id,
        name: bill.name,
        amount: houseAmountOf(bill, h.amount, p.id),
      }))
      .filter((l) => l.amount > 0)
  })
  const house = data.transactions.filter((t) => t.date.startsWith(month) && t.category === 'Casa')
  const purchases: HouseLine[] = housePurchases(data, month).map((t) => ({
    key: t.id,
    person: t.person,
    name: t.description,
    date: t.date,
    amount: t.amount,
  }))
  // o acerto entra como Pix: soma para quem pagou e desconta de quem recebeu; outras entradas da Casa (ex.: reserva vinda de outro banco) não mudam a divisão
  const paidBy = (id: string) =>
    [...fixed, ...purchases].filter((l) => l.person === id).reduce((t, l) => t + l.amount, 0) +
    house
      .filter((t) => t.person === id && t.description.startsWith(SETTLE_PREFIX))
      .reduce((t, x) => t + (x.direction === 'out' ? x.amount : -x.amount), 0)
  const perPerson = data.people.map((p) => ({ person: p, paid: Math.round(paidBy(p.id) * 100) / 100 }))
  const total = perPerson.reduce((t, x) => t + x.paid, 0)
  const [a, b] = perPerson
  const diff = a && b ? Math.round((a.paid - total / 2) * 100) / 100 : 0
  const debtor = diff > 0 ? b : a
  const creditor = diff > 0 ? a : b
  const dot = (id: string) => <span className={`dot ${id}`} title={data.people.find((p) => p.id === id)?.name} />

  return (
    <section className="card ov-house">
      <div className="category-head">
        <div className="card-title">
          <h2>{data.people.length > 1 ? 'Divisão da casa' : 'Casa'}</h2>
          {incomeShare != null && (
            <small className="muted">
              {money(houseCost)} · {incomeShare}% da renda
            </small>
          )}
        </div>
        {isCompact && (
          <button className="linkish" onClick={() => onOpen('house')}>
            Ver Casa
          </button>
        )}
      </div>
      {fixed.length === 0 && purchases.length === 0 ? (
        <p className="muted small">Nada da casa neste mês. Lance as contas fixas na aba Casa ou use a categoria Casa nas movimentações.</p>
      ) : (
        <>
          <BigMoney value={total} />
          {!isCompact && perPerson.length > 1 && (
            <div>
              <div className="ov-split-names">
                {perPerson.map((x) => (
                  <span key={x.person.id}>
                    {x.person.name} pagou {Math.round(pct(x.paid, total))}%
                  </span>
                ))}
              </div>
              <div className="ov-split-bar">
                {perPerson.map((x) => (
                  <span key={x.person.id} className={`bg-${x.person.id}`} style={{ flexGrow: Math.max(x.paid, 0) || 0.0001 }} />
                ))}
                <i className="ov-split-goal" title="Meta 50%" aria-hidden="true" />
              </div>
            </div>
          )}
          {!isCompact && fixed.length > 0 && (
            <div>
              <h3>Contas fixas</h3>
              <ul className="list">
                {fixed.map((l) => (
                  <li key={l.key}>
                    <span className="name">
                      {dot(l.person)}
                      <span>{l.name}</span>
                    </span>
                    <strong>{money(l.amount)}</strong>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {!isCompact && purchases.length > 0 && (
            <div>
              <h3>Compras para a casa</h3>
              <ul className="list">
                {purchases.map((l) => (
                  <li key={l.key}>
                    <span className="name">
                      {dot(l.person)}
                      <span>
                        {l.name}{' '}
                        <small className="muted">
                          · {l.date!.slice(8, 10)}/{l.date!.slice(5, 7)}
                        </small>
                      </span>
                    </span>
                    <strong>{money(l.amount)}</strong>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {perPerson.length > 1 && (
            <div className="ov-settle">
              {Math.abs(diff) < 0.01 ? (
                <p>
                  <b>Dividido em 50/50</b>
                </p>
              ) : (
                <>
                  <div>
                    <p className="ov-alert-title">Para ficar 50/50</p>
                    <p className="ov-alert-text">
                      {debtor.person.name} → {creditor.person.name} · {money(Math.abs(diff))}
                    </p>
                  </div>
                  <button className="btn" onClick={() => onSettle(debtor.person.id, creditor.person.id, Math.abs(diff))}>
                    Marcar acertado
                  </button>
                </>
              )}
            </div>
          )}
        </>
      )}
    </section>
  )
}

/** Compras parceladas em aberto: quanto sai por mês, quanto ainda falta e quando a parcela cai. */
function Installments({ data, month, filter }: { data: Data; month: string; filter: Filter }) {
  const next = addMonths(month, 1)
  const groups = new Map<string, Transaction[]>()
  for (const t of data.transactions) {
    if (!t.installment_total || t.installment_total < 2 || t.direction !== 'out') continue
    if (filter !== 'all' && t.person !== filter) continue
    const start = addMonths(t.date.slice(0, 7), -((t.installment_no ?? 1) - 1))
    const key = `${t.person}|${t.description}|${t.card_id}|${t.installment_total}|${start}`
    groups.set(key, [...(groups.get(key) ?? []), t])
  }
  const plans = [...groups.values()]
    .map((parcels) => {
      const first = parcels[0]
      const start = addMonths(first.date.slice(0, 7), -((first.installment_no ?? 1) - 1))
      const total = first.installment_total!
      const done = parcels.filter((t) => t.date.slice(0, 7) <= month).reduce((n, t) => Math.max(n, t.installment_no ?? 0), 0)
      const coming = parcels.filter((t) => t.date.slice(0, 7) > month)
      return {
        key: `${first.id}`,
        name: first.description,
        total,
        done,
        end: addMonths(start, total - 1),
        coming,
        monthly: coming[0]?.amount ?? first.amount,
      }
    })
    .filter((p) => p.coming.length > 0)
    .sort((x, y) => y.monthly - x.monthly)
  const inMonth = (m: string) =>
    plans.reduce((t, p) => t + p.coming.filter((x) => x.date.startsWith(m)).reduce((s, x) => s + x.amount, 0), 0)
  const perMonth = inMonth(next)
  const remaining = plans.reduce((t, p) => t + p.coming.reduce((s, x) => s + x.amount, 0), 0)
  const lastEnd = plans.reduce((m, p) => (p.end > m ? p.end : m), next)
  let drop: { month: string; value: number } | null = null
  for (let m = addMonths(next, 1); m <= addMonths(lastEnd, 1) && !drop; m = addMonths(m, 1)) {
    const value = inMonth(m)
    if (value < perMonth - 0.005) drop = { month: m, value }
  }

  return (
    <section className="card ov-installments">
      <div className="ov-head">
        <div className="card-title">
          <h2>Parcelamentos</h2>
          {plans.length > 0 && <small className="muted">Ainda faltam {money(remaining)}</small>}
        </div>
      </div>
      {plans.length === 0 ? (
        <p className="muted small">Nenhuma compra parcelada em aberto.</p>
      ) : (
        <>
          <div className="ov-installments-total">
            <BigMoney value={perMonth} />
            <span className="ov-note">por mês a partir de {monthName(next).toLowerCase()}</span>
          </div>
          <ul className="ov-plans">
            {plans.map((p) => (
              <li key={p.key}>
                <div className="ov-plan-top">
                  <span>{p.name}</span>
                  <strong>
                    {money(p.monthly)}
                    <small>/mês</small>
                  </strong>
                </div>
                <div className="ov-plan-bar">
                  <div className="ov-plan-track">
                    <i style={{ width: `${(p.done / p.total) * 100}%` }} />
                  </div>
                  <small>
                    {p.done}/{p.total} · até {monthShort(p.end).toLowerCase()}
                  </small>
                </div>
              </li>
            ))}
          </ul>
          {drop && (
            <p className="ov-drop">
              {drop.value > 0
                ? `Em ${monthName(drop.month).toLowerCase()} a parcela cai para ${money(drop.value)}/mês`
                : `Em ${monthName(drop.month).toLowerCase()} as parcelas acabam`}
            </p>
          )}
        </>
      )}
    </section>
  )
}
