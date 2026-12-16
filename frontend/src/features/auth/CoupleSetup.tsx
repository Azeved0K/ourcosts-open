import { useState, type FormEvent, type ReactNode } from 'react'
import { LogoMark, Wordmark } from '../../shared/Logo'

export interface CoupleDraft {
  myName: string
  partnerName: string
  partnerEmail: string
}

const NAME_MAX_CHARS = 40
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** Valida o cadastro; devolve a mensagem do primeiro erro ou null. */
export function coupleDraftError(draft: CoupleDraft, myEmail: string): string | null {
  const myName = draft.myName.trim()
  const partnerName = draft.partnerName.trim()
  const partnerEmail = draft.partnerEmail.trim().toLowerCase()
  if (!myName) return 'Informe o seu nome.'
  if (!partnerName && partnerEmail) return 'Informe o nome da outra pessoa ou apague o e-mail.'
  if (myName.length > NAME_MAX_CHARS || partnerName.length > NAME_MAX_CHARS) return `Os nomes têm no máximo ${NAME_MAX_CHARS} letras.`
  if (partnerEmail && !EMAIL_PATTERN.test(partnerEmail)) return 'E-mail inválido. Exemplo: ana@gmail.com'
  if (partnerEmail && partnerEmail === myEmail.toLowerCase()) return 'O e-mail da outra pessoa precisa ser diferente do seu.'
  return null
}

/** Primeiro acesso: quem entrou cadastra o próprio nome e, se usar em casal, o da outra pessoa. */
export default function CoupleSetup({
  myEmail,
  suggestedName,
  themeToggle,
  onSave,
  onSignOut,
}: {
  myEmail: string
  suggestedName: string
  themeToggle: ReactNode
  onSave: (draft: CoupleDraft) => Promise<void>
  onSignOut?: () => void
}) {
  const [draft, setDraft] = useState<CoupleDraft>({ myName: suggestedName, partnerName: '', partnerEmail: '' })
  const [error, setError] = useState<string | null>(null)
  const [isSaving, setIsSaving] = useState(false)
  const field = (key: keyof CoupleDraft) => (value: string) => setDraft((d) => ({ ...d, [key]: value }))

  async function submit(e: FormEvent) {
    e.preventDefault()
    const problem = coupleDraftError(draft, myEmail)
    if (problem) return setError(problem)
    setError(null)
    setIsSaving(true)
    try {
      await onSave(draft)
    } catch (err) {
      setError((err as Error).message)
      setIsSaving(false)
    }
  }

  return (
    <div className="center">
      <div className="login-theme">{themeToggle}</div>
      <form className="card login couple-setup" onSubmit={submit} aria-label="Cadastro do casal" noValidate>
        <h1 className="lockup">
          <LogoMark size={56} />
          <span>
            <Wordmark />
            <small>Finanças pessoais ou em casal</small>
          </span>
        </h1>
        <p className="muted">
          Antes de começar, diga quem usa o painel. Se for só você, deixe a outra pessoa em branco. Dá para mudar depois em Ajustes.
        </p>
        <label>
          Seu nome
          <input
            value={draft.myName}
            onChange={(e) => field('myName')(e.target.value)}
            placeholder="Ex.: Bruno"
            maxLength={NAME_MAX_CHARS}
            autoFocus
          />
        </label>
        <label>
          Nome da outra pessoa (opcional)
          <input
            value={draft.partnerName}
            onChange={(e) => field('partnerName')(e.target.value)}
            placeholder="Ex.: Ana"
            maxLength={NAME_MAX_CHARS}
          />
        </label>
        <label>
          E-mail Google da outra pessoa (opcional)
          <input
            type="email"
            value={draft.partnerEmail}
            onChange={(e) => field('partnerEmail')(e.target.value)}
            placeholder="ana@gmail.com"
            autoComplete="off"
          />
          <small className="muted">Com o e-mail, a outra pessoa também entra e vê o mesmo painel.</small>
        </label>
        {error && (
          <p className="neg" role="alert">
            {error}
          </p>
        )}
        <button className="btn primary" disabled={isSaving}>
          {isSaving ? 'Salvando…' : 'Começar'}
        </button>
        {onSignOut && (
          <button type="button" className="btn ghost" onClick={onSignOut}>
            Entrar com outra conta
          </button>
        )}
      </form>
    </div>
  )
}
