// Conversas do assistente guardadas no banco.
import { z } from 'zod'
import type { ConversationStore } from './ports.js'
import { parseOrThrow } from './validation.js'

const LIST_LIMIT = 50
const MAX_MESSAGES = 200
// o lançamento proposto é pequeno; o teto evita guardar qualquer JSON grande
const MAX_PROPOSAL_CHARS = 4_000

const conversationSchema = z.object({
  id: z.guid(),
  title: z.string().trim().min(1).max(80),
  updated_at: z.string().max(40),
  created_by: z.string().max(254).nullable().optional(),
})

const messageSchema = z.object({
  id: z.guid(),
  role: z.enum(['user', 'assistant']),
  content: z.string().max(8000),
  createdAt: z.string().max(40),
  proposal: z
    .record(z.string(), z.unknown())
    .nullable()
    .optional()
    .refine((p) => p == null || JSON.stringify(p).length <= MAX_PROPOSAL_CHARS),
})

const saveSchema = z.object({ conversation: conversationSchema, messages: z.array(messageSchema).max(MAX_MESSAGES) })
const idSchema = z.guid()

export type Conversation = z.infer<typeof conversationSchema>
export type StoredMessage = z.infer<typeof messageSchema>

export function listConversations(store: ConversationStore): Promise<Conversation[]> {
  return store.list(LIST_LIMIT)
}

export function loadMessages(store: ConversationStore, conversationId: unknown): Promise<StoredMessage[]> {
  return store.messages(parseOrThrow(idSchema, conversationId))
}

export async function saveConversation(store: ConversationStore, body: unknown): Promise<void> {
  const { conversation, messages } = parseOrThrow(saveSchema, body)
  await store.save(conversation, messages)
}

export async function deleteConversation(store: ConversationStore, conversationId: unknown): Promise<void> {
  await store.remove(parseOrThrow(idSchema, conversationId))
}
