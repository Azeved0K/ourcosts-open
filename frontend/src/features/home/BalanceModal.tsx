import { useEffect, useRef, useState, type FormEvent } from 'react'
import type { Actions } from '../../app/App'
import { parseMoney, type Filter } from '../../domain/lib'
import type { Data } from '../../domain/types'

interface BalanceModalProps {
  data: Data
  filter: Filter
  actions: Actions
  onClose: () => void
}

const FIELDS = [
  { key: 'account', label: 'Saldo da conta' },
  { key: 'voucher', label: 'Saldo do VR' },
  { key: 'flex', label: 'Saldo Flexível' },
] as const

type FieldKey = (typeof FIELDS)[number]['key']

/** Atualiza o saldo da conta, do VR ou do Flexível de uma pessoa; basta preencher um dos campos. */
export default function BalanceModal({ data, filter, actions, onClose }: BalanceModalProps) {
  const [person, setPerson] = useState(filter === 'all' ? (data.people[0]?.id ?? '') : filter)
  const [values, setValues] = useState<Record<FieldKey, string>>({ account: '', voucher: '', flex: '' })
  const [error, setError] = useState<string | null>(null)
  const dialog = useRef<HTMLFormElement>(null)
  // o efeito abaixo roda só ao abrir; a ref evita refazer o foco quando o pai muda onClose
  const close = useRef(onClose)
  close.current = onClose

  // foco no primeiro campo, Tab preso dentro do modal, Esc fecha e o foco volta para quem abriu
  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const focusable = () => Array.from(dialog.current?.querySelectorAll<HTMLElement>('input, select, button') ?? [])
    focusable()[0]?.focus()

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') return close.current()
      if (e.key !== 'Tab') return
      const items = focusable()
      const first = items[0]
      const last = items[items.length - 1]
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault()
        last?.focus()
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault()
        first?.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      opener?.focus()
    }
  }, [])

  function submit(e: FormEvent) {
    e.preventDefault()
    const filled = FIELDS.filter((f) => values[f.key].trim() !== '')
    if (filled.length === 0) return setError('Preencha pelo menos um saldo.')
    const parsed = filled.map((f) => ({ ...f, amount: parseMoney(values[f.key]) }))
    const invalid = parsed.find((f) => f.amount == null)
    if (invalid) return setError(`Valor inválido em ${invalid.label}.`)

    actions.updateBalances(person, Object.fromEntries(parsed.map((f) => [f.key, f.amount!])))
    onClose()
  }

  return (
    <div className="overlay" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <form ref={dialog} className="card modal" role="dialog" aria-modal="true" aria-labelledby="balance-title" onSubmit={submit}>
        <h2 id="balance-title">Atualizar saldos</h2>
        {filter === 'all' && (
          <label>
            De quem
            <select value={person} onChange={(e) => setPerson(e.target.value)}>
              {data.people.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {FIELDS.map((f) => (
          <label key={f.key}>
            {f.label}
            <input
              inputMode="decimal"
              placeholder="R$ 0,00"
              value={values[f.key]}
              onChange={(e) => {
                setValues({ ...values, [f.key]: e.target.value })
                setError(null)
              }}
            />
          </label>
        ))}
        {error && (
          <p className="neg" role="alert">
            {error}
          </p>
        )}
        <div className="modal-foot">
          <span className="grow" />
          <button type="button" className="btn ghost" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" className="btn primary">
            Atualizar
          </button>
        </div>
      </form>
    </div>
  )
}
