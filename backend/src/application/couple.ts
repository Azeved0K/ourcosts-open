// Primeiro acesso: quem entrou vira p1; com nome da outra pessoa, ela vira p2.
import { z } from 'zod'
import type { CoupleStore } from './ports.js'
import { parseOrThrow } from './validation.js'

const setupSchema = z.object({
  myName: z.string().trim().min(1).max(40),
  partnerName: z.string().trim().max(40).default(''),
  partnerEmail: z.union([z.literal(''), z.email().max(254)]).default(''),
})

export function isCoupleReady(store: CoupleStore): Promise<boolean> {
  return store.isReady()
}

export async function setupCouple(store: CoupleStore, body: unknown): Promise<void> {
  const input = parseOrThrow(setupSchema, body)
  const partnerEmail = input.partnerEmail.trim().toLowerCase()
  await store.setup(input.myName, input.partnerName || null, partnerEmail || null)
}
