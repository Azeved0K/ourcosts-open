import { useEffect, useRef, useState } from 'react'
import type { Filter } from '../domain/lib'
import type { Person } from '../domain/types'
import Icon from './icons'

/** Círculo com a inicial da pessoa, ou os dois círculos juntos quando é o casal. */
function PersonBadge({ people, filter }: { people: Person[]; filter: Filter }) {
  const person = people.find((p) => p.id === filter)
  if (person) return <span className={`avatar ${person.id}`}>{person.name[0]}</span>
  return (
    <span className="avatars">
      {people.map((p) => (
        <span key={p.id} className={`avatar ${p.id}`} />
      ))}
    </span>
  )
}

/** De quem são os números, na barra do mês do celular: mostra quem está escolhido e abre a troca. */
export default function PersonMenu({ people, filter, onChange }: { people: Person[]; filter: Filter; onChange: (filter: Filter) => void }) {
  const [isOpen, setIsOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const options = [...people.map((p) => ({ id: p.id, label: p.name })), { id: 'all', label: 'Casal' }]
  const current = options.find((o) => o.id === filter)?.label

  useEffect(() => {
    if (!isOpen) return
    const onDown = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setIsOpen(false)
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      setIsOpen(false)
      trigger.current?.focus()
    }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [isOpen])

  function pick(id: Filter) {
    onChange(id)
    setIsOpen(false)
    trigger.current?.focus()
  }

  return (
    <div className="person-menu" ref={box}>
      <button
        ref={trigger}
        className="person-menu-button"
        aria-label={`De quem: ${current}`}
        aria-expanded={isOpen}
        onClick={() => setIsOpen(!isOpen)}
      >
        <PersonBadge people={people} filter={filter} />
        <Icon name="chevronDown" size={14} />
      </button>
      {isOpen && (
        <div className="person-menu-list" role="group" aria-label="Escolher de quem">
          {options.map((option) => (
            <button key={option.id} aria-label={option.label} aria-pressed={option.id === filter} onClick={() => pick(option.id)}>
              <span className="person-menu-badge">
                <PersonBadge people={people} filter={option.id} />
              </span>
              <span className="grow">{option.label}</span>
              {option.id === filter && <Icon name="check" size={16} />}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
