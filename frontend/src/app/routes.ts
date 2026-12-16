import type { HomeTarget } from '../features/home/Home'

export type View = 'home' | HomeTarget | 'assistant' | 'settings'

/** Endereço de cada aba, para o F5 e o voltar do navegador manterem a aba aberta. */
const VIEW_PATHS: Record<View, string> = {
  home: '/',
  overview: '/visao-geral',
  assistant: '/assistente',
  movements: '/movimentacoes',
  entries: '/lancamentos',
  cards: '/cartoes',
  house: '/casa',
  notebook: '/caderninho',
  interests: '/interesses',
  goals: '/metas',
  settings: '/ajustes',
}

export const pathOfView = (view: View) => VIEW_PATHS[view]

/** Aba do endereço atual; caminho desconhecido abre o início. */
export function viewFromPath(path: string): View {
  const clean = path.replace(/\/+$/, '') || '/'
  const found = (Object.keys(VIEW_PATHS) as View[]).find((view) => VIEW_PATHS[view] === clean)
  return found ?? 'home'
}
