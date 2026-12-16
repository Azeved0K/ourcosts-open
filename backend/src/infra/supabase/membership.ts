// Quem é do casal: a política do banco só devolve linhas de people a membros.
import type { Access, MembershipChecker } from '../../application/ports.js'
import { supabaseConfig } from '../config.js'

const TIMEOUT_MS = 8_000

export const supabaseMembership: MembershipChecker = {
  async check(token) {
    const config = supabaseConfig()
    if (!config) return 'unavailable'
    try {
      const response = await fetch(`${config.url}/rest/v1/people?select=id&limit=1`, {
        headers: { apikey: config.anonKey, Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      })
      if (response.status === 401) return 'unauthenticated'
      if (!response.ok) return 'unavailable'
      const rows: unknown = await response.json()
      return (Array.isArray(rows) && rows.length > 0 ? 'allowed' : 'forbidden') satisfies Access
    } catch {
      return 'unavailable'
    }
  },
}
