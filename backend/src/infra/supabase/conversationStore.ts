// Conversas do assistente nas tabelas chat_conversations e chat_messages.
import type { ConversationStore } from '../../application/ports.js'
import type { Conversation, StoredMessage } from '../../application/conversations.js'
import { check, lazyUserClient } from './client.js'

interface MessageRow {
  id: string
  role: 'user' | 'assistant'
  content: string
  proposal: Record<string, unknown> | null
  created_at: string
}

export function supabaseConversationStore(token: string): ConversationStore {
  const db = lazyUserClient(token)
  return {
    async list(limit) {
      const rows = check(
        await db()
          .from('chat_conversations')
          .select('id,title,updated_at,created_by')
          .order('updated_at', { ascending: false })
          .limit(limit),
      )
      return rows as Conversation[]
    },
    async messages(conversationId) {
      const rows = check(
        await db()
          .from('chat_messages')
          .select('id,role,content,proposal,created_at')
          .eq('conversation_id', conversationId)
          .order('created_at'),
      ) as MessageRow[]
      return rows.map((row): StoredMessage => ({
        id: row.id,
        role: row.role,
        content: row.content,
        createdAt: row.created_at,
        ...(row.proposal ? { proposal: row.proposal } : {}),
      }))
    },
    async save(conversation, messages) {
      const { id, title, updated_at } = conversation
      check(await db().from('chat_conversations').upsert({ id, title, updated_at }))
      if (messages.length === 0) return
      const rows = messages.map((m) => ({
        id: m.id,
        conversation_id: id,
        role: m.role,
        content: m.content,
        proposal: m.proposal ?? null,
        created_at: m.createdAt,
      }))
      check(await db().from('chat_messages').upsert(rows))
    },
    async remove(conversationId) {
      check(await db().from('chat_conversations').delete().eq('id', conversationId))
    },
  }
}
