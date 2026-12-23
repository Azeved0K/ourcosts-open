import { Fragment, useState, type ReactNode } from 'react'
import type { HomeTarget } from '../home/Home'
import Icon from '../../shared/icons'
import {
  addMonths,
  entersEntries,
  fmt,
  houseAmountOf,
  houseShare,
  isPending,
  isPlanned,
  METHODS,
  money,
  monthName,
  monthShort,
  parseMoney,
  summarize,
  todayDate,
  type Filter,
} from '../../domain/lib'
import type { Data, Method, Transaction } from '../../domain/types'

interface StaticValue {
  amount: number
  paid: boolean
}

const methodLabel = (m: Method) => METHODS.find((x) => x.id === m)?.label ?? m

interface Props {
  data: Data
  month: string
  filter: Filter
  onOpen: (target: HomeTarget) => void
}

export function Cell({ value, onCommit }: { value: number | undefined; onCommit: (v: number | null) => void }) {
  const shown = value == null ? '' : fmt(value)
  const [text, setText] = useState<string | null>(null) // null = não está editando
  const [invalid, setInvalid] = useState(false)

  function commit() {
    if (text == null) return
    const trimmed = text.trim()
    const parsed = parseMoney(trimmed)
    if (trimmed && parsed == null) return setInvalid(true)
    if (parsed !== (value ?? null)) onCommit(parsed)
    setText(null)
    setInvalid(false)
  }

  return (
    <input
      className="cell"
      inputMode="decimal"
      placeholder="–"
      aria-invalid={invalid}
      value={text ?? shown}
      onFocus={(e) => {
        setText(shown)
        e.target.select()
      }}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur()
        if (e.key === 'Escape') {
          setText(null)
          setInvalid(false)
        }
      }}
    />
  )
}

/** Conta prevista: as repetições de um lançamento (ou uma movimentação fixa ou pendente) numa linha só. */
interface PlanRow {
  key: string
  name: string
  person: string
  direction: Transaction['direction']
  isFixed: boolean
  day: number
  byMonth: Map<string, Transaction[]>
}

/** Aba Lançamentos: o plano do mês ou de 6 meses, só para leitura. Tudo é lançado em Movimentações. */
export default function Entries({ data, month, filter, onOpen }: Props) {
  // padrão: só o mês aberto; "6 meses" mostra a visão geral
  const [span, setSpan] = useState<1 | 6>(1)
  const [open, setOpen] = useState<Set<string>>(new Set())
  const months = Array.from({ length: span }, (_, i) => addMonths(month, i))
  const sums = months.map((m) => summarize(data, m, filter))
  const personName = (id: string) => data.people.find((p) => p.id === id)?.name
  const today = todayDate()

  // o que conta: fora crédito (já está na fatura) e entrada no vale (não passa pela conta)
  const inScope = data.transactions.filter(
    (t) =>
      entersEntries(t) &&
      !(t.direction === 'in' && t.method === 'vale') &&
      months.some((m) => t.date.startsWith(m)) &&
      (filter === 'all' || t.person === filter),
  )
  const plans = new Map<string, PlanRow>()
  for (const t of inScope.filter((x) => isPlanned(x, today)).sort((a, b) => a.date.localeCompare(b.date))) {
    const key = t.series_id ?? t.id
    const row = plans.get(key) ?? {
      key,
      name: t.description,
      person: t.person,
      direction: t.direction,
      isFixed: t.is_fixed,
      day: Number(t.date.slice(8)),
      byMonth: new Map<string, Transaction[]>(),
    }
    const m = t.date.slice(0, 7)
    row.byMonth.set(m, [...(row.byMonth.get(m) ?? []), t])
    plans.set(key, row)
  }
  const loose = inScope.filter((t) => !isPlanned(t, today))

  const toggle = (id: string) =>
    setOpen((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })

  const planValues = (row: PlanRow) =>
    months.map((m) => {
      const list = row.byMonth.get(m)
      if (!list) return null
      return { amount: round2(list.reduce((t, x) => t + x.amount, 0)), paid: list.every((x) => !isPending(x, today)) }
    })
  const txValues = (t: Transaction) => months.map((m) => (t.date.startsWith(m) ? { amount: t.amount, paid: true } : null))
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

  /** Células só de leitura: valor e marca de pago; o fundo colorido só aparece na despesa que falta pagar. */
  const staticCells = (values: (StaticValue | null)[], direction: Transaction['direction'] = 'out') =>
    values.map((v, i) => {
      const isDue = direction === 'out' && v != null && !v.paid
      return (
        <td key={months[i]} className={isDue ? 'due' : ''}>
          <div className="cellwrap">
            <span className="cell static">{v ? fmt(v.amount) : '–'}</span>
            <span className="paid-mark">
              {v?.paid && <Icon name="check" size={14} />}
              {(v?.paid || isDue) && <span className="sr-only">{isDue ? 'Falta pagar' : 'Pago'}</span>}
            </span>
          </div>
        </td>
      )
    })

  /** Etiqueta da linha pendente; no grupo pago em parte, diz quantas faltam. Em 6 meses quem marca é a célula. */
  const dueTag = (rowsValues: (StaticValue | null)[][]) => {
    if (span !== 1) return null
    const present = rowsValues.flatMap((v) => v.filter((x) => x != null))
    const due = present.filter((v) => !v.paid).length
    if (due === 0) return null
    return <em className="tag tag-due">{due === present.length ? 'Falta pagar' : `Falta pagar ${due} de ${present.length}`}</em>
  }

  const sumValues = (rowsValues: (StaticValue | null)[][]) =>
    months.map((_, i) => {
      const present = rowsValues.map((v) => v[i]).filter((v): v is StaticValue => v != null)
      if (present.length === 0) return null
      return { amount: round2(present.reduce((t, v) => t + v.amount, 0)), paid: present.every((v) => v.paid) }
    })

  /** Linha que agrupa outras (categoria, faturas, casa) e abre para mostrar o detalhe. */
  const groupRow = (
    id: string,
    label: string,
    tag: string,
    rowsValues: (StaticValue | null)[][],
    direction: Transaction['direction'],
    children: ReactNode,
  ) => {
    const isOpen = open.has(id)
    return (
      <Fragment key={id}>
        <tr className="house-row group-row">
          <th scope="row">
            <button className="rowname group-toggle" aria-expanded={isOpen} onClick={() => toggle(id)}>
              <span className={`group-chevron ${isOpen ? 'open' : ''}`}>
                <Icon name="chevronDown" size={14} />
              </span>
              {label}
              <em className="tag">{tag}</em>
              {direction === 'out' && dueTag(rowsValues)}
            </button>
          </th>
          {staticCells(sumValues(rowsValues), direction)}
        </tr>
        {isOpen && children}
      </Fragment>
    )
  }

  const planRows = (direction: Transaction['direction']) =>
    [...plans.values()]
      .filter((r) => r.direction === direction)
      .sort((a, b) => Number(b.isFixed) - Number(a.isFixed) || a.day - b.day)
      .map((row) => (
        <tr key={row.key} className={`house-row ${row.isFixed ? 'fixed-row' : ''}`}>
          <th scope="row">
            <span className="rowname static">
              {filter === 'all' && <span className={`dot ${row.person}`} title={personName(row.person)} />}
              {row.name}
              {row.isFixed && <em className="tag tag-fixed">Fixo</em>}
              <small>Dia {String(row.day).padStart(2, '0')}</small>
              {direction === 'out' && dueTag([planValues(row)])}
            </span>
          </th>
          {staticCells(planValues(row), direction)}
        </tr>
      ))

  // movimentações avulsas da mesma categoria numa linha que abre
  const categoryGroups = (direction: Transaction['direction']) => {
    const txs = loose.filter((t) => t.direction === direction)
    const categories = [...new Set(txs.map((t) => t.category))].sort((a, b) => a.localeCompare(b))
    return categories.map((category) => {
      const catTxs = txs.filter((t) => t.category === category).sort((a, b) => a.date.localeCompare(b.date))
      return groupRow(
        `cat|${direction}|${category}`,
        category,
        plural(catTxs.length, 'movimentação', 'movimentações'),
        catTxs.map(txValues),
        direction,
        catTxs.map((t) => (
          <tr key={t.id} className="house-row sub-row">
            <th scope="row">
              <span className="rowname static">
                {filter === 'all' && <span className={`dot ${t.person}`} title={personName(t.person)} />}
                {t.description}
                <small>
                  {t.date.slice(8, 10)}/{t.date.slice(5, 7)} · {methodLabel(t.method)}
                </small>
              </span>
            </th>
            {staticCells(txValues(t), direction)}
          </tr>
        )),
      )
    })
  }

  // faturas dos cartões (valor lançado + compras no crédito; editam-se em Cartões)
  const cardRows = data.cards
    .filter((c) => filter === 'all' || c.person === filter)
    .map((card) => ({
      card,
      values: months.map((m) => {
        const invoice = data.cardInvoices.find((i) => i.card_id === card.id && i.month === m)
        return invoice && invoice.amount !== 0 ? { amount: invoice.amount, paid: invoice.paid } : null
      }),
    }))
    .filter((r) => r.values.some(Boolean))
  const cardsGroup =
    cardRows.length > 0 &&
    groupRow(
      'faturas',
      'Faturas',
      plural(cardRows.length, 'cartão', 'cartões'),
      cardRows.map((r) => r.values),
      'out',
      cardRows.map(({ card, values }) => (
        <tr key={card.id} className="house-row sub-row">
          <th scope="row">
            <span className="rowname static">
              {filter === 'all' && <span className={`dot ${card.person}`} title={personName(card.person)} />}
              {`Fatura ${card.name}`}
              {card.due_day && <small>Dia {String(card.due_day).padStart(2, '0')}</small>}
              {dueTag([values])}
            </span>
          </th>
          {staticCells(values)}
        </tr>
      )),
    )

  // contas da casa (editam-se em Casa); no filtro de uma pessoa mostra a parte dela
  const houseRows = data.houseBills
    .map((bill) => {
      const pct = filter === 'all' ? 1 : houseShare(bill.share, filter)
      const values = months.map((m) => {
        const h = data.houseAmounts.find((x) => x.bill_id === bill.id && x.month === m)
        if (!h) return null
        return { amount: filter === 'all' ? h.amount : houseAmountOf(bill, h.amount, filter), paid: h.paid }
      })
      return { bill, pct, values }
    })
    .filter((r) => r.pct > 0 && r.values.some(Boolean))
  const houseGroup =
    houseRows.length > 0 &&
    groupRow(
      'casa',
      'Contas da casa',
      plural(houseRows.length, 'conta', 'contas'),
      houseRows.map((r) => r.values),
      'out',
      houseRows.map(({ bill, pct, values }) => (
        <tr key={bill.id} className="house-row sub-row">
          <th scope="row">
            <span className="rowname static">
              {bill.name}
              {pct < 1 && <em className="tag">{Math.round(pct * 100)}%</em>}
              {dueTag([values])}
            </span>
          </th>
          {staticCells(values)}
        </tr>
      )),
    )

  // no casal a conta da casa tem uma linha por pessoa, mas é uma conta só
  const dueCount = new Set(sums[0].expenseLines.filter((l) => !l.paid).map((l) => l.house ?? l.item.id)).size

  const total = (label: string, pick: (i: number) => number, cls = '') => (
    <tr className={`total ${cls}`}>
      <th scope="row">{label}</th>
      {months.map((m, i) => (
        <td key={m} className={pick(i) < 0 ? 'neg' : ''}>
          {fmt(pick(i))}
        </td>
      ))}
    </tr>
  )

  return (
    <section className="card tablecard">
      <div className="table-head">
        <h2>Lançamentos de {span === 1 ? monthName(month).toLowerCase() : `${monthShort(month)} a ${monthShort(months[5])}`}</h2>
        <div className="table-tools">
          <button className="linkish" onClick={() => onOpen('movements')}>
            Lançar ou editar em Movimentações
          </button>
          <div className="seg span-toggle" role="group" aria-label="Período">
            <button className={span === 1 ? 'on' : ''} aria-pressed={span === 1} onClick={() => setSpan(1)}>
              Mês
            </button>
            <button className={span === 6 ? 'on' : ''} aria-pressed={span === 6} onClick={() => setSpan(6)}>
              6 meses
            </button>
          </div>
        </div>
      </div>
      {span === 1 && sums[0].expenseLines.length > 0 && (
        <p className="entries-status">
          {dueCount > 0 ? (
            <span className="pill warn">
              Falta pagar {dueCount} · {money(sums[0].unpaid)}
            </span>
          ) : (
            <span className="pill ok">Tudo pago</span>
          )}
          <span>Pago {money(sums[0].paid)}</span>
        </p>
      )}
      <div className="tablewrap">
        <table className={span === 1 ? 'single' : ''}>
          <thead>
            <tr>
              <th scope="col">Lançamento</th>
              {months.map((m) => (
                <th key={m} scope="col">
                  {span === 1 ? (
                    <span className="th-paid">
                      <span className="sr-only">Valor e </span>Pago
                    </span>
                  ) : (
                    monthShort(m)
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr className="group">
              <th colSpan={7}>Despesas</th>
            </tr>
            {/* ordem: contas previstas (fixas primeiro), categorias das avulsas, faturas e casa */}
            {planRows('out')}
            {categoryGroups('out')}
            {cardsGroup}
            {houseGroup}
            {total('Total gastos', (i) => sums[i].expenses)}
            <tr className="group">
              <th colSpan={7}>Rendas</th>
            </tr>
            {planRows('in')}
            {categoryGroups('in')}
            {total('Renda total', (i) => sums[i].income)}
            {total('Saldo', (i) => sums[i].balance, 'strong')}
          </tbody>
        </table>
      </div>
    </section>
  )
}

const round2 = (n: number) => Math.round(n * 100) / 100
