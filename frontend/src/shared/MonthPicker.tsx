import { useEffect, useRef, useState, type CSSProperties } from 'react'
import Icon from './icons'
import { currentMonth, monthName } from '../domain/lib'

const SHORT = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez']

/** Título do mês que abre um seletor de mês e ano. */
export default function MonthPicker({ month, onChange }: { month: string; onChange: (m: string) => void }) {
  const [open, setOpen] = useState(false)
  const [year, setYear] = useState(Number(month.slice(0, 4)))
  // no celular o painel é fixo na tela; abre logo abaixo do título
  const [top, setTop] = useState<number | undefined>(undefined)
  const box = useRef<HTMLDivElement>(null)
  const today = currentMonth()

  // abre sempre no ano do mês exibido
  useEffect(() => {
    if (open) setYear(Number(month.slice(0, 4)))
  }, [open, month])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    const onDown = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false)
    document.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onDown)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', onDown)
    }
  }, [open])

  function pick(i: number) {
    onChange(`${year}-${String(i + 1).padStart(2, '0')}`)
    setOpen(false)
  }

  return (
    <div className="month-picker" ref={box}>
      <button
        className="month-title"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`Escolher mês: ${monthName(month)} de ${month.slice(0, 4)}`}
        onClick={(e) => {
          setTop(e.currentTarget.getBoundingClientRect().bottom + 10)
          setOpen(!open)
        }}
      >
        <h1>
          {monthName(month)} <span>{month.slice(0, 4)}</span>
        </h1>
        <Icon name="chevronDown" size={16} />
      </button>

      {open && (
        <div
          className="month-pop card"
          role="dialog"
          aria-label="Escolher mês e ano"
          style={{ '--pop-top': `${top ?? 72}px` } as CSSProperties}
        >
          <div className="month-pop-head">
            <button className="icon-btn ghost" aria-label="Ano anterior" onClick={() => setYear(year - 1)}>
              <Icon name="left" />
            </button>
            <strong>{year}</strong>
            <button className="icon-btn ghost" aria-label="Próximo ano" onClick={() => setYear(year + 1)}>
              <Icon name="right" />
            </button>
          </div>
          <div className="month-grid">
            {SHORT.map((label, i) => {
              const key = `${year}-${String(i + 1).padStart(2, '0')}`
              return (
                <button
                  key={key}
                  className={`${key === month ? 'on' : ''} ${key === today ? 'today' : ''}`}
                  aria-pressed={key === month}
                  aria-label={`${monthName(key)} de ${year}${key === today ? ' (mês atual)' : ''}`}
                  onClick={() => pick(i)}
                >
                  {label}
                </button>
              )
            })}
          </div>
          {month !== today && (
            <button
              className="btn ghost month-today"
              onClick={() => {
                onChange(today)
                setOpen(false)
              }}
            >
              Ir para o mês atual
            </button>
          )}
        </div>
      )}
    </div>
  )
}
