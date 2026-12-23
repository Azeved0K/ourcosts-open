import { useSyncExternalStore } from 'react'

/** Diferença mínima, em px, para a área visível menor ser o teclado e não a barra do navegador. */
const KEYBOARD_MIN_HEIGHT = 120

function subscribe(onChange: () => void) {
  window.visualViewport?.addEventListener('resize', onChange)
  return () => window.visualViewport?.removeEventListener('resize', onChange)
}

function isKeyboardOpen() {
  const viewport = window.visualViewport
  // a escala desconta o zoom de pinça, que também encolhe a área visível
  return viewport != null && viewport.height * viewport.scale < window.innerHeight - KEYBOARD_MIN_HEIGHT
}

/** O teclado do celular encolhe só a área visível, sem mudar o tamanho da janela. */
export const useKeyboardOpen = () => useSyncExternalStore(subscribe, isKeyboardOpen)
