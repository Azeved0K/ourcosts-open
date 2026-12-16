import { addMonths, money, monthName, type Filter } from '../../domain/lib'
import { monthReview, reviewQuestion } from '../../domain/monthClosing'
import type { Data } from '../../domain/types'

interface MonthReviewProps {
  data: Data
  month: string
  filter: Filter
  /** abre o assistente com a pergunta pronta no campo */
  onAsk: (question: string) => void
}

/** Fechamento do último mês que já passou: resultado, o que cresceu, tetos estourados e metas. */
export default function MonthReview({ data, month, filter, onAsk }: MonthReviewProps) {
  const review = monthReview(data, month, filter)
  const label = monthName(review.month).toLowerCase()
  const whose = filter === 'all' ? 'do casal' : `de ${data.people.find((p) => p.id === filter)?.name ?? 'uma pessoa'}`

  return (
    <section className="card review" aria-labelledby="review-title">
      <div className="category-head">
        <h2 id="review-title">Fechamento de {label}</h2>
        <button type="button" className="btn primary review-ask" onClick={() => onAsk(reviewQuestion(review, whose))}>
          Conversar com o assistente
        </button>
      </div>

      <dl className="review-numbers">
        <div>
          <dt>Entrou</dt>
          <dd className="review-income">{money(review.income)}</dd>
        </div>
        <div>
          <dt>Saiu</dt>
          <dd className="review-expenses">{money(review.expenses)}</dd>
        </div>
        <div>
          <dt>Resultado</dt>
          <dd className={`review-result ${review.result >= 0 ? 'pos' : 'neg'}`}>{money(review.result)}</dd>
        </div>
      </dl>

      <div className="review-block">
        <h3>Mais cresceram contra {monthName(addMonths(review.month, -1)).toLowerCase()}</h3>
        {review.grown.length === 0 ? (
          <p className="muted small">Nenhuma categoria cresceu.</p>
        ) : (
          <ol className="review-list review-grown">
            {review.grown.map((c) => (
              <li key={c.category}>
                <span>{c.category}</span>
                <strong>+{money(c.growth)}</strong>
              </li>
            ))}
          </ol>
        )}
      </div>

      <div className="review-block">
        <h3>Tetos estourados</h3>
        {review.overBudgets.length === 0 ? (
          <p className="muted small">Nenhum teto estourado.</p>
        ) : (
          <ul className="review-list review-over">
            {review.overBudgets.map((b) => (
              <li key={b.category}>
                <span>{b.category}</span>
                <strong className="neg">
                  {money(b.spent)} de {money(b.amount)}
                </strong>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="review-block">
        <h3>Entrou nas metas</h3>
        <p className="review-goals">
          <strong>{money(review.goalsTotal)}</strong>
          {review.goalsByPerson.map((p) => (
            <small key={p.person}>
              {p.name}: {money(p.amount)}
            </small>
          ))}
        </p>
      </div>
    </section>
  )
}
