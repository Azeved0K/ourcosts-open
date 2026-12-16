// Conversas do assistente, guardadas pelo backend (/api/conversations). Sem login (modo demonstração) nada é salvo.
import type { ChatMessage } from '../features/assistant/useAssistant'
import { isDemo } from './auth'
import { apiGet, apiSend } from './http'

export interface Conversation {
  id: string
  title: string
  updated_at: string
  /** e-mail de quem abriu a conversa; o banco preenche ao criar */
  created_by?: string | null
}

export async function listConversations(): Promise<Conversation[]> {
  if (isDemo) return []
  return apiGet<Conversation[]>('/api/conversations')
}

export async function loadMessages(conversationId: string): Promise<ChatMessage[]> {
  if (isDemo) return []
  return apiGet<ChatMessage[]>(`/api/conversations?id=${encodeURIComponent(conversationId)}`)
}

export async function saveMessages(conversation: Conversation, messages: ChatMessage[]): Promise<void> {
  if (isDemo) return
  const { id, title, updated_at } = conversation
  await apiSend('/api/conversations', 'PUT', { conversation: { id, title, updated_at }, messages })
}

export async function deleteConversation(id: string): Promise<void> {
  if (isDemo) return
  await apiSend(`/api/conversations?id=${encodeURIComponent(id)}`, 'DELETE')
}
