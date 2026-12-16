import BigMoney from '../../shared/BigMoney'
import { monthForecast } from '../../domain/forecast'
import { currentMonth, money, type Filter } from '../../domain/lib'
import type { Data } from '../../domain/types'

interface Props {
  data: Data
  month: string
  filter: Filter
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/** Quanto deve sobrar na conta no fim do mês atual se o ritmo de gastos continuar; some em outros meses. */
export default function ForecastBox({ data, month, filter }: Props) {
  if (month !== currentMonth()) return null
  const forecast = monthForecast(data, month, filter)

  return (
    <section className="card forecast-box">
      <div className="ov-head">
        <div className="card-title">
          <h2>Previsão do fim do mês</h2>
          {forecast && <small className="muted">Faltam {plural(forecast.daysLeft, 'dia', 'dias')}</small>}
        </div>
      </div>
      {!forecast ? (
        <p className="muted small forecast-empty">
          {filter === 'all'
            ? 'Informe o saldo em conta de cada um em Atualizar saldos, no resumo do mês, para ver a previsão.'
            : 'Informe o saldo em conta em Atualizar saldos, no resumo do mês, para ver a previsão.'}
        </p>
      ) : (
        <>
          <div>
            <BigMoney value={forecast.total} size="xl" isSigned className={forecast.total >= 0 ? 'pos' : ''} />
            <p className="ov-note forecast-phrase">
              {forecast.total >= 0
                ? `Se continuar nesse ritmo, sobra ${money(forecast.total)}`
                : `Se continuar nesse ritmo, falta ${money(-forecast.total)}`}
            </p>
          </div>
          <dl className="forecast-lines">
            <div>
              <dt>Saldo em conta hoje</dt>
              <dd>{money(forecast.today)}</dd>
            </div>
            <div>
              <dt>A receber no mês</dt>
              <dd>+ {money(forecast.toReceive)}</dd>
            </div>
            <div>
              <dt>Contas a pagar</dt>
              <dd>− {money(forecast.bills)}</dd>
            </div>
            <div>
              <dt>Faturas abertas</dt>
              <dd>− {money(forecast.invoices)}</dd>
            </div>
            <div>
              <dt>Ritmo de gastos ({money(forecast.dailyPace)}/dia)</dt>
              <dd>− {money(forecast.paceTotal)}</dd>
            </div>
          </dl>
        </>
      )}
    </section>
  )
}
