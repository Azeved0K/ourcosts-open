import { money, monthShort, type Filter } from '../../domain/lib'
import { detectSubscriptions } from '../../domain/subscriptions'
import type { Data } from '../../domain/types'

interface SubscriptionsBoxProps {
  data: Data
  month: string
  filter: Filter
}

/** Cobranças que se repetem todo mês com valor parecido, com o custo mensal e anual. */
export default function SubscriptionsBox({ data, month, filter }: SubscriptionsBoxProps) {
  const { items, monthlyTotal, yearlyTotal } = detectSubscriptions(data, month, filter)

  return (
    <section className="card subs" aria-labelledby="subs-title">
      <div className="category-head">
        <div className="card-title">
          <h2 id="subs-title">Assinaturas repetidas</h2>
          <small className="muted">Nos últimos 4 meses</small>
        </div>
      </div>
      {items.length === 0 ? (
        <p className="muted small">Nenhuma cobrança repetida encontrada</p>
      ) : (
        <>
          <ul className="subs-list">
            {items.map((s) => (
              <li key={s.key} className="subs-item">
                <span className="subs-name">
                  {s.name}
                  <small>Última cobrança em {monthShort(s.lastMonth).toLowerCase()}</small>
                </span>
                <strong>{money(s.amount)}</strong>
              </li>
            ))}
          </ul>
          <dl className="subs-totals">
            <div>
              <dt>Por mês</dt>
              <dd className="subs-monthly">{money(monthlyTotal)}</dd>
            </div>
            <div>
              <dt>Por ano</dt>
              <dd className="subs-yearly">{money(yearlyTotal)}</dd>
            </div>
          </dl>
        </>
      )}
    </section>
  )
}
