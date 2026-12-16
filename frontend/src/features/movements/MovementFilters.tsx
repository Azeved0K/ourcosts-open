import { useEffect, useState } from 'react'
import Icon from '../../shared/icons'
import { METHODS } from '../../domain/lib'
import type { Method, Transaction } from '../../domain/types'

export interface MovementFilterValues {
  category: string
  method: Method | ''
  direction: Transaction['direction'] | ''
}

export const NO_FILTERS: MovementFilterValues = { category: '', method: '', direction: '' }

/** Painel lateral com a categoria, a forma de pagamento e o tipo; só vale depois de Aplicar filtros. */
export default function MovementFilters({
  categories,
  values,
  onApply,
  onClose,
}: {
  categories: string[]
  values: MovementFilterValues
  onApply: (values: MovementFilterValues) => void
  onClose: () => void
}) {
  const [draft, setDraft] = useState(values)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className="overlay drawer-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <aside className="drawer" role="dialog" aria-modal="true" aria-label="Filtros">
        <header className="drawer-head">
          <h2>Filtros</h2>
          <button type="button" className="icon-btn" aria-label="Fechar filtros" onClick={onClose}>
            <Icon name="x" />
          </button>
        </header>
        <div className="drawer-body">
          <label>
            Categoria
            <select value={draft.category} onChange={(e) => setDraft({ ...draft, category: e.target.value })}>
              <option value="">Todas</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>
          <label>
            Forma de pagamento
            <select value={draft.method} onChange={(e) => setDraft({ ...draft, method: e.target.value as Method | '' })}>
              <option value="">Todas</option>
              {METHODS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Tipo
            <select
              value={draft.direction}
              onChange={(e) => setDraft({ ...draft, direction: e.target.value as Transaction['direction'] | '' })}
            >
              <option value="">Entradas e saídas</option>
              <option value="out">Só saídas</option>
              <option value="in">Só entradas</option>
            </select>
          </label>
        </div>
        <footer className="drawer-foot">
          <button type="button" className="btn primary" onClick={() => onApply(draft)}>
            Aplicar filtros
          </button>
          <button type="button" className="btn" onClick={() => onApply(NO_FILTERS)}>
            Resetar filtros
          </button>
        </footer>
      </aside>
    </div>
  )
}
