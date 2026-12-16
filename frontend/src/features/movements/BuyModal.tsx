import { useState, type FormEvent } from 'react'
import { freeLimit, invoice } from '../cards/Cards'
import Icon from '../../shared/icons'
import { currentMonth, fmt, invoiceMonth, latestBalance, money, monthName, movementsSince, parseMoney, summarize } from '../../domain/lib'
import { installmentRows } from './Movements'
import SlidingPill from '../../shared/SlidingPill'
import type { Card, Data, Person, Transaction, WishItem } from '../../domain/types'

type Tone = 'ok' | 'warn' | 'bad' | 'none'

/** none = sem limite ou saldo cadastrado: não dá para dizer se cabe, então não mostra selo */
const CHIP: Record<Tone, string> = { ok: 'Cabe', warn: 'Aperta', bad: 'Sem limite', none: '' }

interface PayOption {
  id: string
  name: string
  sub: string
  chip: string
  tone: Tone
  detail: string
  /** cartão usado, para parcelar */
  card?: Card
  build: (price: number, parts: number) => Transaction[]
}

const CATEGORY = 'Compras'
const today = () => new Date().toLocaleDateString('sv-SE')
const half = (price: number) => Math.round(price * 50) / 100

/** Movimentação à vista com os campos fixos da compra. */
function movement(
  fields: Pick<Transaction, 'person' | 'description' | 'amount' | 'direction' | 'method'> & { card_id?: string | null },
): Transaction {
  return {
    id: crypto.randomUUID(),
    created_at: new Date().toISOString(),
    date: today(),
    category: CATEGORY,
    card_id: fields.card_id ?? null,
    installment_no: null,
    installment_total: null,
    paid: true,
    series_id: null,
    is_fixed: false,
    ...fields,
  }
}

/** Compra no crédito, à vista ou parcelada. */
function onCard(card: Card, person: string, description: string, price: number, parts: number): Transaction[] {
  const base = { person, description, direction: 'out' as const, method: 'credito' as const, card_id: card.id, category: CATEGORY }
  return parts > 1
    ? installmentRows({ ...base, paid: true, series_id: null, is_fixed: false }, price, parts, today())
    : [movement({ ...base, amount: price })]
}

/** Quanto tem na conta agora e quanto sobra depois das contas do mês e da compra; null sem saldo informado. */
function accountAfter(data: Data, person: string, amount: number) {
  const latest = latestBalance(data, person)
  if (!latest) return null
  const now = latest.amount + movementsSince(data, person, latest)
  const unpaid = summarize(data, currentMonth(), person).unpaid
  return { now, unpaid, after: now - unpaid - amount }
}

function cardOption(data: Data, card: Card, price: number, parts: number, name: string, build: PayOption['build']): PayOption {
  const free = freeLimit(data, card)
  const month = invoiceMonth(card, today())
  const before = invoice(data, card, month).amount ?? 0
  const first = parts > 1 ? Math.floor((price * 100) / parts) / 100 : price
  const tone: Tone = free == null ? 'none' : free < price ? 'bad' : 'ok'
  return {
    id: `card:${card.id}:${name}`,
    name,
    sub: free == null ? 'Limite não cadastrado' : `Limite livre ${money(free)}`,
    chip: CHIP[tone],
    tone,
    detail:
      tone === 'bad'
        ? `Faltam ${money(price - free!)} de limite`
        : `Entra na fatura de ${monthName(month).toLowerCase()}: ${money(before)} → ${money(before + first)}`,
    card,
    build,
  }
}

function pixOption(data: Data, person: Person, price: number, description: string): PayOption {
  const account = accountAfter(data, person.id, price)
  const build = (value: number) => [movement({ person: person.id, description, amount: value, direction: 'out', method: 'pix' })]
  if (!account) {
    return {
      id: `pix:${person.id}`,
      name: `Pix · conta de ${person.name}`,
      sub: 'Saldo em conta não informado',
      chip: CHIP.none,
      tone: 'none',
      detail: 'Informe o saldo na Visão geral para ver se cabe.',
      build,
    }
  }
  const tone: Tone = account.after < 0 ? 'warn' : 'ok'
  return {
    id: `pix:${person.id}`,
    name: `Pix · conta de ${person.name}`,
    sub: `Na conta ${money(account.now)} · contas a pagar ${money(account.unpaid)}`,
    chip: account.now < price ? 'Não cabe' : CHIP[tone],
    tone,
    detail:
      account.now < price
        ? `Faltam ${money(price - account.now)} na conta`
        : tone === 'warn'
          ? `Cabe no saldo, mas depois das contas do mês fica ${money(account.after)}`
          : `Depois das contas do mês sobra ${money(account.after)}`,
    build,
  }
}

/** Dividir: cada um paga a sua parte no Pix, ou um paga no cartão e o outro devolve a parte dele por Pix. */
function splitOptions(
  data: Data,
  people: Person[],
  price: number,
  parts: number,
  description: string,
  shares: [number, number],
): PayOption[] {
  const [a, b] = people
  const shareOf = (person: Person) => (person.id === a.id ? shares[0] : shares[1])
  const accounts = people.map((p) => ({ person: p, account: accountAfter(data, p.id, shareOf(p)) }))
  const tight = accounts.find((x) => x.account && x.account.after < 0)
  const pixTone: Tone = tight ? 'warn' : accounts.some((x) => !x.account) ? 'none' : 'ok'
  const pix: PayOption = {
    id: 'split:pix',
    name:
      shares[0] === shares[1]
        ? `Cada um no Pix · ${money(shares[0])}`
        : `Cada um no Pix · ${a.name} ${money(shares[0])}, ${b.name} ${money(shares[1])}`,
    sub: accounts.map((x) => `${x.person.name}: ${x.account ? `sobra ${money(x.account.after)}` : 'saldo não informado'}`).join(' · '),
    chip: CHIP[pixTone],
    tone: pixTone,
    detail: tight ? `Na conta de ${tight.person.name}, essa parte passa do que sobra no mês` : 'Cada um lança a sua parte.',
    build: () =>
      people
        .filter((p) => shareOf(p) > 0)
        .map((p) => movement({ person: p.id, description, amount: shareOf(p), direction: 'out', method: 'pix' })),
  }
  const cards = people.flatMap((owner) => {
    const other = people.find((p) => p.id !== owner.id)!
    return data.cards
      .filter((c) => c.person === owner.id)
      .map((card) => {
        const back = shareOf(other)
        const option = cardOption(
          data,
          card,
          price,
          parts,
          `${owner.name} paga no ${card.name}, ${other.name} devolve ${money(back)}`,
          (value, n) => [
            ...onCard(card, owner.id, description, value, n),
            ...(back > 0
              ? [
                  movement({ person: other.id, description: `Devolução: ${description}`, amount: back, direction: 'out', method: 'pix' }),
                  movement({
                    person: owner.id,
                    description: `Devolução de ${other.name}: ${description}`,
                    amount: back,
                    direction: 'in',
                    method: 'pix',
                  }),
                ]
              : []),
          ],
        )
        return option.tone === 'bad' ? option : { ...option, detail: `${option.detail}. ${other.name} devolve ${money(back)} por Pix` }
      })
  })
  return [pix, ...cards]
}

/** Modal Comprar: escolhe quem paga e como, mostrando se cabe no limite ou no saldo antes de lançar. */
export default function BuyModal({
  item,
  data,
  people,
  me,
  onConfirm,
  onClose,
}: {
  item: WishItem
  /** dados com as compras do crédito já somadas às faturas */
  data: Data
  people: Person[]
  me: string
  onConfirm: (list: Transaction[]) => void
  onClose: () => void
}) {
  const [payer, setPayer] = useState<string>(me)
  const [pickedId, setPickedId] = useState<string | null>(null)
  const [priceText, setPriceText] = useState(item.price == null ? '' : fmt(item.price))
  const [installments, setInstallments] = useState(1)
  // parte de cada um no Dividir; null = metade para cada
  const [firstShareText, setFirstShareText] = useState<string | null>(null)
  const price = parseMoney(priceText)
  const value = price != null && price > 0 ? price : 0
  const typedShare = firstShareText == null ? null : parseMoney(firstShareText)
  const firstShare = typedShare == null ? half(value) : Math.min(value, Math.max(0, typedShare))
  const shares: [number, number] = [firstShare, Math.round((value - firstShare) * 100) / 100]
  const isShareInvalid =
    firstShareText != null && firstShareText.trim() !== '' && (typedShare == null || typedShare < 0 || typedShare > value)
  const isSplit = payer === 'split'
  const person = people.find((p) => p.id === payer)

  const options: PayOption[] = isSplit
    ? splitOptions(data, people, value, installments, item.name, shares)
    : person
      ? [
          ...data.cards
            .filter((c) => c.person === person.id)
            .map((card) =>
              cardOption(data, card, value, installments, `${card.name} · crédito`, (v, n) => onCard(card, person.id, item.name, v, n)),
            ),
          pixOption(data, person, value, item.name),
        ]
      : []
  const usable = options.filter((o) => o.tone !== 'bad')
  const current = usable.find((o) => o.id === pickedId) ?? usable[0]
  const canConfirm = Boolean(current) && value > 0 && !(isSplit && isShareInvalid)
  const note = isSplit ? null : `Mostrando os cartões e a conta de ${person?.name}.`

  /** Digitar a parte de um preenche a do outro com o que falta. */
  function setShare(index: 0 | 1, text: string) {
    if (index === 0) return setFirstShareText(text)
    const typed = parseMoney(text)
    setFirstShareText(typed == null ? '' : fmt(Math.max(0, Math.round((value - typed) * 100) / 100)))
  }

  function pickPayer(id: string) {
    setPayer(id)
    setPickedId(null)
    setFirstShareText(null)
  }

  function submit(e: FormEvent) {
    e.preventDefault()
    if (!current || value <= 0) return
    onConfirm(current.build(value, current.card ? installments : 1))
  }

  return (
    <div className="overlay" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <form className="card modal buy-modal" role="dialog" aria-modal="true" aria-labelledby="buy-title" onSubmit={submit}>
        <div className="buy-head">
          <div>
            <p className="ov-label">Comprar</p>
            <h2 id="buy-title">{item.name}</h2>
            <label className="buy-price">
              <span className="sr-only">Valor da compra (R$)</span>
              <span className="cur" aria-hidden="true">
                R$
              </span>
              <input
                inputMode="decimal"
                aria-label="Valor da compra (R$)"
                aria-invalid={priceText.trim() !== '' && price == null}
                placeholder="0,00"
                value={priceText}
                onChange={(e) => {
                  setPriceText(e.target.value)
                  setFirstShareText(null)
                }}
              />
            </label>
          </div>
          <button type="button" className="buy-close" aria-label="Fechar" onClick={onClose}>
            <Icon name="x" size={18} />
          </button>
        </div>

        <div className="buy-section">
          <span className="buy-label">Quem paga</span>
          <div className="profile-switch buy-payer" role="group" aria-label="Quem paga">
            <SlidingPill activeKey={payer} />
            {people.map((p) => (
              <button
                key={p.id}
                type="button"
                className={payer === p.id ? 'active' : ''}
                aria-pressed={payer === p.id}
                onClick={() => pickPayer(p.id)}
              >
                {p.name}
              </button>
            ))}
            {people.length > 1 && (
              <button type="button" className={isSplit ? 'active' : ''} aria-pressed={isSplit} onClick={() => pickPayer('split')}>
                Dividir
              </button>
            )}
          </div>
          {note && <p className="buy-note">{note}</p>}
          {isSplit && people.length > 1 && (
            <div className="buy-shares">
              {people.slice(0, 2).map((p, i) => (
                <label key={p.id}>
                  {p.name} dá
                  <span className="buy-share-input">
                    <span aria-hidden="true">R$</span>
                    <input
                      inputMode="decimal"
                      aria-invalid={isShareInvalid}
                      value={i === 0 ? (firstShareText ?? fmt(shares[0])) : fmt(shares[1])}
                      onChange={(e) => setShare(i as 0 | 1, e.target.value)}
                    />
                  </span>
                </label>
              ))}
              {isShareInvalid && (
                <p className="neg small buy-shares-error">A parte de cada um precisa ficar entre R$ 0,00 e {money(value)}.</p>
              )}
            </div>
          )}
        </div>

        <div className="buy-section">
          <span className="buy-label" id="buy-method">
            Como paga
          </span>
          <div className="buy-options" role="radiogroup" aria-labelledby="buy-method">
            {options.map((o) => (
              <button
                key={o.id}
                type="button"
                role="radio"
                aria-checked={o.id === current?.id}
                disabled={o.tone === 'bad'}
                className={`buy-option ${o.tone}`}
                onClick={() => setPickedId(o.id)}
              >
                <span className="buy-radio" aria-hidden="true" />
                <span className="buy-option-text">
                  <span className="buy-option-top">
                    <strong>{o.name}</strong>
                    {o.chip && <span className={`pill ${o.tone}`}>{o.chip}</span>}
                  </span>
                  <span className="buy-option-sub">{o.sub}</span>
                  <span className="buy-option-detail">{o.detail}</span>
                </span>
              </button>
            ))}
            {options.length === 0 && <p className="muted small">Nenhuma forma de pagamento para esta pessoa.</p>}
          </div>
          {current?.card && (
            <label className="buy-installments">
              Parcelas
              <select value={installments} onChange={(e) => setInstallments(Number(e.target.value))}>
                <option value={1}>À vista</option>
                {Array.from({ length: 23 }, (_, i) => i + 2).map((n) => (
                  <option key={n} value={n}>
                    {n}x
                  </option>
                ))}
              </select>
            </label>
          )}
          <p className="buy-hint">No cartão, parcelar não libera limite: o valor total sai do limite na hora.</p>
        </div>

        <div className="modal-foot buy-foot">
          <button type="button" className="btn" onClick={onClose}>
            Cancelar
          </button>
          <button className="btn primary" disabled={!canConfirm}>
            {current?.tone === 'warn' ? 'Lançar mesmo assim' : `Lançar compra · ${money(value)}`}
          </button>
        </div>
      </form>
    </div>
  )
}
