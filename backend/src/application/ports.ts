// Contratos que a infra implementa. Os casos de uso dependem só destas interfaces.
import type { Data } from '../domain/entities.js'
import type { BankFeed, BankFeedQuery } from '../domain/bank/feed.js'
import type { Op } from './ops.js'
import type { ChatCompletion } from './chat.js'
import type { Conversation, StoredMessage } from './conversations.js'

export type Access = 'allowed' | 'unauthenticated' | 'forbidden' | 'unavailable'

export interface MembershipChecker {
  /** Se o token é válido e de alguém da tabela people. */
  check(token: string): Promise<Access>
}

export interface DataStore {
  load(): Promise<Data>
  apply(ops: Op[]): Promise<void>
}

export interface CoupleStore {
  isReady(): Promise<boolean>
  setup(myName: string, partnerName: string | null, partnerEmail: string | null): Promise<void>
}

export interface ConversationStore {
  list(limit: number): Promise<Conversation[]>
  messages(conversationId: string): Promise<StoredMessage[]>
  save(conversation: Conversation, messages: StoredMessage[]): Promise<void>
  remove(conversationId: string): Promise<void>
}

export interface BankProvider {
  fetchFeed(query: BankFeedQuery): Promise<BankFeed>
}

export interface ChatModel {
  /** Devolve o stream SSE da resposta do modelo. */
  stream(completion: ChatCompletion): Promise<ReadableStream<Uint8Array>>
}

export interface Transcriber {
  transcribe(audio: ArrayBuffer, mimeType: string, extension: string): Promise<string>
}
