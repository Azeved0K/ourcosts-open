// Busca no backend o que o banco tem desde a última sincronização.
import { feedUrl, type BankFeed } from '../domain/bankImport'
import type { Data } from '../domain/types'
import { apiGet } from './http'

export function fetchBankFeed(data: Data): Promise<BankFeed> {
  return apiGet<BankFeed>(feedUrl(data))
}
