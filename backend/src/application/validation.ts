// Validação comum aos casos de uso: o erro diz só o caminho do campo, nunca o valor recebido.
import type { z } from 'zod'
import { invalid } from './errors.js'

export function parseOrThrow<T extends z.ZodType>(schema: T, input: unknown): z.infer<T> {
  const result = schema.safeParse(input)
  if (result.success) return result.data
  const path = result.error.issues[0]?.path.join('.')
  throw invalid(path ? `Dados inválidos em ${path}.` : 'Dados inválidos.')
}
