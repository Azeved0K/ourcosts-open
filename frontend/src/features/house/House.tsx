import { useState, type FormEvent } from 'react'
import BigMoney from '../../shared/BigMoney'
import { Cell } from '../movements/Entries'
import Icon from '../../shared/icons'
import { fmt, houseAmountOf, housePurchases, houseShare, money, monthName, monthShort, parseMoney, summarize } from '../../domain/lib'
import type { Data, HouseBill, Transaction } from '../../domain/types'

export interface HouseActions {
  setAmount: (billId: string, month: string, amount: number | null) => void
  togglePaid: (billId: string, month: string) => void
  edit: (bill: HouseBill | null) => void
  editPurchase: (purchase: Transaction) => void
}

const pctLabel = (n: number) => `${Math.round(n * 100)}%`

/** Aba Casa: contas da casa com o valor total e as compras da categoria Casa; a parte de cada um vai para o saldo dele. */
export function HousePage({ data, month, actions }: { data: Data; month: string; actions: HouseActions }) {
  const months = [month]
  const byKey = new Map(data.houseAmounts.map((h) => [`${h.bill_id}|${h.month}`, h]))
  const total = (m: string) => data.houseAmounts.filter((h) => h.month === m).reduce((t, h) => t + h.amount, 0)
  const shareOf = (person: string, m: string) =>
    data.houseAmounts
      .filter((h) => h.month === m)
      .reduce((t, h) => {
        const bill = data.houseBills.find((b) => b.id === h.bill_id)
        return t + (bill ? houseAmountOf(bill, h.amount, person) : 0)
      }, 0)
  const purchases = housePurchases(data, month)
  const purchasesTotal = purchases.reduce((t, p) => t + p.amount, 0)
  const purchasesOf = (person: string) => purchases.filter((p) => p.person === person).reduce((t, p) => t + p.amount, 0)
  const billsTotal = total(month)
  const monthTotal = billsTotal + purchasesTotal
  const coupleIncome = summarize(data, month, 'all').income
  const paidCount = data.houseAmounts.filter((h) => h.month === month && h.paid).length
  const billsThisMonth = data.houseAmounts.filter((h) => h.month === month).length
  const withoutAmount = data.houseBills.filter((bill) => !byKey.has(`${bill.id}|${month}`)).length
  const isSolo = data.people.length === 1

  return (
    <div className="house-page">
      <section className="card">
        <h2>Casa</h2>
        <p className="muted small">
          Quanto {isSolo ? 'você gasta' : 'vocês gastam'} para morar em {monthName(month).toLowerCase()}
        </p>
        <BigMoney value={monthTotal} />
        <p className="muted small">
          {coupleIncome > 0 && `${Math.round((monthTotal / coupleIncome) * 100)}% da renda${isSolo ? '' : ' do casal'} · `}
          {paidCount} de {billsThisMonth} pagas
          {withoutAmount > 0 && ` · ${withoutAmount} sem valor`}
        </p>
        {purchases.length > 0 && (
          <p className="muted small">
            Contas {money(billsTotal)} · Compras {money(purchasesTotal)}
          </p>
        )}
        {!isSolo && (
          <div className="house-split">
            {data.people.map((p) => (
              <div key={p.id}>
                <small>
                  <span className={`dot ${p.id}`} /> {p.name} paga
                </small>
                <strong>{money(shareOf(p.id, month) + purchasesOf(p.id))}</strong>
              </div>
            ))}
          </div>
        )}
        <div className="cards-actions">
          <button className="btn primary" onClick={() => actions.edit(null)}>
            <Icon name="plus" /> Nova conta da casa
          </button>
        </div>
      </section>

      <div className="house-columns">
        <section className="card tablecard">
          <div className="tablewrap">
            <table className="single">
              <thead>
                <tr>
                  <th scope="col">Conta da casa</th>
                  {months.map((m) => (
                    <th key={m} scope="col">
                      <span className="th-paid">
                        <span className="sr-only">Valor e </span>Pago
                      </span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.houseBills.map((bill) => (
                  <tr key={bill.id}>
                    <th scope="row">
                      <button className="rowname" onClick={() => actions.edit(bill)} title="Editar conta da casa">
                        {bill.name}
                        {bill.due_day && <small>Dia {String(bill.due_day).padStart(2, '0')}</small>}
                        {!isSolo && (
                          <small className="split-tag">
                            {data.people.map((p) => `${p.name} ${pctLabel(houseShare(bill.share, p.id))}`).join(' · ')}
                          </small>
                        )}
                      </button>
                    </th>
                    {months.map((m) => {
                      const h = byKey.get(`${bill.id}|${m}`)
                      return (
                        <td key={m} className={h && !h.paid ? 'due' : ''}>
                          <div className="cellwrap">
                            <Cell value={h?.amount} onCommit={(v) => actions.setAmount(bill.id, m, v)} />
                            <input
                              type="checkbox"
                              title="Pago"
                              aria-label={`${bill.name} pago em ${monthShort(m)}`}
                              checked={h?.paid ?? false}
                              disabled={!h}
                              onChange={() => actions.togglePaid(bill.id, m)}
                            />
                          </div>
                        </td>
                      )
                    })}
                  </tr>
                ))}
                {data.houseBills.length === 0 && (
                  <tr className="empty-row">
                    <td colSpan={7}>Nenhuma conta da casa ainda.</td>
                  </tr>
                )}
                <tr className="total strong">
                  <th scope="row">Total da casa</th>
                  {months.map((m) => (
                    <td key={m}>{fmt(total(m))}</td>
                  ))}
                </tr>
                {!isSolo &&
                  data.people.map((p) => (
                    <tr key={p.id} className="total">
                      <th scope="row">
                        <span className={`dot ${p.id}`} /> Parte de {p.name}
                      </th>
                      {months.map((m) => (
                        <td key={m}>{fmt(shareOf(p.id, m))}</td>
                      ))}
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="card">
          <div className="card-title">
            <h2>Compras para a casa</h2>
            <small className="muted">Movimentações da categoria Casa · {money(purchasesTotal)}</small>
          </div>
          {purchases.length === 0 ? (
            <p className="muted small">Nenhuma compra da categoria Casa em {monthName(month).toLowerCase()}.</p>
          ) : (
            <ul className="list">
              {purchases.map((purchase) => (
                <li key={purchase.id}>
                  <button className="movement-row" onClick={() => actions.editPurchase(purchase)} title="Editar movimentação">
                    <span className="name">
                      <span className={`dot ${purchase.person}`} />
                      <span>
                        <span className="movement-title">{purchase.description}</span>
                        <small>
                          {purchase.date.slice(8, 10)}/{purchase.date.slice(5, 7)} ·{' '}
                          {data.people.find((p) => p.id === purchase.person)?.name}
                        </small>
                      </span>
                    </span>
                    <strong>− {money(purchase.amount)}</strong>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  )
}

export interface BillDraft {
  bill: HouseBill
  // só na criação:
  amount: number | null
  start: string
  repeat: number
}

export function HouseBillModal({
  bill,
  data,
  defaultMonth,
  onSave,
  onDelete,
  onClose,
}: {
  bill: HouseBill | null
  data: Data
  defaultMonth: string
  onSave: (draft: BillDraft) => void
  onDelete: (id: string) => void
  onClose: () => void
}) {
  const [p1, p2] = data.people
  // uma pessoa só paga a conta inteira
  const isSolo = !p2
  const [name, setName] = useState(bill?.name ?? '')
  const [due, setDue] = useState(bill?.due_day?.toString() ?? '')
  const [share, setShare] = useState(isSolo ? 100 : Math.round((bill?.share ?? 0.5) * 100)) // % de p1
  const [amount, setAmount] = useState('')
  const [start, setStart] = useState(defaultMonth)
  const [repeat, setRepeat] = useState('12')
  const [error, setError] = useState<string | null>(null)

  function submit(e: FormEvent) {
    e.preventDefault()
    const d = due.trim() ? Number(due) : null
    const a = amount.trim() ? parseMoney(amount) : null
    const r = Number(repeat)
    if (!name.trim()) return setError('Dê um nome à conta. Ex.: Aluguel')
    if (d != null && !(Number.isInteger(d) && d >= 1 && d <= 31)) return setError('Dia de vencimento entre 1 e 31.')
    if (amount.trim() && a == null) return setError('Valor inválido. Exemplo: 750,00')
    if (!bill && !(Number.isInteger(r) && r >= 1 && r <= 60)) return setError('Meses entre 1 e 60.')
    onSave({
      bill: {
        id: bill?.id ?? crypto.randomUUID(),
        sort: bill?.sort ?? data.houseBills.length,
        name: name.trim(),
        due_day: d,
        share: share / 100,
      },
      amount: a,
      start,
      repeat: r,
    })
  }

  const presets: [string, number][] = [
    ['50/50', 50],
    [`Só ${p1?.name ?? 'p1'}`, 100],
    [`Só ${p2?.name ?? 'p2'}`, 0],
  ]

  return (
    <div className="overlay" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <form
        className="card modal"
        onSubmit={submit}
        role="dialog"
        aria-modal="true"
        aria-label={bill ? 'Editar conta da casa' : 'Nova conta da casa'}
      >
        <h2>{bill ? 'Editar conta da casa' : 'Nova conta da casa'}</h2>
        <div className="row">
          <label>
            Conta
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Aluguel" autoFocus />
          </label>
          <label>
            Dia do vencimento
            <input inputMode="numeric" value={due} onChange={(e) => setDue(e.target.value)} placeholder="opcional" />
          </label>
        </div>

        {!isSolo && (
          <fieldset className="share">
            <legend>Divisão</legend>
            <div className="share-presets">
              {presets.map(([label, v]) => (
                <button
                  type="button"
                  key={label}
                  className={`btn ${share === v ? 'on' : ''}`}
                  aria-pressed={share === v}
                  onClick={() => setShare(v)}
                >
                  {label}
                </button>
              ))}
            </div>
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              value={share}
              onChange={(e) => setShare(Number(e.target.value))}
              aria-label={`Percentual de ${p1?.name}`}
            />
            <div className="share-values">
              <span>
                <span className="dot p1" /> {p1?.name} {share}%
              </span>
              <span>
                {p2?.name} {100 - share}% <span className="dot p2" />
              </span>
            </div>
          </fieldset>
        )}

        {!bill && (
          <div className="row row-amount">
            <label>
              Valor total (R$)
              <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0,00" />
            </label>
            <label>
              A partir de
              <input type="month" required value={start} onChange={(e) => setStart(e.target.value)} />
            </label>
            <label>
              Meses
              <input inputMode="numeric" value={repeat} onChange={(e) => setRepeat(e.target.value)} />
            </label>
          </div>
        )}
        {error && (
          <p className="neg" role="alert">
            {error}
          </p>
        )}
        <div className="modal-foot">
          {bill && (
            <button
              type="button"
              className="btn danger"
              onClick={() => confirm(`Excluir "${bill.name}" e todos os valores lançados nela?`) && onDelete(bill.id)}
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
