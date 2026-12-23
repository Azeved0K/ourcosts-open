import { useState, type FormEvent } from 'react'
import Icon, { type IconName } from '../../shared/icons'
import { houseMonth, money, monthName, monthTransactions, summarize, type Filter } from '../../domain/lib'
import { MascotStage } from '../../shared/Mascot'
import { PHONE_QUERY, useMediaQuery } from '../../shared/useMediaQuery'
import type { Data } from '../../domain/types'

const MAX_QUESTION_CHARS = 1_000

export type HomeTarget = 'overview' | 'entries' | 'movements' | 'cards' | 'house' | 'notebook' | 'interests' | 'goals'

interface HomeCard {
  target: HomeTarget
  icon: IconName
  title: string
  description: string
  metric: string
  /** o mesmo número em poucas palavras, para a grade do celular */
  shortMetric: string
}

interface HomeProps {
  data: Data
  month: string
  filter: Filter
  name: string
  onOpen: (target: HomeTarget) => void
  onAsk: (question: string) => void
}

function buildCards(data: Data, month: string, filter: Filter): HomeCard[] {
  const summary = summarize(data, month, filter)
  const movements = monthTransactions(data, month, filter).length
  const cards = data.cards.filter((c) => filter === 'all' || c.person === filter).length
  const pendingItems = data.shoppingItems.filter((i) => !i.done).length
  const label = monthName(month)
  const wished = data.wishlist.filter((w) => !w.bought)
  const wishedTotal = wished.reduce((sum, w) => sum + (w.price ?? 0), 0)
  // metas são do casal: o total não muda com o filtro de pessoa
  const goalsSaved = data.goalContributions.reduce((sum, c) => sum + c.amount, 0)
  const goalsTarget = data.goals.reduce((sum, g) => sum + g.target, 0)
  const isCouple = data.people.length > 1
  const cardsMetric = `${cards} ${cards === 1 ? 'cartão' : 'cartões'}`
  const houseLabel = isCouple ? 'Sua parte' : 'Total'
  const houseMine = money(houseMonth(data, month, filter).mine)
  const wishedCount = `${wished.length} ${wished.length === 1 ? 'item' : 'itens'}`
  const goalsMetric = data.goals.length === 0 ? 'Nenhuma meta' : `${money(goalsSaved)} de ${money(goalsTarget)}`

  return [
    {
      target: 'overview',
      icon: 'grid',
      title: 'Visão geral',
      description: 'Saldo, contas a pagar e o resumo do mês.',
      metric: `Saldo de ${label}: ${money(summary.balance)}`,
      shortMetric: `Saldo ${money(summary.balance)}`,
    },
    {
      target: 'movements',
      icon: 'swap',
      title: 'Movimentações',
      description: 'Compras, Pix e entradas avulsas do extrato.',
      metric: `${movements} ${movements === 1 ? 'movimentação' : 'movimentações'} em ${label}`,
      shortMetric: `${movements} no mês`,
    },
    {
      target: 'entries',
      icon: 'list',
      title: 'Lançamentos',
      description: 'Despesas e rendas mês a mês, por categoria.',
      metric: `A pagar em ${label}: ${money(summary.unpaid)}`,
      shortMetric: summary.unpaid > 0 ? `Falta ${money(summary.unpaid)}` : 'Tudo pago',
    },
    {
      target: 'cards',
      icon: 'card',
      title: 'Cartões',
      description: 'Faturas, limites e compras no crédito.',
      metric: cardsMetric,
      shortMetric: cardsMetric,
    },
    {
      target: 'house',
      icon: 'home',
      title: 'Casa',
      description: isCouple ? 'Contas da casa e a parte de cada um.' : 'Contas da casa do mês.',
      metric: `${houseLabel} em ${label}: ${houseMine}`,
      shortMetric: `${houseLabel} ${houseMine}`,
    },
    {
      target: 'notebook',
      icon: 'notebook',
      title: 'Caderninho',
      description: 'Listas de compras e o que falta em casa.',
      metric: `${pendingItems} ${pendingItems === 1 ? 'item pendente' : 'itens pendentes'}`,
      shortMetric: `${pendingItems} ${pendingItems === 1 ? 'pendente' : 'pendentes'}`,
    },
    {
      target: 'interests',
      icon: 'heart',
      title: 'Interesses',
      description: isCouple ? 'Produtos que queremos comprar, com link e valor.' : 'Produtos que você quer comprar, com link e valor.',
      metric: `${wishedCount} · ${money(wishedTotal)}`,
      shortMetric: wishedCount,
    },
    {
      target: 'goals',
      icon: 'target',
      title: 'Metas',
      description: isCouple
        ? 'Caixinhas do casal: viagem, reserva e o que mais quiserem juntar.'
        : 'Caixinhas para viagem, reserva e o que mais quiser juntar.',
      metric: goalsMetric,
      shortMetric: data.goals.length === 0 ? 'Nenhuma' : `Guardado ${money(goalsSaved)}`,
    },
  ]
}

/** Tela inicial: boas-vindas, pedido rápido ao assistente e atalhos para as abas principais. */
export function HomePage({ data, month, filter, name, onOpen, onAsk }: HomeProps) {
  const [question, setQuestion] = useState('')
  const isPhone = useMediaQuery(PHONE_QUERY)

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    const trimmed = question.trim().slice(0, MAX_QUESTION_CHARS)
    if (!trimmed) return
    setQuestion('')
    onAsk(trimmed)
  }

  return (
    <div className="home">
      <section className="card home-hero">
        <MascotStage filter={filter} mood="idle" />
        <div className="home-hero-body">
          <h1>Olá, {name}!</h1>
          {!isPhone && <p className="muted">Seja bem-vindo ao OurCosts. O que você quer fazer hoje?</p>}
          <form className="home-ask" onSubmit={onSubmit}>
            <label className="sr-only" htmlFor="home-question">
              Peça algo ao assistente
            </label>
            <input
              id="home-question"
              type="text"
              maxLength={MAX_QUESTION_CHARS}
              placeholder={isPhone ? 'Peça algo ao assistente' : 'Peça algo ao assistente: registre um gasto, resuma o mês...'}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
            />
            <button type="submit" className="btn primary" aria-label="Perguntar" disabled={!question.trim()}>
              <Icon name="send" /> <span className="hide-sm">Perguntar</span>
            </button>
          </form>
        </div>
      </section>

      <nav className="home-cards" aria-label="Atalhos">
        {buildCards(data, month, filter).map((card) => (
          <button key={card.target} className="card home-card" onClick={() => onOpen(card.target)}>
            <span className="home-card-icon">
              <Icon name={card.icon} size={20} />
            </span>
            <strong>{card.title}</strong>
            {!isPhone && <span className="muted small">{card.description}</span>}
            <span className="home-card-metric">{isPhone ? card.shortMetric : card.metric}</span>
          </button>
        ))}
      </nav>
    </div>
  )
}
