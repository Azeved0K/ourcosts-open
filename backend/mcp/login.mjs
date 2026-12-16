// Login único do MCP: abre o Google no navegador e guarda a sessão em ~/.config/ourcosts.
import { spawn } from 'node:child_process'
import { createServer } from 'node:http'
import { LOGIN_PORT, LOGIN_REDIRECT, makeClient, SESSION_FILE } from './client.mjs'

const supabase = makeClient()

const { data, error } = await supabase.auth.signInWithOAuth({
  provider: 'google',
  options: { redirectTo: LOGIN_REDIRECT, skipBrowserRedirect: true, queryParams: { prompt: 'select_account' } },
})
if (error) {
  console.error('Não foi possível iniciar o login:', error.message)
  process.exit(1)
}

const page = (title, text) =>
  `<!doctype html><meta charset="utf-8"><title>${title}</title>` +
  `<body style="font-family:system-ui;display:grid;place-items:center;height:100vh;margin:0">` +
  `<div style="text-align:center"><h1>${title}</h1><p>${text}</p></div></body>`

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', LOGIN_REDIRECT)
  if (url.pathname !== '/callback') return res.writeHead(404).end()
  const code = url.searchParams.get('code')
  const result = code
    ? await supabase.auth.exchangeCodeForSession(code)
    : { error: { message: url.searchParams.get('error_description') ?? 'sem código' } }
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
  // a página mostra só texto fixo: o detalhe do erro vem da URL e fica apenas no terminal
  if (result.error) {
    res.end(page('Login falhou', 'Veja o motivo no terminal e tente de novo.'))
    console.error('Login falhou:', result.error.message)
    process.exitCode = 1
  } else {
    res.end(page('Pronto!', 'O OurCosts já está ligado ao Claude. Pode fechar esta aba.'))
    console.log(`Login feito como ${result.data.user.email}. Sessão salva em ${SESSION_FILE}`)
  }
  server.close()
})

server.listen(LOGIN_PORT, '127.0.0.1', () => {
  console.log('Abrindo o navegador para entrar com o Google...')
  console.log(`Se não abrir, acesse: ${data.url}`)
  spawn('xdg-open', [data.url], { stdio: 'ignore', detached: true })
    .on('error', () => {})
    .unref()
})
