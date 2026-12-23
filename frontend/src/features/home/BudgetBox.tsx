import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import type { Actions } from '../../app/App'
import { budgetStatus, type BudgetState, type BudgetStatus } from '../../domain/budgets'
import { allCategories, money, parseMoney } from '../../domain/lib'
import type { Data } from '../../domain/types'

interface Props {
  data: Data
  month: string
  actions: Pick<Actions, 'setBudget' | 'deleteBudget'>
}

const STATE_LABEL: Record<BudgetState, string> = {
  ok: 'Dentro do teto',
  alert: 'Perto do teto',
  over: 'Estourado',
}

/** Renda só tem entrada: um teto nela nunca seria usado. */
const INCOME_CATEGORY = 'Renda'

/** Teto do casal por categoria no mês: barra com o gasto, alerta a partir de 80% e edição no próprio card. */
export default function BudgetBox({ data, month, actions }: Props) {
  const [isAdding, setIsAdding] = useState(false)
  const [editing, setEditing] = useState<string | null>(null)
  // ao fechar o formulário o foco volta ao botão que abriu (o primeiro que existir na lista)
  const [focusAfterClose, setFocusAfterClose] = useState<string[]>([])
  const box = useRef<HTMLElement>(null)
  const rows = budgetStatus(data, month)
  const free = allCategories(data).filter((c) => c !== INCOME_CATEGORY && !data.budgets.some((b) => b.category === c))

  useEffect(() => {
    if (focusAfterClose.length === 0) return
    const target = focusAfterClose
      .map((key) => box.current?.querySelector<HTMLElement>(`[data-focus-key="${CSS.escape(key)}"]`))
      .find((element) => element != null)
    target?.focus()
    setFocusAfterClose([])
  }, [focusAfterClose])

  function closeAdd(saved?: string) {
    setIsAdding(false)
    setFocusAfterClose(saved ? ['add', `edit-${saved}`] : ['add'])
  }

  function closeEdit(category: string) {
    setEditing(null)
    setFocusAfterClose([`edit-${category}`])
  }

  return (
    <section className="card budget-box" ref={box}>
      <div className="ov-head">
        <h2 className="title-tag">
          Tetos do mês
          {data.people.length > 1 && <em className="tag">Do casal</em>}
        </h2>
        {rows.length > 0 && !isAdding && free.length > 0 && (
          <button className="linkish" data-focus-key="add" onClick={() => setIsAdding(true)}>
            Adicionar teto
          </button>
        )}
      </div>

      {rows.length === 0 && !isAdding && (
        <div className="budget-empty">
          <p className="muted small">
            Defina quanto {data.people.length > 1 ? 'o casal quer' : 'você quer'} gastar por categoria no mês. O card avisa quando o gasto
            passar de 80%.
          </p>
          <button className="btn primary" data-focus-key="add" onClick={() => setIsAdding(true)}>
            Criar primeiro teto
          </button>
        </div>
      )}

      {rows.length > 0 && (
        <ul className="budget-list">
          {rows.map((row) =>
            editing === row.category ? (
              <li key={row.category}>
                <BudgetForm
                  category={row.category}
                  initialAmount={row.amount}
                  onSubmit={(_, amount) => {
                    actions.setBudget(row.category, amount)
                    closeEdit(row.category)
                  }}
                  onCancel={() => closeEdit(row.category)}
                />
              </li>
            ) : (
              <BudgetRow
                key={row.category}
                row={row}
                onEdit={() => setEditing(row.category)}
                onDelete={() => confirm(`Remover o teto de ${row.category}?`) && actions.deleteBudget(row.category)}
              />
            ),
          )}
        </ul>
      )}

      {isAdding && (
        <BudgetForm
          categories={free}
          onSubmit={(category, amount) => {
            actions.setBudget(category, amount)
            closeAdd(category)
          }}
          onCancel={() => closeAdd()}
        />
      )}
    </section>
  )
}

function BudgetRow({ row, onEdit, onDelete }: { row: BudgetStatus; onEdit: () => void; onDelete: () => void }) {
  const percent = Math.round(row.ratio * 100)

  return (
    <li className={`budget-row ${row.state}`} data-state={row.state}>
      <div className="budget-top">
        <span className="budget-name">
          {row.category}
          {row.state !== 'ok' && <em className={`tag budget-tag ${row.state}`}>{STATE_LABEL[row.state]}</em>}
        </span>
        <span className="budget-values">
          <strong>{money(row.spent)}</strong> de {money(row.amount)}
        </span>
      </div>
      <div
        className="budget-track"
        role="progressbar"
        aria-label={`${row.category}: ${STATE_LABEL[row.state].toLowerCase()}, ${percent}% do teto`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.min(percent, 100)}
      >
        <i style={{ width: `${Math.min(percent, 100)}%` }} />
      </div>
      <div className="budget-foot">
        <small className="muted">
          {row.state === 'over' ? `Passou ${money(row.spent - row.amount)}` : `Restam ${money(row.amount - row.spent)}`} · {percent}%
        </small>
        <span className="budget-actions">
          <button
            className="linkish"
            data-focus-key={`edit-${row.category}`}
            aria-label={`Editar teto de ${row.category}`}
            onClick={onEdit}
          >
            Editar
          </button>
          <button className="linkish" aria-label={`Remover teto de ${row.category}`} onClick={onDelete}>
            Remover
          </button>
        </span>
      </div>
    </li>
  )
}

/** Sem `categories`, edita o valor de uma categoria fixa; com elas, escolhe a categoria do novo teto. */
function BudgetForm({
  category,
  categories,
  initialAmount,
  onSubmit,
  onCancel,
}: {
  category?: string
  categories?: string[]
  initialAmount?: number
  onSubmit: (category: string, amount: number) => void
  onCancel: () => void
}) {
  const [picked, setPicked] = useState(category ?? categories?.[0] ?? '')
  const [text, setText] = useState(initialAmount != null ? String(initialAmount).replace('.', ',') : '')
  const [error, setError] = useState('')
  const idPrefix = `teto-${(category ?? 'novo').replace(/\s+/g, '-').toLowerCase()}`

  function closeOnEscape(e: KeyboardEvent<HTMLFormElement>) {
    if (e.key !== 'Escape') return
    e.preventDefault()
    onCancel()
  }

  function submit(e: FormEvent) {
    e.preventDefault()
    const amount = parseMoney(text)
    if (!picked) return setError('Escolha a categoria.')
    if (amount == null || amount <= 0) return setError('Informe um valor maior que zero.')
    onSubmit(picked, amount)
  }

  return (
    <form className="budget-form" onSubmit={submit} onKeyDown={closeOnEscape}>
      {categories ? (
        <label className="budget-field" htmlFor={`${idPrefix}-categoria`}>
          <span className="ov-label">Categoria</span>
          <select id={`${idPrefix}-categoria`} value={picked} onChange={(e) => setPicked(e.target.value)}>
            {categories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <p className="budget-name">{category}</p>
      )}
      <label className="budget-field" htmlFor={`${idPrefix}-valor`}>
        <span className="ov-label">Teto no mês</span>
        <input
          id={`${idPrefix}-valor`}
          inputMode="decimal"
          placeholder="R$ 0,00"
          aria-invalid={error !== ''}
          aria-describedby={error ? `${idPrefix}-erro` : undefined}
          value={text}
          onChange={(e) => {
            setText(e.target.value)
            setError('')
          }}
          autoFocus
        />
      </label>
      {error && (
        <p id={`${idPrefix}-erro`} className="budget-error" role="alert">
          {error}
        </p>
      )}
      <div className="budget-form-actions">
        <button type="button" className="btn ghost" onClick={onCancel}>
          Cancelar
        </button>
        <button className="btn primary">Salvar</button>
      </div>
    </form>
  )
}
