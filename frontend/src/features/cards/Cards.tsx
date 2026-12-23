import { useRef, useState, type FormEvent } from 'react'
import Icon from '../../shared/icons'
import { addMonths, currentMonth, fmt, invoiceMonth, money, monthName, monthShort, parseMoney, todayDate, withDay } from '../../domain/lib'
import { Cell } from '../movements/Entries'
import type { Card, CardStyle, Data, Person, Transaction } from '../../domain/types'

export const STYLES: { id: CardStyle; label: string }[] = [
  { id: 'black', label: 'Preto' },
  { id: 'orange', label: 'Laranja' },
  { id: 'purple', label: 'Roxo' },
  { id: 'green', label: 'Verde' },
  { id: 'red', label: 'Vermelho' },
  { id: 'blue', label: 'Azul' },
  { id: 'gold', label: 'Dourado' },
  { id: 'lime', label: 'Verde-claro' },
  { id: 'forest', label: 'Verde-escuro' },
  { id: 'graphite', label: 'Grafite' },
]

const dd = (n: number) => String(n).padStart(2, '0')

/** Fatura do cartão no mês: valor lançado + compras no crédito (os dados chegam com withCardCharges). */
export function invoice(data: Data, card: Card, month: string) {
  const row = data.cardInvoices.find((x) => x.card_id === card.id && x.month === month)
  return { amount: row?.amount ?? null, paid: row?.paid ?? false }
}

/** Limite livre estimado: limite menos as faturas ainda não pagas, do mês atual em diante. */
export function freeLimit(data: Data, card: Card): number | null {
  if (card.credit_limit == null) return null
  const now = currentMonth()
  const open = data.cardInvoices.filter((a) => a.card_id === card.id && a.month >= now && !a.paid).reduce((t, a) => t + a.amount, 0)
  return card.credit_limit - open
}

function Chip() {
  return (
    <span className="cc-chip" aria-hidden="true">
      <i />
      <i />
      <i />
    </span>
  )
}

export function CardFace({ card, data, month, owner }: { card: Card; data: Data; month: string; owner?: string }) {
  const inv = invoice(data, card, month)
  const free = freeLimit(data, card)
  const status = inv.amount == null ? 'Sem fatura' : inv.paid ? 'Paga' : 'Aberta'
  return (
    <div className={`cc cc-${card.style}`}>
      <div className="cc-top">
        <strong>{card.name}</strong>
        <span className="cc-pill">{status}</span>
      </div>
      <div className="cc-mid">
        <Chip />
        <span className="cc-brand">{card.name.toUpperCase()}</span>
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          aria-hidden="true"
        >
          <path d="M8.5 7.5a6 6 0 0 1 0 9M12 5a9.5 9.5 0 0 1 0 14M15.5 2.5a13 13 0 0 1 0 19" />
        </svg>
      </div>
      <div className="cc-foot">
        <div>
          <small>Vence</small>
          <b>{card.due_day ? `${dd(card.due_day)}/${month.slice(5)}` : '–'}</b>
        </div>
        {owner && (
          <div>
            <small>De</small>
            <b>{owner}</b>
          </div>
        )}
        <div className="cc-right">
          <small>Limite livre</small>
          <b>{free == null ? '–' : money(free)}</b>
        </div>
      </div>
    </div>
  )
}

export const nextInvoices = (data: Data, card: Card, month: string) =>
  [0, 1, 2].map((i) => {
    const m = addMonths(month, i)
    return { month: m, value: invoice(data, card, m).amount }
  })

export interface InvoiceActions {
  setAmount: (cardId: string, month: string, amount: number | null) => void
  togglePaid: (cardId: string, month: string) => void
}

/** Mês em que a fatura de `month` fecha, no formato aaaa-mm-dd; null sem dia de fechamento. */
function closingDate(card: Card, month: string): string | null {
  if (card.closing_day == null || card.due_day == null) return null
  const closesIn = card.due_day > card.closing_day ? month : addMonths(month, -1)
  return `${closesIn}-${dd(card.closing_day)}`
}

const lower = (m: string) => monthName(m).toLowerCase()

/** Aba Cartões: resumo das faturas no topo e, em cada cartão, a fatura do mês escolhido em destaque. */
export function CardsPage({
  data,
  cards,
  month,
  onEdit,
  invoices,
}: {
  data: Data
  cards: Card[]
  month: string
  onEdit: (card: Card | null) => void
  invoices: InvoiceActions
}) {
  const next = addMonths(month, 1)
  const thisMonth = cards.map((c) => invoice(data, c, month)).filter((inv) => inv.amount != null)
  const total = thisMonth.reduce((t, inv) => t + (inv.amount ?? 0), 0)
  const open = thisMonth.filter((inv) => !inv.paid).length
  const nextTotal = cards.reduce((t, c) => t + (invoice(data, c, next).amount ?? 0), 0)
  const limits = cards.map((c) => freeLimit(data, c)).filter((v): v is number => v != null)
  const freeTotal = limits.reduce((t, v) => t + v, 0)

  // no celular a grade vira carrossel (rolagem com encaixe); as bolinhas acompanham
  const track = useRef<HTMLDivElement>(null)
  const [active, setActive] = useState(0)
  function onScroll() {
    const el = track.current
    if (!el || !el.firstElementChild) return
    const step = (el.firstElementChild as HTMLElement).offsetWidth + 12
    setActive(Math.min(cards.length - 1, Math.round(el.scrollLeft / step)))
  }
  function goTo(k: number) {
    const el = track.current
    const target = el?.children[k] as HTMLElement | undefined
    if (el && target) el.scrollTo({ left: target.offsetLeft - el.offsetLeft, behavior: 'smooth' })
  }

  return (
    <div className="cards-page roomy">
      <section className="card cards-summary" aria-label="Resumo dos cartões">
        <div>
          <p className="ov-label">Faturas de {lower(month)}</p>
          <div className="cards-summary-value">
            <strong>{money(total)}</strong>
            {thisMonth.length > 0 && (
              <span className={`pill ${open === 0 ? 'ok' : ''}`}>{open === 0 ? 'Tudo pago' : `${open} em aberto`}</span>
            )}
          </div>
        </div>
        <div>
          <p className="ov-label">A pagar em {lower(next)}</p>
          <div className="cards-summary-value">
            <strong>{money(nextTotal)}</strong>
          </div>
        </div>
        {limits.length > 0 && (
          <div>
            <p className="ov-label">Limite livre somado</p>
            <div className="cards-summary-value">
              <strong className={freeTotal < 0 ? 'neg' : ''}>{money(freeTotal)}</strong>
            </div>
          </div>
        )}
        <button className="btn cards-new" onClick={() => onEdit(null)}>
          <Icon name="plus" /> Novo cartão
        </button>
      </section>

      {cards.length === 0 && <section className="card muted">Nenhum cartão cadastrado ainda.</section>}

      <div className="cards-grid" ref={track} onScroll={onScroll}>
        {cards.map((c) => (
          <CardPanel key={c.id} card={c} data={data} month={month} invoices={invoices} onEdit={() => onEdit(c)} />
        ))}
      </div>
      {cards.length > 1 && (
        <div className="cards-dots" role="tablist" aria-label="Cartões">
          {cards.map((c, k) => (
            <button
              key={c.id}
              role="tab"
              aria-selected={k === active}
              aria-label={`Ir para o cartão ${c.name}`}
              className={k === active ? 'on' : ''}
              onClick={() => goTo(k)}
            />
          ))}
        </div>
      )}
    </div>
  )
}

interface InvoiceValueProps {
  card: Card
  data: Data
  month: string
  label: string
  onCommit: InvoiceActions['setAmount']
}

/** Valor da fatura de um mês, que se edita no lugar. */
function InvoiceValue({ card, data, month, label, onCommit }: InvoiceValueProps) {
  return (
    <label className="invoice-next-value">
      <span className="sr-only">
        {label} de {lower(month)} (R$)
      </span>
      <span className="cur" aria-hidden="true">
        R$
      </span>
      <Cell value={invoice(data, card, month).amount ?? undefined} onCommit={(v) => onCommit(card.id, month, v)} />
    </label>
  )
}

/** Bloco cinza com a fatura que ainda dá para mudar: a do mês ou, se ela já foi paga, a próxima. */
function HighlightedInvoice({
  card,
  data,
  month,
  isNext,
  onCommit,
}: Omit<InvoiceValueProps, 'label'> & {
  isNext: boolean
}) {
  const today = todayDate()
  const closes = closingDate(card, month)
  const isPaid = invoice(data, card, month).paid
  const status = isPaid ? 'Paga' : closes == null ? null : today > closes ? 'Fechada' : 'Aberta'
  const receivesPurchases = closes != null && invoiceMonth(card, today) === month

  return (
    <div className="invoice-now">
      <div className="invoice-now-head">
        <span>
          {isNext ? `Próxima: ${lower(month)}` : `Fatura de ${lower(month)}`}
          {card.due_day ? ` · vence ${dd(card.due_day)}/${month.slice(5)}` : ''}
        </span>
        {status && <span className="pill">{status}</span>}
      </div>
      <label className="invoice-now-value">
        <span className="sr-only">Valor da fatura de {lower(month)} (R$)</span>
        <span className="cur" aria-hidden="true">
          R$
        </span>
        <Cell value={invoice(data, card, month).amount ?? undefined} onCommit={(v) => onCommit(card.id, month, v)} />
      </label>
      {isNext && receivesPurchases && <small>Novas compras entram aqui</small>}
    </div>
  )
}

/** Um cartão: a fatura do mês escolhido, as próximas e o destaque na que ainda falta pagar. */
function CardPanel({
  card,
  data,
  month,
  invoices,
  onEdit,
}: {
  card: Card
  data: Data
  month: string
  invoices: InvoiceActions
  onEdit: () => void
}) {
  const focus = month
  const focusInvoice = invoice(data, card, focus)
  const free = freeLimit(data, card)
  const today = todayDate()
  const closes = closingDate(card, focus)
  const isClosed = closes != null && today > closes
  const isPaid = focusInvoice.paid
  // com a fatura do mês paga, o destaque passa para a próxima
  const highlighted = isPaid ? addMonths(focus, 1) : focus
  const after = [1, 2, 3, 4].map((i) => addMonths(focus, i)).filter((m) => m > highlighted)
  const [isPurchasesOpen, setIsPurchasesOpen] = useState(false)

  const note =
    free != null && free < 0
      ? `Passou ${money(-free)} do limite. Confira se o limite cadastrado está certo.`
      : closes == null
        ? null
        : isClosed
          ? `${monthName(focus)} já fechou. Novas compras entram em ${lower(invoiceMonth(card, today))}.`
          : `Fecha em ${closes.slice(8)}/${closes.slice(5, 7)}. Compras até lá entram em ${lower(focus)}.`

  // depois de paga, o aviso só interessa se passou do limite ou se a fatura ainda recebe compras
  const showsNote = note != null && (!isPaid || !isClosed || (free != null && free < 0))

  return (
    <section className="card card-panel">
      <CardFace card={card} data={data} month={focus} />
      {showsNote && <p className={`card-note ${free != null && free < 0 ? 'warn' : ''}`}>{note}</p>}

      {isPaid && (
        <div className="invoice-paid">
          <Icon name="check" size={18} />
          <div>
            <b>{monthName(focus)} paga</b>
            {card.due_day != null && (
              <small>
                {withDay(focus, card.due_day) < today ? 'Venceu' : 'Vence'} em {dd(card.due_day)}/{focus.slice(5)}
              </small>
            )}
          </div>
          <InvoiceValue card={card} data={data} month={focus} label="Valor da fatura" onCommit={invoices.setAmount} />
        </div>
      )}
      <HighlightedInvoice card={card} data={data} month={highlighted} isNext={isPaid} onCommit={invoices.setAmount} />

      <div>
        {!isPaid && <h3 className="caps">Depois</h3>}
        <ul className="invoice-next">
          {after.map((m) => (
            <li key={m}>
              <span>{monthShort(m)}</span>
              <InvoiceValue card={card} data={data} month={m} label="Fatura" onCommit={invoices.setAmount} />
            </li>
          ))}
        </ul>
      </div>

      <div className="card-foot">
        {!isPaid && (
          <button className="btn primary" disabled={focusInvoice.amount == null} onClick={() => invoices.togglePaid(card.id, focus)}>
            Marcar paga
          </button>
        )}
        <button className="btn" onClick={() => setIsPurchasesOpen(true)}>
          Ver movimentações
        </button>
        <div className="card-links">
          {isPaid && (
            <button className="linkish card-edit" onClick={() => invoices.togglePaid(card.id, focus)}>
              Desmarcar paga
            </button>
          )}
          <button className="linkish card-edit" onClick={onEdit}>
            Editar cartão
          </button>
        </div>
      </div>
      {isPurchasesOpen && <CardPurchasesModal card={card} data={data} month={focus} onClose={() => setIsPurchasesOpen(false)} />}
    </section>
  )
}

/** Compras no crédito que caem na fatura do mês de um cartão, da mais recente para a mais antiga. */
function invoicePurchases(data: Data, card: Card, month: string): Transaction[] {
  return data.transactions
    .filter((t) => t.method === 'credito' && t.card_id === card.id && invoiceMonth(card, t.date) === month)
    .sort((a, b) => b.date.localeCompare(a.date))
}

function CardPurchasesModal({ card, data, month, onClose }: { card: Card; data: Data; month: string; onClose: () => void }) {
  const purchases = invoicePurchases(data, card, month)
  const total = purchases.reduce((t, p) => t + (p.direction === 'in' ? -p.amount : p.amount), 0)
  // a fatura já chega somada com as compras: o que sobra foi digitado direto na fatura
  const typedAmount = Math.round(((invoice(data, card, month).amount ?? 0) - total) * 100) / 100
  const title = `${card.name} · fatura de ${lower(month)}`

  return (
    <div className="overlay" onClick={(e) => e.target === e.currentTarget && onClose()} onKeyDown={(e) => e.key === 'Escape' && onClose()}>
      <div className="card modal" role="dialog" aria-modal="true" aria-label={title}>
        <div className="card-title">
          <h2>{title}</h2>
          <small className="muted">
            {purchases.length} {purchases.length === 1 ? 'compra' : 'compras'} · {money(total)}
          </small>
        </div>
        {typedAmount > 0 && <p className="muted small">Mais {money(typedAmount)} digitados direto na fatura, sem compra lançada.</p>}
        {purchases.length === 0 ? (
          <p className="muted small">Nenhuma compra no crédito nesta fatura.</p>
        ) : (
          <ul className="list card-purchases">
            {purchases.map((p) => (
              <li key={p.id}>
                <span className="name">
                  <span>
                    {p.description}
                    <small className="muted">
                      {' '}
                      · {p.date.slice(8, 10)}/{p.date.slice(5, 7)} · {p.category}
                      {p.installment_total != null && ` · parcela ${p.installment_no}/${p.installment_total}`}
                    </small>
                  </span>
                </span>
                <strong className={p.direction === 'in' ? 'pos' : ''}>
                  {p.direction === 'in' ? '+ ' : '− '}
                  {money(p.amount)}
                </strong>
              </li>
            ))}
          </ul>
        )}
        <div className="modal-foot">
          <span className="grow" />
          <button type="button" className="btn primary" onClick={onClose} autoFocus>
            Fechar
          </button>
        </div>
      </div>
    </div>
  )
}

export function CardModal({
  card,
  data,
  people,
  defaultPerson,
  onSave,
  onDelete,
  onClose,
}: {
  card: Card | null
  data: Data
  people: Person[]
  defaultPerson: string
  onSave: (card: Card) => void
  onDelete: (id: string) => void
  onClose: () => void
}) {
  const [name, setName] = useState(card?.name ?? '')
  const [person, setPerson] = useState(card?.person ?? defaultPerson)
  const [style, setStyle] = useState<CardStyle>(card?.style ?? 'black')
  const [closing, setClosing] = useState(card?.closing_day?.toString() ?? '')
  const [due, setDue] = useState(card?.due_day?.toString() ?? '')
  const [limit, setLimit] = useState(card?.credit_limit != null ? fmt(card.credit_limit) : '')
  const [error, setError] = useState<string | null>(null)

  const day = (s: string) => {
    if (!s.trim()) return null
    const n = Number(s)
    return Number.isInteger(n) && n >= 1 && n <= 31 ? n : NaN
  }

  function submit(e: FormEvent) {
    e.preventDefault()
    const c = day(closing)
    const d = day(due)
    const l = limit.trim() ? parseMoney(limit) : null
    if (!name.trim()) return setError('Dê um nome ao cartão.')
    if (Number.isNaN(c) || Number.isNaN(d)) return setError('Os dias precisam estar entre 1 e 31.')
    if (limit.trim() && l == null) return setError('Limite inválido. Exemplo: 5.000,00')
    onSave({
      id: card?.id ?? crypto.randomUUID(),
      sort: card?.sort ?? data.cards.length,
      name: name.trim(),
      person,
      style,
      closing_day: c,
      due_day: d,
      credit_limit: l,
    })
  }

  return (
    <div className="overlay" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <form className="card modal" onSubmit={submit} role="dialog" aria-modal="true" aria-label={card ? 'Editar cartão' : 'Novo cartão'}>
        <h2>{card ? 'Editar cartão' : 'Novo cartão'}</h2>
        <div className="cc-preview">
          <CardFace
            card={
              {
                ...(card ?? { id: 'x', sort: 0, credit_limit: null, closing_day: null }),
                name: name || 'Cartão',
                person,
                style,
                due_day: day(due) || null,
              } as Card
            }
            data={data}
            month={currentMonth()}
          />
        </div>
        <div className="row">
          <label>
            Nome
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Itaú" autoFocus />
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
        <div className="swatches" role="radiogroup" aria-label="Cor do cartão">
          {STYLES.map((s) => (
            <button
              type="button"
              key={s.id}
              role="radio"
              aria-checked={style === s.id}
              aria-label={s.label}
              className={`swatch cc-${s.id}`}
              onClick={() => setStyle(s.id)}
            />
          ))}
        </div>
        <div className="row">
          <label>
            Fecha dia
            <input inputMode="numeric" value={closing} onChange={(e) => setClosing(e.target.value)} placeholder="Ex.: 28" />
          </label>
          <label>
            Vence dia
            <input inputMode="numeric" value={due} onChange={(e) => setDue(e.target.value)} placeholder="Ex.: 5" />
          </label>
          <label>
            Limite total
            <input inputMode="decimal" value={limit} onChange={(e) => setLimit(e.target.value)} placeholder="Ex.: 5.000,00" />
          </label>
        </div>
        {error && (
          <p className="neg" role="alert">
            {error}
          </p>
        )}
        <div className="modal-foot">
          {card && (
            <button
              type="button"
              className="btn danger"
              onClick={() => confirm(`Excluir o cartão ${card.name}? A despesa da fatura continua.`) && onDelete(card.id)}
            >
              Excluir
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
