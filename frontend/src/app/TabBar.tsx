import Icon, { type IconName } from '../shared/icons'
import { useKeyboardOpen } from '../shared/useKeyboardOpen'
import type { View } from './routes'

interface Tab {
  view: View
  icon: IconName
  label: string
}

const TABS_BEFORE_ADD: Tab[] = [
  { view: 'home', icon: 'compass', label: 'Início' },
  { view: 'overview', icon: 'grid', label: 'Visão geral' },
]
const TABS_AFTER_ADD: Tab[] = [{ view: 'movements', icon: 'swap', label: 'Movimentações' }]

interface TabBarProps {
  view: View
  /** o que o botão do meio adiciona na tela atual */
  addLabel: string
  isMenuOpen: boolean
  onOpen: (view: View) => void
  onAdd: () => void
  onMore: () => void
}

/** Barra de abas do celular; o Mais abre o menu com as outras telas. Some enquanto o teclado está aberto. */
export default function TabBar({ view, addLabel, isMenuOpen, onOpen, onAdd, onMore }: TabBarProps) {
  if (useKeyboardOpen()) return null

  const tab = (item: Tab) => (
    <button
      key={item.view}
      className={view === item.view ? 'active' : ''}
      aria-current={view === item.view ? 'page' : undefined}
      onClick={() => onOpen(item.view)}
    >
      <span className="tabbar-icon">
        <Icon name={item.icon} size={20} />
      </span>
      {item.label}
    </button>
  )

  return (
    <nav className="tabbar" aria-label="Abas" aria-hidden={isMenuOpen} inert={isMenuOpen}>
      {TABS_BEFORE_ADD.map(tab)}
      <button className="tabbar-add" aria-label={addLabel} onClick={onAdd}>
        <Icon name="plus" size={22} />
      </button>
      {TABS_AFTER_ADD.map(tab)}
      <button id="menu-open" aria-label="Mais, abrir menu" aria-expanded={isMenuOpen} aria-controls="menu" onClick={onMore}>
        <span className="tabbar-icon">
          <Icon name="more" size={20} />
        </span>
        Mais
      </button>
    </nav>
  )
}
