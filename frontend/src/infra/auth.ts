// Login e sessão pelo Supabase Auth. Os dados não passam por aqui: o app fala com o backend em /api.
import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

/** Em desenvolvimento o app usa só o navegador, para teste local nunca gravar no banco de produção; VITE_USE_REMOTE_DB=true liga o banco. */
const useRemote = !!url && !!key && (!import.meta.env.DEV || import.meta.env.VITE_USE_REMOTE_DB === 'true')

export const isDemo = !useRemote

/** Cliente só para login, sessão e saída. */
export const authClient = useRemote ? createClient(url!, key!) : null

/** As funções de /api (assistente, banco) rodam no modo local do desenvolvimento (a função de dev dispensa o login); em produção exigem o Supabase. */
export const apiAvailable = !isDemo || import.meta.env.DEV

/** Token para chamar /api; no modo local de desenvolvimento não há login e a função de dev aceita este valor. */
export async function apiToken(): Promise<string | null> {
  if (!authClient) return import.meta.env.DEV ? 'dev-local' : null
  const { data } = await authClient.auth.getSession()
  return data.session?.access_token ?? null
}
