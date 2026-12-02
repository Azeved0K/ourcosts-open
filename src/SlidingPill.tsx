import { useLayoutEffect, useRef } from 'react'

/** Fundo que desliza até o botão aria-pressed do grupo; vai como primeiro filho. */
export default function SlidingPill({ activeKey }: { activeKey: string }) {
  const ref = useRef<HTMLSpanElement>(null)
  const isPlaced = useRef(false)

  useLayoutEffect(() => {
    const pill = ref.current
    const group = pill?.parentElement
    if (!pill || !group) return

    const place = (animate: boolean) => {
      const active = group.querySelector<HTMLElement>(':scope > [aria-pressed="true"]')
      if (!active || active.offsetWidth === 0) return
      if (!animate) pill.style.transition = 'none'
      pill.style.transform = `translateX(${active.offsetLeft}px)`
      pill.style.width = `${active.offsetWidth}px`
      pill.style.opacity = '1'
      if (!animate) {
        void pill.offsetWidth
        pill.style.transition = ''
      }
      isPlaced.current = true
    }

    place(isPlaced.current)
    // grupo escondido (celular) ou fonte carregando: reposiciona sem animar
    const observer = new ResizeObserver(() => place(false))
    observer.observe(group)
    return () => observer.disconnect()
  }, [activeKey])

  return <span ref={ref} className="t-pill" aria-hidden="true" />
}
