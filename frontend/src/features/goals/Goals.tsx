import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react'
import MoreMenu from '../../shared/MoreMenu'
import { PHONE_QUERY, useMediaQuery } from '../../shared/useMediaQuery'
import Icon from '../../shared/icons'
import type { Actions } from '../../app/App'
import { currentMonth, fmt, money, monthName, parseMoney, todayDate, withDay, type Filter } from '../../domain/lib'
import type { Data, Goal, GoalContribution, Person } from '../../domain/types'

/** Mesmo limite do check de goals.name no banco. */
export const GOAL_NAME_MAX_CHARS = 80

interface GoalsProps {
  data: Data
  actions: Actions
  filter: Filter
  me: string
  addRequest: number
}

interface GoalFormState {
  name: string
  target: string
  deadline: string // 'YYYY-MM'; vazio = sem prazo
}

type ContributionKind = 'deposit' | 'withdrawal'

const EMPTY_GOAL_FORM: GoalFormState = { name: '', target: '', deadline: '' }

const round = (n: number) => Math.round(n * 100) / 100

const brDate = (date: string) => date.split('-').reverse().join('/')

const deadlineLabel = (deadline: string) => `${monthName(deadline.slice(0, 7)).toLowerCase()} de ${deadline.slice(0, 4)}`

/** Nome comparável: "Viagem " e "viagem" são a mesma meta. */
export const sameGoalName = (a: string, b: string) => a.trim().toLocaleLowerCase('pt-BR') === b.trim().toLocaleLowerCase('pt-BR')

/** Próxima posição da lista: a meta nova vai para o fim. */
export const nextGoalSort = (goals: Goal[]) => goals.reduce((max, g) => Math.max(max, g.sort), -1) + 1

/** Meses do mês atual até o mês do prazo, contando o mês atual (nov/2026 a abr/2027 = 6). */
export function monthsUntil(deadline: string, month = currentMonth()): number {
  const [deadlineYear, deadlineMonth] = deadline.slice(0, 7).split('-').map(Number)
  const [year, monthNumber] = month.split('-').map(Number)
  return deadlineYear * 12 + deadlineMonth - (year * 12 + monthNumber) + 1
}

interface GoalProgress {
  saved: number
  remaining: number
  perMonth: number | null
  monthsLeft: number | null
  isDone: boolean
  isLate: boolean
  byPerson: Map<string, number>
}

function goalProgress(goal: Goal, contributions: GoalContribution[], today = todayDate()): GoalProgress {
  const mine = contributions.filter((c) => c.goal_id === goal.id)
  const saved = round(mine.reduce((sum, c) => sum + c.amount, 0))
  const byPerson = new Map<string, number>()
  for (const c of mine) byPerson.set(c.person, round((byPerson.get(c.person) ?? 0) + c.amount))

  const remaining = Math.max(0, round(goal.target - saved))
  const isDone = remaining === 0
  const isLate = !isDone && goal.deadline != null && goal.deadline < today
  const monthsLeft = goal.deadline && !isLate ? Math.max(1, monthsUntil(goal.deadline, today.slice(0, 7))) : null
  const perMonth = monthsLeft && !isDone ? round(remaining / monthsLeft) : null
  return { saved, remaining, perMonth, monthsLeft, isDone, isLate, byPerson }
}

/** Aba Metas: objetivos do casal (viagem, reserva...) com os aportes de cada pessoa. */
export default function Goals({ data, actions, filter, me, addRequest }: GoalsProps) {
  const [form, setForm] = useState<GoalFormState>(EMPTY_GOAL_FORM)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const isPhone = useMediaQuery(PHONE_QUERY)
  // no celular o formulário só aparece quando pedido
  const [isFormOpen, setIsFormOpen] = useState(false)
  // conta os pedidos, para o efeito focar no nome depois que o formulário está na tela
  const [formRequest, setFormRequest] = useState(0)

  const nameInput = useRef<HTMLInputElement>(null)
  const lastRequest = useRef(addRequest)

  const goals = [...data.goals].sort((a, b) => a.sort - b.sort)

  function openForm() {
    setIsFormOpen(true)
    setFormRequest((n) => n + 1)
  }

  function startNew() {
    setEditingId(null)
    setForm(EMPTY_GOAL_FORM)
    setError(null)
    openForm()
  }

  // o Adicionar da barra; antes de pintar, porque o iPhone só abre o teclado com o foco ainda dentro do toque
  useLayoutEffect(() => {
    if (addRequest === lastRequest.current) return
    lastRequest.current = addRequest
    startNew()
  }, [addRequest])

  useEffect(() => {
    if (formRequest === 0) return
    nameInput.current?.scrollIntoView({ block: 'center' })
    nameInput.current?.focus()
  }, [formRequest])

  function edit(goal: Goal) {
    setEditingId(goal.id)
    setForm({ name: goal.name, target: fmt(goal.target), deadline: goal.deadline?.slice(0, 7) ?? '' })
    setError(null)
    openForm()
  }

  function reset() {
    setEditingId(null)
    setForm(EMPTY_GOAL_FORM)
    setError(null)
    setIsFormOpen(false)
  }

  function submit(e: FormEvent) {
    e.preventDefault()
    const name = form.name.trim().slice(0, GOAL_NAME_MAX_CHARS)
    if (!name) return setError('Dê um nome à meta. Ex.: Viagem de fim de ano')
    const target = parseMoney(form.target)
    if (target == null || target <= 0) return setError('Valor do alvo inválido. Exemplo: 3.000,00')

    const existing = data.goals.find((g) => g.id === editingId)
    actions.upsertGoal({
      id: existing?.id ?? crypto.randomUUID(),
      name,
      target,
      deadline: form.deadline ? withDay(form.deadline, 31) : null,
      sort: existing?.sort ?? nextGoalSort(data.goals),
      created_at: existing?.created_at ?? new Date().toISOString(),
    })
    reset()
  }

  function remove(goal: Goal) {
    if (!confirm(`Excluir a meta "${goal.name}" e todos os aportes dela?`)) return
    actions.deleteGoal(goal.id)
    if (editingId === goal.id) reset()
  }

  const heading = (
    <div className="card-title">
      <h2>Metas</h2>
      <small className="muted">
        {goals.length} {goals.length === 1 ? 'meta' : 'metas'}
      </small>
    </div>
  )

  return (
    <div className="house-page goals-page roomy">
      {isPhone && (
        <div className="page-head">
          {heading}
          {!isFormOpen && (
            <button className="btn primary" onClick={startNew}>
              <Icon name="plus" /> Criar meta
            </button>
          )}
        </div>
      )}
      {(!isPhone || isFormOpen) && (
        <section className="card interest-add">
          {!isPhone && <div className="interest-head">{heading}</div>}
          <p className="ov-label">
            {data.people.length > 1
              ? 'Metas do casal: cada um guarda quanto puder e a barra mostra a parte de cada um.'
              : 'Suas metas: guarde quanto puder e a barra mostra quanto falta.'}
          </p>

          <form className="interest-form" onSubmit={submit} aria-label={editingId ? 'Editar meta' : 'Nova meta'} noValidate>
            <label className="interest-field">
              Nome da meta
              <input
                ref={nameInput}
                value={form.name}
                maxLength={GOAL_NAME_MAX_CHARS}
                placeholder="Ex.: Viagem de fim de ano"
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </label>
            <label className="interest-field price">
              Alvo
              <input
                inputMode="decimal"
                value={form.target}
                placeholder="R$ 0,00"
                onChange={(e) => setForm({ ...form, target: e.target.value })}
              />
            </label>
            <label className="interest-field goals-deadline-field">
              Prazo (opcional)
              <input type="month" value={form.deadline} onChange={(e) => setForm({ ...form, deadline: e.target.value })} />
            </label>
            <div className="interest-form-actions">
              <button type="submit" className="btn primary">
                {editingId ? 'Salvar meta' : 'Criar meta'}
              </button>
              {(editingId || isPhone) && (
                <button type="button" className="btn ghost" onClick={reset}>
                  Cancelar
                </button>
              )}
            </div>
          </form>
          {error && (
            <p className="neg goals-error" role="alert">
              {error}
            </p>
          )}
        </section>
      )}

      {goals.length === 0 ? (
        <section className="card goals-empty">
          <h2>Nenhuma meta ainda</h2>
          <p className="muted">Crie a primeira, por exemplo uma viagem ou uma reserva para emergências.</p>
          {!isPhone && (
            <button className="btn primary" onClick={startNew}>
              <Icon name="plus" /> Criar meta
            </button>
          )}
        </section>
      ) : (
        <ul className="goals-list">
          {goals.map((goal) => (
            <GoalCard
              key={goal.id}
              goal={goal}
              data={data}
              actions={actions}
              filter={filter}
              me={me}
              onEdit={() => edit(goal)}
              onRemove={() => remove(goal)}
            />
          ))}
        </ul>
      )}

      <p className="muted small goals-note">
        Aportes e retiradas ficam só nas metas: não viram movimentação e não mexem no saldo em conta.
      </p>
    </div>
  )
}

interface GoalCardProps {
  goal: Goal
  data: Data
  actions: Actions
  filter: Filter
  me: string
  onEdit: () => void
  onRemove: () => void
}

function GoalCard({ goal, data, actions, filter, me, onEdit, onRemove }: GoalCardProps) {
  const [isFormOpen, setIsFormOpen] = useState(false)
  const [historyError, setHistoryError] = useState<string | null>(null)
  const progress = goalProgress(goal, data.goalContributions)
  const history = data.goalContributions
    .filter((c) => c.goal_id === goal.id)
    .sort((a, b) => b.date.localeCompare(a.date) || b.created_at.localeCompare(a.created_at))
  const personName = (id: string) => data.people.find((p) => p.id === id)?.name ?? 'Alguém'
  const percent = Math.min(100, Math.round((progress.saved / goal.target) * 100))

  function removeContribution(contribution: GoalContribution) {
    const personSaved = progress.byPerson.get(contribution.person) ?? 0
    if (contribution.amount > 0 && round(personSaved - contribution.amount) < 0) {
      setHistoryError(
        `Não dá para excluir este aporte: a parte de ${personName(contribution.person)} ficaria negativa. Exclua a retirada antes.`,
      )
      return
    }
    setHistoryError(null)
    const kind = contribution.amount < 0 ? 'a retirada' : 'o aporte'
    if (!confirm(`Excluir ${kind} de ${money(Math.abs(contribution.amount))} de ${personName(contribution.person)}?`)) return
    actions.deleteContribution(contribution.id)
  }

  return (
    <li className={`card goals-card ${progress.isDone ? 'done' : ''}`} aria-label={goal.name}>
      <div className="goals-top">
        <div className="goals-title">
          <h3>{goal.name}</h3>
          {progress.isDone && <span className="pill ok">Concluída</span>}
          {progress.isLate && <span className="pill bad">Prazo passou</span>}
        </div>
        <MoreMenu
          label={`Mais ações de ${goal.name}`}
          items={[
            { label: 'Editar', onSelect: onEdit },
            { label: 'Excluir', onSelect: onRemove, isDanger: true },
          ]}
        />
      </div>

      <div className="goals-amounts">
        <span className="goals-saved">{money(progress.saved)}</span>
        <span className="muted">de {money(goal.target)}</span>
      </div>

      <div
        className="goals-track"
        role="progressbar"
        aria-label={`Progresso de ${goal.name}`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
      >
        {progress.isDone ? (
          <i className="goals-fill-done" style={{ width: '100%' }} />
        ) : (
          data.people.map((p) => {
            const part = Math.max(0, progress.byPerson.get(p.id) ?? 0)
            return (
              <i
                key={p.id}
                className={`bg-${p.id} ${filter !== 'all' && filter !== p.id ? 'goals-dim' : ''}`}
                style={{ width: `${Math.min(100, (part / goal.target) * 100)}%` }}
              />
            )
          })
        )}
      </div>

      <ul className="goals-split">
        {data.people.map((p) => (
          <li key={p.id} className={filter === p.id ? 'goals-mine' : filter !== 'all' ? 'goals-dim' : ''}>
            <span>
              <span className={`dot ${p.id}`} /> {p.name} guardou
            </span>
            <strong>{money(progress.byPerson.get(p.id) ?? 0)}</strong>
          </li>
        ))}
      </ul>

      <p className="goals-plan">
        {progress.isDone
          ? 'Meta alcançada.'
          : progress.isLate
            ? `Prazo passou em ${deadlineLabel(goal.deadline ?? '')}. Faltam ${money(progress.remaining)}.`
            : progress.perMonth != null && goal.deadline
              ? `Falta guardar ${money(progress.perMonth)} por mês até ${deadlineLabel(goal.deadline)} (${progress.monthsLeft} ${progress.monthsLeft === 1 ? 'mês' : 'meses'}).`
              : `Faltam ${money(progress.remaining)}. Sem prazo.`}
      </p>

      {isFormOpen ? (
        <ContributionForm
          goal={goal}
          savedByPerson={progress.byPerson}
          people={data.people}
          defaultPerson={filter !== 'all' ? filter : me}
          onSave={(contribution) => {
            actions.addContribution(contribution)
            setIsFormOpen(false)
          }}
          onCancel={() => setIsFormOpen(false)}
        />
      ) : (
        <div className="goals-actions">
          <button className="btn" onClick={() => setIsFormOpen(true)}>
            <Icon name="plus" /> Guardar ou retirar
          </button>
        </div>
      )}

      {history.length > 0 && (
        <details className="goals-history">
          <summary>Histórico ({history.length})</summary>
          <ul>
            {history.map((c) => (
              <li key={c.id}>
                <span className="muted">{brDate(c.date)}</span>
                <span>
                  <span className={`dot ${c.person}`} /> {personName(c.person)}
                </span>
                <strong className={c.amount < 0 ? 'neg' : 'pos'}>{c.amount < 0 ? `−${money(-c.amount)}` : `+${money(c.amount)}`}</strong>
                <button
                  className="icon-btn ghost"
                  aria-label={`Excluir ${c.amount < 0 ? 'retirada' : 'aporte'} de ${personName(c.person)} de ${brDate(c.date)}`}
                  onClick={() => removeContribution(c)}
                >
                  <Icon name="x" size={14} />
                </button>
              </li>
            ))}
          </ul>
          {historyError && (
            <p className="neg goals-error" role="alert">
              {historyError}
            </p>
          )}
        </details>
      )}
    </li>
  )
}

interface ContributionFormProps {
  goal: Goal
  /** quanto cada pessoa tem na meta: a retirada sai só da parte dela */
  savedByPerson: Map<string, number>
  people: Person[]
  defaultPerson: string
  onSave: (contribution: Omit<GoalContribution, 'id' | 'created_at'>) => void
  onCancel: () => void
}

function ContributionForm({ goal, savedByPerson, people, defaultPerson, onSave, onCancel }: ContributionFormProps) {
  const [kind, setKind] = useState<ContributionKind>('deposit')
  const [person, setPerson] = useState(defaultPerson)
  const [amount, setAmount] = useState('')
  const [date, setDate] = useState(todayDate())
  const [error, setError] = useState<string | null>(null)
  const idPrefix = `goal-${goal.id}`

  function submit(e: FormEvent) {
    e.preventDefault()
    const value = parseMoney(amount)
    if (value == null || value <= 0) return setError('Valor inválido. Exemplo: 150,00')
    if (!date) return setError('Informe a data.')
    const personSaved = Math.max(0, savedByPerson.get(person) ?? 0)
    if (kind === 'withdrawal' && value > personSaved) {
      const name = people.find((p) => p.id === person)?.name ?? 'Essa pessoa'
      return setError(`Não dá para retirar ${money(value)}: ${name} tem ${money(personSaved)} guardados nesta meta.`)
    }
    onSave({ goal_id: goal.id, person, amount: kind === 'withdrawal' ? -value : value, date })
  }

  return (
    <form className="goals-contribution" onSubmit={submit} aria-label={`Guardar ou retirar em ${goal.name}`} noValidate>
      <div className="seg" role="group" aria-label="Tipo">
        <button
          type="button"
          className={kind === 'deposit' ? 'on' : ''}
          aria-pressed={kind === 'deposit'}
          onClick={() => setKind('deposit')}
        >
          Guardar
        </button>
        <button
          type="button"
          className={kind === 'withdrawal' ? 'on' : ''}
          aria-pressed={kind === 'withdrawal'}
          onClick={() => setKind('withdrawal')}
        >
          Retirar
        </button>
      </div>
      <div className="goals-contribution-fields">
        <label htmlFor={`${idPrefix}-person`}>
          Quem
          <select id={`${idPrefix}-person`} value={person} onChange={(e) => setPerson(e.target.value)}>
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <label htmlFor={`${idPrefix}-amount`}>
          Valor
          <input
            id={`${idPrefix}-amount`}
            inputMode="decimal"
            value={amount}
            placeholder="R$ 0,00"
            autoFocus
            onChange={(e) => setAmount(e.target.value)}
          />
        </label>
        <label htmlFor={`${idPrefix}-date`}>
          Data
          <input id={`${idPrefix}-date`} type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
      </div>
      {error && (
        <p className="neg goals-error" role="alert">
          {error}
        </p>
      )}
      <div className="goals-actions">
        <button type="button" className="btn ghost" onClick={onCancel}>
          Cancelar
        </button>
        <button type="submit" className="btn primary">
          {kind === 'withdrawal' ? 'Salvar retirada' : 'Salvar aporte'}
        </button>
      </div>
    </form>
  )
}
