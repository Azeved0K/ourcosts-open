// Cliente do Supabase em nome de quem chamou: usa o token da pessoa, então as regras do banco (RLS) continuam valendo.
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { AppError, unavailable } from '../../application/errors.js'
import { supabaseConfig } from '../config.js'

export function userClient(token: string): SupabaseClient {
  const config = supabaseConfig()
  if (!config) throw unavailable('O banco de dados ainda não foi configurado.')
  return createClient(config.url, config.anonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
}

/** Cria o cliente só no primeiro uso: a validação do pedido roda antes de qualquer conexão. */
export function lazyUserClient(token: string): () => SupabaseClient {
  let client: SupabaseClient | null = null
  return () => (client ??= userClient(token))
}

interface DbError {
  code?: string
  message: string
}

/** Erro do banco vira status; a mensagem do Postgres fica só no log (pode trazer valores dos dados). */
function toAppError(error: DbError): AppError {
  console.error(`Supabase recusou a operação: código ${error.code ?? 'desconhecido'}`)
  if (error.code === 'PGRST301' || error.code === 'PGRST303') return new AppError(401, 'Sua sessão expirou. Entre de novo.')
  if (error.code === '42501') return new AppError(403, 'Você não tem acesso a estes dados.')
  if (error.code === '23505') return new AppError(409, 'Este registro já existe.')
  if (error.code === '23503') return new AppError(409, 'Este registro depende de outro que não existe mais.')
  if (error.code === '23514' || error.code === '22P02' || error.code === '22003') return new AppError(400, 'Dados inválidos.')
  return new AppError(502, 'O banco de dados não respondeu. Tente de novo.')
}

export function check<T>(result: { data: T; error: DbError | null }): T {
  if (result.error) throw toAppError(result.error)
  return result.data
}
