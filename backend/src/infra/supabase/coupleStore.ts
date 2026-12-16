// Cadastro do casal pelas funções do banco: quem ainda não é membro não enxerga a tabela people.
import type { CoupleStore } from '../../application/ports.js'
import { check, lazyUserClient } from './client.js'

export function supabaseCoupleStore(token: string): CoupleStore {
  const db = lazyUserClient(token)
  return {
    async isReady() {
      return check(await db().rpc('couple_ready')) === true
    },
    async setup(myName, partnerName, partnerEmail) {
      check(await db().rpc('setup_couple', { my_name: myName, partner_name: partnerName, partner_email: partnerEmail }))
    },
  }
}
