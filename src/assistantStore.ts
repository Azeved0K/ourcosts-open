// Conversas do assistente no Supabase (tabelas chat_conversations e chat_messages). Sem Supabase (modo demonstração) nada é salvo.
import { supabase } from './db'
import type { ChatMessage, ProposalState } from './useAssistant'

export interface Conversation {
  id: string
  title: string
  updated_at: string
  /** e-mail de quem abriu a conversa; o banco preenche ao criar */
  created_by?: string | null
}

interface MessageRow {
  id: string
  role: 'user' | 'assistant'
  content: string
  proposal: ProposalState | null
  created_at: string
}

const LIST_LIMIT = 50

export async function listConversations(): Promise<Conversation[]> {
  if (!supabase) return []
  const { data, error } = await supabase
    .from('chat_conversations')
    .select('id,title,updated_at,created_by')
    .order('updated_at', { ascending: false })
    .limit(LIST_LIMIT)
  if (error) throw new Error(error.message)
  return data
}

export async function loadMessages(conversationId: string): Promise<ChatMessage[]> {
  if (!supabase) return []
  const { data, error } = await supabase
    .from('chat_messages')
    .select('id,role,content,proposal,created_at')
    .eq('conversation_id', conversationId)
    .order('created_at')
  if (error) throw new Error(error.message)
  return (data as MessageRow[]).map((row) => ({
    id: row.id,
    role: row.role,
    content: row.content,
    createdAt: row.created_at,
    ...(row.proposal ? { proposal: row.proposal } : {}),
  }))
}

export async function saveMessages(conversation: Conversation, messages: ChatMessage[]): Promise<void> {
  if (!supabase) return
  const { id, title, updated_at } = conversation
  const saved = await supabase.from('chat_conversations').upsert({ id, title, updated_at })
  if (saved.error) throw new Error(saved.error.message)
  const rows = messages.map((m) => ({
    id: m.id,
    conversation_id: conversation.id,
    role: m.role,
    content: m.content,
    proposal: m.proposal ?? null,
    created_at: m.createdAt,
  }))
  const inserted = await supabase.from('chat_messages').upsert(rows)
  if (inserted.error) throw new Error(inserted.error.message)
}

export async function deleteConversation(id: string): Promise<void> {
  if (!supabase) return
  const { error } = await supabase.from('chat_conversations').delete().eq('id', id)
  if (error) throw new Error(error.message)
}
