import { useCallback, useEffect, useRef, useState } from 'react'
import { today } from '../../domain/assistantContext'
import { deleteConversation, listConversations, loadMessages, saveMessages, type Conversation } from '../../infra/conversations'
import type { Attachment } from '../../infra/attachments'
import { apiAvailable, apiToken } from '../../infra/auth'
import { METHODS, money } from '../../domain/lib'
import type { Method } from '../../domain/types'

const MAX_HISTORY = 20
const MAX_MESSAGE_CHARS = 4_000
const MAX_ATTACHED_TEXT_CHARS = 11_000
const MAX_TITLE_CHARS = 80
// nota fiscal: título e a lista de itens cabem na descrição da movimentação
const MAX_DESCRIPTION_CHARS = 300
const GENERIC_ERROR = 'Não foi possível falar com o assistente.'
const EMPTY_REPLY_ERROR = 'O modelo não chegou a responder. Tente de novo ou escolha outro modelo.'
const SAVE_ERROR = 'Não foi possível salvar a conversa.'
const REGISTER_TOOL = 'registrar_movimentacao'
const BALANCE_TOOL = 'atualizar_saldo'
const PROPOSAL_METHODS: Method[] = ['debito', 'pix', 'dinheiro', 'vale']

/** Lançamento que o modelo propõe; só vai para o painel depois que a pessoa confirma. */
export interface MovementProposal {
  description: string
  amount: number
  direction: 'out' | 'in'
  method: Method
  category: string
  date: string
}

export type ProposalStatus = 'pending' | 'saved' | 'dismissed'

export const BALANCE_TARGETS = ['conta', 'vr', 'flexivel'] as const
export type BalanceTarget = (typeof BALANCE_TARGETS)[number]

/** Como o saldo aparece em frase ("saldo do VR") e em rótulo. */
const BALANCE_OF: Record<BalanceTarget, string> = { conta: 'da conta', vr: 'do VR', flexivel: 'do Flexível' }
export const BALANCE_NAME: Record<BalanceTarget, string> = { conta: 'Conta', vr: 'VR', flexivel: 'Flexível' }

/** Saldo atual que o modelo propõe gravar: da conta, do VR ou do Flexível. */
export interface BalanceProposal {
  target: BalanceTarget
  amount: number
}

export type ProposalState =
  | { kind?: 'movement'; draft: MovementProposal; status: ProposalStatus }
  | { kind: 'balance'; draft: BalanceProposal; status: ProposalStatus }

export interface ChatMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  createdAt: string
  proposal?: ProposalState
}

interface ToolCallDelta {
  index?: number
  function?: { name?: string; arguments?: string }
}

interface StreamChunk {
  choices?: { delta?: { content?: string | null; tool_calls?: ToolCallDelta[] } }[]
}

interface ToolCall {
  name: string
  args: string
}

interface ModelsBody {
  models?: string[]
}

interface ErrorBody {
  error?: { message?: string }
}

/** Esconde o que o modelo manda além da resposta: o pensamento entre <think> e as marcas internas <｜DSML｜...> do DeepSeek. */
export function stripThinking(text: string): string {
  return text
    .replace(/<think>[\s\S]*?<\/think>/g, '')
    .replace(/<think>[\s\S]*$/, '')
    .replace(/<\/?｜[^>]*>/g, '')
    .replace(/<\/?｜[^>]*$/, '')
    .trim()
}

/** Lê os argumentos da ferramenta; valor fora do esperado vira o padrão ou invalida o pedido. */
export function parseProposal(raw: string, categories: string[]): MovementProposal | null {
  let value: unknown
  try {
    value = JSON.parse(raw)
  } catch {
    return null
  }
  if (typeof value !== 'object' || value === null) return null

  const fields = value as Record<string, unknown>
  const description = typeof fields.description === 'string' ? fields.description.trim().slice(0, MAX_DESCRIPTION_CHARS) : ''
  const amount = Math.round(Number(fields.amount) * 100) / 100
  if (!description || !Number.isFinite(amount) || amount <= 0) return null

  const method = PROPOSAL_METHODS.find((m) => m === fields.method) ?? 'debito'
  const category = categories.find((c) => c === fields.category) ?? 'Outros'
  const date =
    typeof fields.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(fields.date) && !Number.isNaN(Date.parse(fields.date))
      ? fields.date
      : today()

  return { description, amount, direction: fields.direction === 'in' ? 'in' : 'out', method, category, date }
}

/** Lê os argumentos da proposta de saldo; sem valor numérico o pedido é inválido. */
export function parseBalanceProposal(raw: string): BalanceProposal | null {
  let value: unknown
  try {
    value = JSON.parse(raw)
  } catch {
    return null
  }
  if (typeof value !== 'object' || value === null) return null
  const fields = value as Record<string, unknown>
  const amount = Math.round(Number(fields.amount) * 100) / 100
  if (!Number.isFinite(amount)) return null
  return { target: BALANCE_TARGETS.find((t) => t === fields.target) ?? 'conta', amount }
}

async function readError(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as ErrorBody
    return body.error?.message ?? GENERIC_ERROR
  } catch {
    return GENERIC_ERROR
  }
}

async function fetchModels(token: string): Promise<string[]> {
  const response = await fetch('/api/chat', { headers: { Authorization: `Bearer ${token}` } })
  if (!response.ok) throw new Error(await readError(response))
  return ((await response.json()) as ModelsBody).models ?? []
}

/** Lê a resposta em partes (SSE do formato OpenAI): entrega o texto aos poucos e devolve os pedidos de ferramenta. */
async function readStream(body: ReadableStream<Uint8Array>, onText: (text: string) => void): Promise<ToolCall[]> {
  const reader = body.getReader()
  const decoder = new TextDecoder()
  const calls = new Map<number, ToolCall>()
  let buffer = ''

  const handle = (payload: string) => {
    const delta = (JSON.parse(payload) as StreamChunk).choices?.[0]?.delta
    if (delta?.content) onText(delta.content)
    for (const part of delta?.tool_calls ?? []) {
      const call = calls.get(part.index ?? 0) ?? { name: '', args: '' }
      calls.set(part.index ?? 0, { name: call.name + (part.function?.name ?? ''), args: call.args + (part.function?.arguments ?? '') })
    }
  }

  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    const lines = buffer.split('\n')
    buffer = lines.pop() ?? ''

    for (const line of lines) {
      const trimmed = line.trim()
      if (!trimmed.startsWith('data:')) continue
      const payload = trimmed.slice(5).trim()
      if (payload === '[DONE]') return [...calls.values()]
      try {
        handle(payload)
      } catch {
        // pedaço incompleto ou aviso do servidor: segue para o próximo
      }
    }
  }
  return [...calls.values()]
}

/** O que o modelo lê de uma mensagem: o texto, ou um resumo do lançamento que ele propôs. */
function textForModel(message: ChatMessage): string {
  const text = stripThinking(message.content)
  if (text || !message.proposal) return text
  const { status } = message.proposal
  const state = status === 'saved' ? 'confirmado' : status === 'dismissed' ? 'descartado' : 'aguardando confirmação'
  if (message.proposal.kind === 'balance') {
    const { target, amount } = message.proposal.draft
    return `Propus atualizar o saldo ${BALANCE_OF[target]} para ${money(amount)} (${state}).`
  }
  const { draft } = message.proposal
  return `Propus registrar "${draft.description}" de ${money(draft.amount)} (${state}).`
}

/** Mensagem do assistente depois que a pessoa confirma o saldo. */
function savedBalanceNote({ target, amount }: BalanceProposal): string {
  return `Atualizei o saldo ${BALANCE_OF[target]} para ${money(amount)}.`
}

/** Mensagem do assistente depois que a pessoa confirma o lançamento. */
function savedNote({ description, amount, direction, method, category, date }: MovementProposal): string {
  const kind = direction === 'in' ? 'entrada' : 'saída'
  const label = METHODS.find((m) => m.id === method)?.label ?? method
  return `Registrei "${description}" como ${kind} de ${money(amount)} (${label}, ${category}) em ${date.split('-').reverse().join('/')}. Ela já aparece em Movimentações.`
}

/** Conversa com o assistente. Mora no App para a conversa (e a resposta em andamento) sobreviver à troca de aba. */
export function useAssistant(isActive: boolean) {
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [conversations, setConversations] = useState<Conversation[]>([])
  const [conversationId, setConversationId] = useState<string | null>(null)
  const [isStreaming, setIsStreaming] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [models, setModels] = useState<string[]>([])
  const [model, setModel] = useState('')
  const history = useRef<ChatMessage[]>([])
  const activeId = useRef<string | null>(null)
  const controller = useRef<AbortController | null>(null)

  const update = useCallback((next: ChatMessage[]) => {
    history.current = next
    setMessages(next)
  }, [])

  const open = useCallback((id: string | null) => {
    activeId.current = id
    setConversationId(id)
  }, [])

  const fail = useCallback((e: unknown, fallback: string) => {
    setError(e instanceof Error && e.message ? e.message : fallback)
  }, [])

  const refreshConversations = useCallback(() => {
    listConversations()
      .then(setConversations)
      .catch((e: unknown) => fail(e, SAVE_ERROR))
  }, [fail])

  const hasLoaded = useRef(false)

  // carrega modelos e conversas só na primeira vez que a aba abre
  useEffect(() => {
    if (!isActive || !apiAvailable || hasLoaded.current) return
    hasLoaded.current = true
    refreshConversations()
    apiToken()
      .then((token) => (token ? fetchModels(token) : []))
      .then((list) => {
        setModels(list)
        setModel((current) => (list.includes(current) ? current : (list[0] ?? '')))
      })
      .catch((e: unknown) => fail(e, GENERIC_ERROR))
  }, [isActive, fail, refreshConversations])

  /** Grava as mensagens na conversa aberta (título = primeira pergunta). */
  const persist = useCallback(
    (saved: ChatMessage[]) => {
      const id = activeId.current
      const first = history.current.find((m) => m.role === 'user')
      if (!id || !first) return Promise.resolve()
      const conversation: Conversation = { id, title: first.content.slice(0, MAX_TITLE_CHARS), updated_at: new Date().toISOString() }
      return saveMessages(conversation, saved)
        .then(refreshConversations)
        .catch((e: unknown) => fail(e, SAVE_ERROR))
    },
    [fail, refreshConversations],
  )

  const send = useCallback(
    async (question: string, context: string, categories: string[], attachments: Attachment[] = []) => {
      const now = new Date().toISOString()
      const names = attachments.map((a) => a.name)
      const shown = names.length > 0 ? `${question}\n[Anexo: ${names.join(', ')}]` : question
      const asked: ChatMessage = { id: crypto.randomUUID(), role: 'user', content: shown, createdAt: now }
      const extractedText = attachments
        .map((a) => a.text)
        .filter(Boolean)
        .join('\n\n')
      const images = attachments.flatMap((a) => a.images)
      const reply: ChatMessage = {
        id: crypto.randomUUID(),
        role: 'assistant',
        content: '',
        createdAt: new Date(Date.now() + 1).toISOString(),
      }
      const outgoing = [...history.current, asked]
        .map((m) => ({ role: m.role, content: textForModel(m).slice(0, MAX_MESSAGE_CHARS) }))
        .filter((m) => m.content)
        .slice(-MAX_HISTORY)
      if (extractedText) {
        const last = outgoing[outgoing.length - 1]
        last.content = `${last.content}\n\nConteúdo extraído do anexo:\n${extractedText.slice(0, MAX_ATTACHED_TEXT_CHARS)}`
      }

      if (!activeId.current) open(crypto.randomUUID())
      update([...history.current, asked, reply])
      setError(null)
      setIsStreaming(true)
      const abort = new AbortController()
      controller.current = abort

      try {
        const token = await apiToken()
        if (!token) throw new Error('Entre no painel para usar o assistente.')

        const response = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ messages: outgoing, context, model: model || undefined, images: images.length > 0 ? images : undefined }),
          signal: abort.signal,
        })
        if (!response.ok || !response.body) throw new Error(await readError(response))

        const calls = await readStream(response.body, (text) => {
          update(history.current.map((m) => (m.id === reply.id ? { ...m, content: m.content + text } : m)))
        })

        const answered = history.current.some((m) => m.id === reply.id && stripThinking(m.content))
        if (!answered && !calls.some((c) => c.name === REGISTER_TOOL || c.name === BALANCE_TOOL) && !abort.signal.aborted)
          setError(EMPTY_REPLY_ERROR)

        const balanceCall = calls.find((c) => c.name === BALANCE_TOOL)
        if (balanceCall) {
          const draft = parseBalanceProposal(balanceCall.args)
          update(
            history.current.map((m) => {
              if (m.id !== reply.id) return m
              return draft
                ? { ...m, proposal: { kind: 'balance', draft, status: 'pending' } }
                : { ...m, content: m.content || 'Não entendi o valor do saldo. Diga quanto tem agora.' }
            }),
          )
        }

        const call = calls.find((c) => c.name === REGISTER_TOOL)
        if (call) {
          const draft = parseProposal(call.args, categories)
          update(
            history.current.map((m) => {
              if (m.id !== reply.id) return m
              return draft
                ? { ...m, proposal: { draft, status: 'pending' } }
                : { ...m, content: m.content || 'Não consegui montar o lançamento. Descreva de novo, com valor e forma de pagamento.' }
            }),
          )
        }
      } catch (e) {
        if (!abort.signal.aborted) fail(e, GENERIC_ERROR)
      } finally {
        // resposta vazia (erro antes de chegar texto) não fica na conversa
        const kept = history.current.filter((m) => m.id !== reply.id || stripThinking(m.content) || m.proposal)
        update(kept)
        if (controller.current === abort) controller.current = null
        setIsStreaming(false)
        await persist(kept.filter((m) => m.id === asked.id || m.id === reply.id))
      }
    },
    [update, open, fail, persist, model],
  )

  const stop = useCallback(() => controller.current?.abort(), [])

  const clear = useCallback(() => {
    controller.current?.abort()
    update([])
    open(null)
    setError(null)
  }, [update, open])

  const select = useCallback(
    async (id: string) => {
      if (isStreaming) return
      setError(null)
      try {
        update(await loadMessages(id))
        open(id)
      } catch (e) {
        fail(e, SAVE_ERROR)
      }
    },
    [isStreaming, update, open, fail],
  )

  const remove = useCallback(
    async (id: string) => {
      try {
        await deleteConversation(id)
        if (activeId.current === id) clear()
        refreshConversations()
      } catch (e) {
        fail(e, SAVE_ERROR)
      }
    },
    [clear, fail, refreshConversations],
  )

  const resolveProposal = useCallback(
    (messageId: string, status: ProposalStatus) => {
      const changed = history.current.map((m) => (m.id === messageId && m.proposal ? { ...m, proposal: { ...m.proposal, status } } : m))
      const proposal = changed.find((m) => m.id === messageId)?.proposal
      const note: ChatMessage | null =
        status === 'saved' && proposal
          ? {
              id: crypto.randomUUID(),
              role: 'assistant',
              content: proposal.kind === 'balance' ? savedBalanceNote(proposal.draft) : savedNote(proposal.draft),
              createdAt: new Date().toISOString(),
            }
          : null
      update(note ? [...changed, note] : changed)
      return persist(changed.filter((m) => m.id === messageId).concat(note ?? []))
    },
    [update, persist],
  )

  return {
    messages,
    conversations,
    conversationId,
    isStreaming,
    error,
    models,
    model,
    setModel,
    send,
    stop,
    clear,
    select,
    remove,
    resolveProposal,
  }
}

export type AssistantChat = ReturnType<typeof useAssistant>
