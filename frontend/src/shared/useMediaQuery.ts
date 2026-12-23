import { useCallback, useSyncExternalStore } from 'react'

/** Mesmo corte de celular do styles.css. */
export const PHONE_QUERY = '(max-width: 760px)'
/** Largura em que cabem duas colunas de cards ao lado do menu. */
export const WIDE_QUERY = '(min-width: 1101px)'

/** Acompanha uma media query, para quando a ordem ou a quantidade de elementos muda com a largura da tela. */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const media = window.matchMedia(query)
      media.addEventListener('change', onChange)
      return () => media.removeEventListener('change', onChange)
    },
    [query],
  )
  return useSyncExternalStore(subscribe, () => window.matchMedia(query).matches)
}
