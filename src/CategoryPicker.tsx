import { useState } from 'react'

interface Props {
  options: string[]
  value: string | null
  onChange: (category: string | null) => void
  /** mostra "Sem categoria" (lançamento solto em Lançamentos) */
  allowNone?: boolean
}

const NONE = '__none__'
const OTHER = '__other__'

/** Categoria em lista de escolha; "Outra categoria" abre um campo para digitar uma nova. */
export default function CategoryPicker({ options, value, onChange, allowNone = false }: Props) {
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

  return (
    <div className="category-field">
      <label>
        Categoria
        <select aria-label="Categoria" value={selected} onChange={(e) => change(e.target.value)}>
          {allowNone && <option value={NONE}>Sem categoria</option>}
          {shown.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
          <option value={OTHER}>Outra categoria...</option>
        </select>
      </label>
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
