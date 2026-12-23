// Contas do banco (Ajustes): o dono de cada conta e, no cartão, para qual cartão do painel as compras vão.
import Icon from '../../shared/icons'
import type { BankAccount, Data } from '../../domain/types'
import type { SettingsActions } from './Settings'

type AccountKind = BankAccount['kind']

const GROUP_TITLES: Record<AccountKind, string> = { BANK: 'Contas', CREDIT: 'Cartões' }

function describeAccount(account: BankAccount, ownerName: string | undefined): string {
  const isSavings = account.subtype === 'SAVINGS_ACCOUNT'
  const type = account.kind === 'CREDIT' ? 'Cartão de crédito' : isSavings ? 'Poupança' : 'Conta corrente'
  if (!ownerName) return `${type} · fora da sincronização`
  if (account.kind === 'CREDIT' || isSavings) return type
  return `${type} · atualiza o saldo de ${ownerName}`
}

export default function BankAccountsCard({ data, actions }: { data: Data; actions: SettingsActions }) {
  const owners = [...data.people.map((p) => ({ id: p.id as string | null, name: p.name })), { id: null, name: 'Nenhum' }]

  function setOwner(account: BankAccount, person: string | null) {
    // tocar no dono atual não pode apagar o cartão escolhido
    if (account.person !== person) actions.updateBankAccount({ ...account, person, card_id: null })
  }

  function accountRow(account: BankAccount) {
    const owner = data.people.find((p) => p.id === account.person)
    const cards = data.cards.filter((c) => c.person === account.person)
    const isMissingCard = !account.card_id
    return (
      <li key={account.id} className={`bank-row ${owner ? '' : 'is-off'}`}>
        <div className="bank-id">
          <span className="bank-icon" aria-hidden="true">
            <Icon name={account.kind === 'CREDIT' ? 'card' : 'bank'} size={18} />
          </span>
          <span className="bank-text">
            <span className="bank-name" title={account.name}>
              {account.name}
            </span>
            <small className="muted">{describeAccount(account, owner?.name)}</small>
          </span>
        </div>
        <div className="owner-switch" role="group" aria-label={`Dono de ${account.name}`}>
          {owners.map((o) => (
            <button key={o.name} type="button" aria-pressed={account.person === o.id} onClick={() => setOwner(account, o.id)}>
              {o.name}
            </button>
          ))}
        </div>
        {account.kind === 'CREDIT' && owner && (
          <label className="bank-card-field">
            <span className="muted small">Compras vão para o cartão</span>
            <select
              className={isMissingCard ? 'is-missing' : ''}
              aria-label={`Cartão de ${account.name}`}
              value={account.card_id ?? ''}
              onChange={(e) => actions.updateBankAccount({ ...account, card_id: e.target.value || null })}
            >
              <option value="">Escolher cartão</option>
              {cards.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            {isMissingCard && <span className="bank-warning">Sem cartão, as compras não entram na fatura.</span>}
          </label>
        )}
      </li>
    )
  }

  return (
    <section className="card bank-accounts">
      <h2>Contas do banco</h2>
      <p className="muted small">Escolha de quem é cada conta. Conta sem dono fica fora da sincronização.</p>
      {(['BANK', 'CREDIT'] as const).map((kind) => {
        const accounts = data.bankAccounts.filter((a) => a.kind === kind)
        if (accounts.length === 0) return null
        return (
          <div key={kind} className="bank-group">
            <div className="bank-head">
              <h3>
                {GROUP_TITLES[kind]} <small className="muted">{accounts.length}</small>
              </h3>
              <span aria-hidden="true">Dono</span>
              {kind === 'CREDIT' && <span aria-hidden="true">Cartão no app</span>}
            </div>
            <ul>{accounts.map(accountRow)}</ul>
          </div>
        )
      })}
    </section>
  )
}
