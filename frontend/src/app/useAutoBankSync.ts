// Sincroniza com o banco ao abrir o app ou voltar para ele, se os dados já estão velhos.
import { useEffect, useRef } from 'react'
import { apiAvailable } from '../infra/auth'
import type { Data } from '../domain/types'

const LAST_SYNC_KEY = 'gastos-ultima-sincronizacao'
const SYNC_INTERVAL_MS = 12 * 60 * 60_000
// depois de uma falha, espera antes de tentar de novo
const RETRY_INTERVAL_MS = 10 * 60_000

/** Hora da última sincronização neste aparelho; 0 quando ainda não houve. */
export function lastBankSync(): number {
  try {
    return Number(localStorage.getItem(LAST_SYNC_KEY) ?? 0)
  } catch {
    return 0
  }
}

export function markBankSynced(): number {
  const now = Date.now()
  try {
    localStorage.setItem(LAST_SYNC_KEY, String(now))
  } catch {
    // sem armazenamento: sincroniza de novo na próxima abertura
  }
  return now
}

export function useAutoBankSync(data: Data | null, sync: () => Promise<string>, onError: (message: string) => void) {
  const lastAttempt = useRef(0)

  useEffect(() => {
    // sem conta com dono não há o que importar
    if (!apiAvailable || !data?.bankAccounts.some((a) => a.person)) return
    const now = Date.now()
    if (now - lastBankSync() < SYNC_INTERVAL_MS || now - lastAttempt.current < RETRY_INTERVAL_MS) return
    lastAttempt.current = now
    sync().catch((e: Error) => onError(`Não foi possível sincronizar o banco: ${e.message}`))
  }, [data, sync, onError])
}
