import { useState, type FormEvent, type ReactNode } from 'react'
import { authClient } from '../../infra/auth'
import { LogoMark, Wordmark } from '../../shared/Logo'

/** Logo oficial do Google (as quatro cores), exigido nas diretrizes do botão. */
function GoogleLogo() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
      <path
        fill="#FFC107"
        d="M43.6 20.1H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.6-.4-3.9z"
      />
      <path
        fill="#FF3D00"
        d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"
      />
      <path
        fill="#4CAF50"
        d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"
      />
      <path fill="#1976D2" d="M43.6 20.1H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.6-.4-3.9z" />
    </svg>
  )
}

export default function Login({ themeToggle }: { themeToggle: ReactNode }) {
  const [email, setEmail] = useState('')
  const [status, setStatus] = useState<'idle' | 'sending' | 'sent' | 'redirecting'>('idle')
  const [showEmail, setShowEmail] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function google() {
    if (!authClient) return
    setStatus('redirecting')
    setError(null)
    const { error } = await authClient.auth.signInWithOAuth({
      provider: 'google',
      // volta para a página atual (localhost em dev, vercel em produção)
      options: { redirectTo: window.location.origin, queryParams: { prompt: 'select_account' } },
    })
    if (error) {
      setError(error.message)
      setStatus('idle')
    }
  }

  async function sendLink(e: FormEvent) {
    e.preventDefault()
    if (!authClient) return
    setStatus('sending')
    setError(null)
    const { error } = await authClient.auth.signInWithOtp({
      email: email.trim(),
      options: { emailRedirectTo: window.location.origin },
    })
    if (error) {
      setError(error.message)
      setStatus('idle')
    } else {
      setStatus('sent')
    }
  }

  return (
    <div className="center">
      <div className="login-theme">{themeToggle}</div>
      <div className="card login">
        <h1 className="lockup">
          <LogoMark size={56} />
          <span>
            <Wordmark />
            <small>Finanças em casal</small>
          </span>
        </h1>
        {status === 'sent' ? (
          <p>
            Enviamos um link de acesso para <strong>{email}</strong>. Abra o e-mail neste aparelho e clique no link para entrar.
          </p>
        ) : (
          <>
            <p className="muted">Entre com a sua conta Google.</p>
            <button className="btn google" onClick={google} disabled={status === 'redirecting'}>
              <GoogleLogo /> {status === 'redirecting' ? 'Abrindo o Google…' : 'Entrar com Google'}
            </button>
            {error && (
              <p className="neg" role="alert">
                {error}
              </p>
            )}

            {showEmail ? (
              <form className="login-email" onSubmit={sendLink}>
                <label>
                  E-mail
                  <input
                    type="email"
                    required
                    autoFocus
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="voce@exemplo.com"
                  />
                </label>
                <button className="btn" disabled={status === 'sending'}>
                  {status === 'sending' ? 'Enviando…' : 'Enviar link de acesso'}
                </button>
              </form>
            ) : (
              <button className="btn ghost" onClick={() => setShowEmail(true)}>
                Entrar com link por e-mail
              </button>
            )}
          </>
        )}
        <p className="legal">
          <a href="/privacidade.html">Privacidade</a> · <a href="/termos.html">Termos</a>
        </p>
      </div>
    </div>
  )
}
