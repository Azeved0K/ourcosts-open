import { useState } from 'react'

interface Props {
  options: string[]
  value: string | null
  onChange: (category: string | null) => void
  /** mostra "Sem categoria" (lançamento solto em Lançamentos) */
  allowNone?: boolean
  /** categorias que viram botões, com a lista completa em "Todas" */
  shortcuts?: string[]
}

const NONE = '__none__'
const OTHER = '__other__'

/** Categoria em lista de escolha; "Outra categoria" abre um campo para digitar uma nova. */
export default function CategoryPicker({ options, value, onChange, allowNone = false, shortcuts }: Props) {
  const [isOther, setIsOther] = useState(false)
  // categoria livre já gravada continua aparecendo como opção
  const shown = value && !options.includes(value) && !isOther ? [value, ...options] : options
  const selected = isOther ? OTHER : (value ?? (allowNone ? NONE : ''))

  function change(next: string) {
    if (next === OTHER) {
      setIsOther(true)
      onChange('')
      return
    }
    setIsOther(false)
    onChange(next === NONE ? null : next)
  }

  const list = (
    <select aria-label="Categoria" value={selected} onChange={(e) => change(e.target.value)}>
      {allowNone && <option value={NONE}>Sem categoria</option>}
      {shown.map((c) => (
        <option key={c} value={c}>
          {c}
        </option>
      ))}
      <option value={OTHER}>Outra categoria...</option>
    </select>
  )

  // a escolhida na lista completa toma o lugar do último atalho, para continuar à vista
  const isOutsideShortcuts = shortcuts && value && !isOther && !shortcuts.includes(value)
  const chips = isOutsideShortcuts ? [value, ...shortcuts.slice(0, -1)] : shortcuts

  return (
    <div className="category-field">
      {chips ? (
        <div className="category-chips" role="group" aria-label="Atalhos de categoria">
          {chips.map((c) => (
            <button key={c} type="button" aria-pressed={!isOther && c === value} onClick={() => change(c)}>
              {c}
            </button>
          ))}
          <span className="category-all">
            <span aria-hidden="true">Todas</span>
            {list}
          </span>
        </div>
      ) : (
        <label>
          Categoria
          {list}
        </label>
      )}
      {isOther && (
        <input
          autoFocus
          aria-label="Outra categoria"
          placeholder="Ex.: Beleza"
          maxLength={40}
          value={value ?? ''}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
    </div>
  )
}
