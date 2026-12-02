import { useLayoutEffect, useRef } from 'react'
import { fmt } from './lib'

type BigMoneyProps = {
  value: number
  size?: 'xl'
  /** pinta de vermelho quando negativo (com "−R$") */
  isSigned?: boolean
  className?: string
}

/** Troca só os dígitos que mudaram, subindo quando o valor cresce e descendo quando cai. */
function useSubtleDigits(text: string, value: number) {
  const ref = useRef<HTMLSpanElement>(null)
  const previous = useRef({ text, value })

  useLayoutEffect(() => {
    const el = ref.current
    const prev = previous.current
    previous.current = { text, value }
    if (!el) return
    // o React não renderiza filhos aqui: o conteúdo é todo escrito por este efeito
    if (prev.text === text) {
      if (!el.textContent) el.textContent = text
      return
    }

    const sameLength = prev.text.length === text.length
    el.style.setProperty('--subtle-dir', value >= prev.value ? '1' : '-1')
    el.classList.remove('is-animating')
    el.replaceChildren(
      ...[...text].map((char, i) => {
        if (sameLength && prev.text[i] === char) return document.createTextNode(char)
        const slot = document.createElement('span')
        slot.className = 't-subtle-slot'
        if (sameLength) {
          const old = document.createElement('span')
          old.className = 't-subtle-old'
          old.setAttribute('aria-hidden', 'true')
          old.textContent = prev.text[i]
          slot.append(old)
        }
        const fresh = document.createElement('span')
        fresh.className = 't-subtle-new'
        fresh.textContent = char
        slot.append(fresh)
        return slot
      }),
    )
    void el.offsetHeight
    el.classList.add('is-animating')
  }, [text, value])

  return ref
}

/** Valor em destaque: "R$ 1.234,56" com centavos menores. */
export default function BigMoney({ value, size, isSigned = false, className = '' }: BigMoneyProps) {
  const [int, cents] = fmt(Math.abs(value)).split(',')
  const isNegative = isSigned && value < 0
  const digits = useSubtleDigits(int, value)

  return (
    <div className={`big ${size ?? ''} ${isNegative ? 'neg' : ''} ${className}`}>
      <span className="cur">{isNegative ? '−R$' : 'R$'}</span>{' '}
      <span className="t-subtle-number" ref={digits} />
      <span className="cents">,{cents}</span>
    </div>
  )
}
