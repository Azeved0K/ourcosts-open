import { useState, type FormEvent } from 'react'
import { Cell } from '../movements/Entries'
import Icon from '../../shared/icons'
import {
  CATEGORIES,
  currentMonth,
  fmt,
  money,
  monthShort,
  parseMoney,
  planAdjustment,
  salarySeries,
  thirteenthSeries,
  type AdjustRow,
  type Series,
} from '../../domain/lib'
import type { BankAccount, Data, Person } from '../../domain/types'

export interface SettingsActions {
  applyAdjustment: (rows: AdjustRow[]) => void
  /** valor de um mês de um lançamento que repete; null exclui o mês */
  setSeriesAmount: (series: Series, month: string, amount: number | null) => void
  addCategory: (name: string) => void
  deleteCategory: (name: string) => void
  updateBankAccount: (account: BankAccount) => void
  updatePerson: (person: Person) => void
  addPartner: (name: string, emails: string[]) => void
}

/** Aba Ajustes: pessoas do painel, reajuste de salário, correção do 13º, categorias e contas do banco. */
export function SettingsPage({ data, myEmail, actions }: { data: Data; myEmail: string; actions: SettingsActions }) {
  return (
    <div className="house-page">
      <section className="card">
        <h2>Ajustes</h2>
        <p className="muted small">Pessoas do painel, reajuste de salário, correção do 13º e categorias das movimentações.</p>
      </section>
      <div className="settings-grid people-grid">
        {data.people.map((p) => (
          <PersonCard key={p.id} person={p} myEmail={myEmail} actions={actions} />
        ))}
        {data.people.length === 1 && <AddPartnerCard myEmail={myEmail} actions={actions} />}
      </div>
      <div className="settings-grid">
        {data.people.map((p) => (
          <SalaryCard key={p.id} data={data} person={p} actions={actions} />
        ))}
      </div>
      <CategoriesCard data={data} actions={actions} />
      {data.bankAccounts.length > 0 && <BankAccountsCard data={data} actions={actions} />}
    </div>
  )
}

function SalaryCard({ data, person, actions }: { data: Data; person: Person; actions: SettingsActions }) {
  const salaries = salarySeries(data, person.id)
  const thirteenth = thirteenthSeries(data, person.id)
  const [salaryId, setSalaryId] = useState(salaries[0]?.id ?? '')
  const [mode, setMode] = useState<'percent' | 'value'>('percent')
  const [text, setText] = useState('')
  const [from, setFrom] = useState(currentMonth())
  const [with13, setWith13] = useState(true)
  const [done, setDone] = useState<string | null>(null)

  const salary = salaries.find((s) => s.id === salaryId) ?? salaries[0]
  const value = parseMoney(text)
  const rows = salary && value != null && value !== 0 ? planAdjustment(salary, from, mode, value, with13 ? thirteenth : []) : []
  const current = salary?.rows.find((t) => t.date.slice(0, 7) >= currentMonth())

  function apply(e: FormEvent) {
    e.preventDefault()
    if (rows.length === 0) return
    actions.applyAdjustment(rows)
    setDone(`Reajuste aplicado em ${rows.length} ${rows.length === 1 ? 'mês' : 'meses'}.`)
    setText('')
  }

  return (
    <section className="card">
      <h2>
        <span className={`dot ${person.id}`} /> Salário de {person.name}
      </h2>
      {!salary ? (
        <p className="muted small">
          Nenhuma renda chamada "Salário" que repete todo mês encontrada para {person.name}. Crie uma em Movimentações.
        </p>
      ) : (
        <form onSubmit={apply} className="settings-form">
          {salaries.length > 1 && (
            <label>
              Renda
              <select value={salary.id} onChange={(e) => setSalaryId(e.target.value)}>
                {salaries.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <p className="settings-current">
            <small className="muted">Valor atual{current ? ` (${monthShort(current.date.slice(0, 7))})` : ''}</small>
            <strong>{current ? money(current.amount) : 'sem lançamento'}</strong>
          </p>
          <div className="seg" role="group" aria-label="Tipo de reajuste">
            <button
              type="button"
              className={mode === 'percent' ? 'on' : ''}
              aria-pressed={mode === 'percent'}
              onClick={() => setMode('percent')}
            >
              Percentual
            </button>
            <button type="button" className={mode === 'value' ? 'on' : ''} aria-pressed={mode === 'value'} onClick={() => setMode('value')}>
              Novo valor
            </button>
          </div>
          <div className="row">
            <label>
              {mode === 'percent' ? 'Reajuste (%)' : 'Novo salário (R$)'}
              <input
                inputMode="decimal"
                value={text}
                onChange={(e) => {
                  setText(e.target.value)
                  setDone(null)
                }}
                placeholder={mode === 'percent' ? 'Ex.: 5,5' : 'Ex.: 3.600,00'}
              />
            </label>
            <label>
              A partir de
              <input type="month" value={from} onChange={(e) => setFrom(e.target.value)} />
            </label>
          </div>
          {thirteenth.length > 0 && (
            <label className="switch">
              <input type="checkbox" checked={with13} onChange={(e) => setWith13(e.target.checked)} />
              Corrigir também o 13º na mesma proporção
            </label>
          )}
          {rows.length > 0 && <AdjustPreview rows={rows} />}
          {value != null && value !== 0 && rows.length === 0 && (
            <p className="muted small">Nenhum mês lançado a partir de {monthShort(from)} para reajustar.</p>
          )}
          {done && (
            <p className="pos small" role="status">
              {done}
            </p>
          )}
          <div className="modal-foot">
            <span className="grow" />
            <button className="btn primary" disabled={rows.length === 0}>
              Aplicar reajuste
            </button>
          </div>
        </form>
      )}

      {thirteenth.map((t) => (
        <ThirteenthEditor key={t.id} series={t} actions={actions} />
      ))}
    </section>
  )
}

function AdjustPreview({ rows }: { rows: AdjustRow[] }) {
  return (
    <div className="adjust-preview">
      <small className="muted">
        Prévia: {rows.length} {rows.length === 1 ? 'mês' : 'meses'} vão mudar
      </small>
      <ul>
        {rows.map((r) => (
          <li key={r.transaction.id}>
            <span>
              {monthShort(r.transaction.date.slice(0, 7))} · {r.label}
            </span>
            <span className="muted">{fmt(r.before)}</span>
            <Icon name="right" size={14} />
            <strong>{fmt(r.after)}</strong>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** Parcelas do 13º editáveis, mais uma linha para incluir parcela nova. */
function ThirteenthEditor({ series, actions }: { series: Series; actions: SettingsActions }) {
  const parcels = series.rows
  const [month, setMonth] = useState(currentMonth())
  const [text, setText] = useState('')

  function add(e: FormEvent) {
    e.preventDefault()
    const v = parseMoney(text)
    if (v == null) return
    actions.setSeriesAmount(series, month, v)
    setText('')
  }

  return (
    <div className="thirteenth">
      <h3>{series.name}</h3>
      <ul className="list">
        {parcels.map((a) => (
          <li key={a.id}>
            <span>{monthShort(a.date.slice(0, 7))}</span>
            <Cell value={a.amount} onCommit={(v) => actions.setSeriesAmount(series, a.date.slice(0, 7), v)} />
          </li>
        ))}
        {parcels.length === 0 && <li className="muted small">Nenhuma parcela lançada.</li>}
      </ul>
      <form className="thirteenth-add" onSubmit={add}>
        <input type="month" aria-label={`Mês da nova parcela de ${series.name}`} value={month} onChange={(e) => setMonth(e.target.value)} />
        <input
          inputMode="decimal"
          aria-label={`Valor da nova parcela de ${series.name}`}
          placeholder="Valor"
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <button className="btn">Adicionar parcela</button>
      </form>
    </div>
  )
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** E-mails digitados separados por vírgula, espaço ou quebra de linha, em minúsculas e sem repetir. */
const parseEmails = (text: string) => [
  ...new Set(
    text
      .split(/[\s,;]+/)
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean),
  ),
]

/** Nome e e-mails de uma pessoa do casal; quem está logado não pode tirar o próprio e-mail. */
function PersonCard({ person, myEmail, actions }: { person: Person; myEmail: string; actions: SettingsActions }) {
  const [name, setName] = useState(person.name)
  const [emails, setEmails] = useState(person.emails.join(', '))
  const [message, setMessage] = useState<{ text: string; isError: boolean } | null>(null)
  const isMe = person.emails.some((e) => e.toLowerCase() === myEmail.toLowerCase())

  function save(e: FormEvent) {
    e.preventDefault()
    const cleanName = name.trim()
    const list = parseEmails(emails)
    const fail = (text: string) => setMessage({ text, isError: true })
    if (!cleanName) return fail('Informe o nome.')
    if (cleanName.length > 40) return fail('Use até 40 caracteres no nome.')
    const invalid = list.find((x) => !EMAIL_PATTERN.test(x))
    if (invalid) return fail(`E-mail inválido: ${invalid}`)
    if (isMe && !list.includes(myEmail.toLowerCase())) return fail(`Mantenha ${myEmail}, senão você perde o acesso.`)
    actions.updatePerson({ ...person, name: cleanName, emails: list })
    setMessage({ text: 'Salvo.', isError: false })
  }

  return (
    <section className="card">
      <h2>{isMe ? 'Você' : person.name}</h2>
      <form className="person-form" onSubmit={save} aria-label={`Dados de ${person.name}`}>
        <label>
          Nome
          <input
            value={name}
            onChange={(e) => {
              setName(e.target.value)
              setMessage(null)
            }}
            maxLength={40}
          />
        </label>
        <label>
          E-mails Google que entram no painel
          <input
            value={emails}
            onChange={(e) => {
              setEmails(e.target.value)
              setMessage(null)
            }}
            placeholder="nome@gmail.com"
          />
          <small className="muted">Separe por vírgula. Sem e-mail, a pessoa aparece no painel mas não consegue entrar.</small>
        </label>
        <button className="btn">Salvar</button>
      </form>
      {message && (
        <p className={`small ${message.isError ? 'neg' : 'muted'}`} role={message.isError ? 'alert' : 'status'}>
          {message.text}
        </p>
      )}
    </section>
  )
}

/** Para quem começou sozinho: inclui a outra pessoa e o painel passa a ser do casal. */
function AddPartnerCard({ myEmail, actions }: { myEmail: string; actions: SettingsActions }) {
  const [name, setName] = useState('')
  const [emails, setEmails] = useState('')
  const [error, setError] = useState<string | null>(null)

  function add(e: FormEvent) {
    e.preventDefault()
    const cleanName = name.trim()
    const list = parseEmails(emails)
    if (!cleanName) return setError('Informe o nome.')
    if (cleanName.length > 40) return setError('Use até 40 caracteres no nome.')
    const invalid = list.find((x) => !EMAIL_PATTERN.test(x))
    if (invalid) return setError(`E-mail inválido: ${invalid}`)
    if (list.includes(myEmail.toLowerCase())) return setError('O e-mail da outra pessoa precisa ser diferente do seu.')
    actions.addPartner(cleanName, list)
  }

  return (
    <section className="card">
      <h2>Usar em casal</h2>
      <form className="person-form" onSubmit={add} aria-label="Adicionar outra pessoa">
        <label>
          Nome da outra pessoa
          <input
            value={name}
            onChange={(e) => {
              setName(e.target.value)
              setError(null)
            }}
            maxLength={40}
          />
        </label>
        <label>
          E-mails Google que entram no painel (opcional)
          <input
            value={emails}
            onChange={(e) => {
              setEmails(e.target.value)
              setError(null)
            }}
            placeholder="nome@gmail.com"
          />
          <small className="muted">As contas da casa que já existem continuam 100% suas; ajuste a divisão na aba Casa.</small>
        </label>
        <button className="btn">Adicionar</button>
      </form>
      {error && (
        <p className="small neg" role="alert">
          {error}
        </p>
      )}
    </section>
  )
}

function CategoriesCard({ data, actions }: { data: Data; actions: SettingsActions }) {
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const exists = (n: string) => [...CATEGORIES, ...data.categories].some((c) => c.toLowerCase() === n.toLowerCase())

  function add(e: FormEvent) {
    e.preventDefault()
    const n = name.trim()
    if (!n) return
    if (n.length > 40) return setError('Use até 40 caracteres.')
    if (exists(n)) return setError(`"${n}" já existe.`)
    actions.addCategory(n)
    setName('')
    setError(null)
  }

  return (
    <section className="card">
      <h2>Categorias das movimentações</h2>
      <p className="muted small">As padrão não podem ser removidas. Remover uma sua não apaga o que já foi lançado com ela.</p>
      <ul className="chip-list">
        {CATEGORIES.map((c) => (
          <li key={c} className="chip-fixed">
            {c}
          </li>
        ))}
        {data.categories.map((c) => (
          <li key={c}>
            {c}
            <button
              aria-label={`Remover categoria ${c}`}
              onClick={() => confirm(`Remover a categoria "${c}"?`) && actions.deleteCategory(c)}
            >
              ×
            </button>
          </li>
        ))}
      </ul>
      <form className="thirteenth-add" onSubmit={add}>
        <input
          aria-label="Nova categoria"
          placeholder="Nova categoria, ex.: Viagem"
          value={name}
          onChange={(e) => {
            setName(e.target.value)
            setError(null)
          }}
        />
        <button className="btn">
          <Icon name="plus" /> Adicionar
        </button>
      </form>
      {error && (
        <p className="neg small" role="alert">
          {error}
        </p>
      )}
    </section>
  )
}

/** De quem é cada conta lida do banco e, no cartão, a qual cartão do painel as compras vão. */
function BankAccountsCard({ data, actions }: { data: Data; actions: SettingsActions }) {
  return (
    <section className="card">
      <h2>Contas do banco</h2>
      <p className="muted small">Só as contas com dono entram na sincronização. A conta corrente também atualiza o saldo de quem é dono.</p>
      <ul className="list">
        {data.bankAccounts.map((account) => {
          const cards = data.cards.filter((c) => c.person === account.person)
          return (
            <li key={account.id} className="bank-account">
              <span className="name">
                {account.name}
                <small className="tag">{account.kind === 'CREDIT' ? 'Cartão' : 'Conta'}</small>
              </span>
              <span className="bank-account-fields">
                <select
                  aria-label={`Dono de ${account.name}`}
                  value={account.person ?? ''}
                  onChange={(e) => actions.updateBankAccount({ ...account, person: e.target.value || null, card_id: null })}
                >
                  <option value="">Não importar</option>
                  {data.people.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
                {account.kind === 'CREDIT' && account.person && (
                  <select
                    aria-label={`Cartão de ${account.name}`}
                    value={account.card_id ?? ''}
                    onChange={(e) => actions.updateBankAccount({ ...account, card_id: e.target.value || null })}
                  >
                    <option value="">Sem cartão definido</option>
                    {cards.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                )}
              </span>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
