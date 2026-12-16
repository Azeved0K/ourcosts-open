// Casos de uso dos dados do painel.
import type { Data } from '../domain/entities.js'
import { opsRequestSchema } from './ops.js'
import type { DataStore } from './ports.js'
import { parseOrThrow } from './validation.js'

export function loadData(store: DataStore): Promise<Data> {
  return store.load()
}

export async function applyChanges(store: DataStore, body: unknown): Promise<void> {
  const { ops } = parseOrThrow(opsRequestSchema, body)
  await store.apply(ops)
}
