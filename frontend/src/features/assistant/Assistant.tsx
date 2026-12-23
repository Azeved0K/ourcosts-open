import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent, type KeyboardEvent } from 'react'
import { ACCEPTED_TYPES, MAX_ATTACHMENTS, MAX_IMAGES, prepareAttachment, type Attachment } from '../../infra/attachments'
import { buildAssistantContext } from '../../domain/assistantContext'
import type { Conversation } from '../../infra/conversations'
import { apiAvailable } from '../../infra/auth'
import Icon from '../../shared/icons'
import type { Actions } from '../../app/App'
import { allCategories, currentMonth, METHODS, money, monthName, summarize, type Filter, type Line } from '../../domain/lib'
import { MascotStage, type MascotMood } from '../../shared/Mascot'
import type { Data } from '../../domain/types'
import { useDictation } from './useDictation'
import {
  BALANCE_NAME,
  stripThinking,
  type AssistantChat,
  type BalanceTarget,
  type ChatMessage,
  type MovementProposal,
} from './useAssistant'

const MAX_QUESTION_CHARS = 1_000
const HAPPY_MS = 2_500
const DEFAULT_ATTACHMENT_QUESTION = 'Leia o anexo e proponha o lançamento.'

const brDate = (date: string) => date.split('-').reverse().join('/')

const DAY_MS = 86_400_000

/** Grupo da lista de conversas: Hoje, Ontem, Esta semana ou a data. */
function dayGroup(iso: string): string {
  const startOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  const date = new Date(iso)
  const days = Math.round((startOf(new Date()) - startOf(date)) / DAY_MS)
  if (days <= 0) return 'Hoje'
  if (days === 1) return 'Ontem'
  if (days < 7) return 'Esta semana'
  return date.toLocaleDateString('pt-BR', { day: 'numeric', month: 'long' })
}

interface Suggestion {
  label: string
  /** destaque vermelho antes do texto, para conta vencida */
  alert?: string
  run: () => void
}

interface ProposalCardProps {
  message: ChatMessage
  onConfirm: () => void
  onDismiss: () => void
}

/** Lançamento proposto pela IA: só entra no painel quando a pessoa confirma. */
function ProposalCard({ message, onConfirm, onDismiss }: ProposalCardProps) {
  if (!message.proposal) return null
  if (message.proposal.kind === 'balance') {
    const { draft, status } = message.proposal
    return (
      <div className="assistant-proposal" role="group" aria-label="Saldo proposto">
        <strong>{status === 'pending' ? 'Atualizar este saldo?' : 'Saldo proposto'}</strong>
        <dl>
          <dt>Saldo</dt>
          <dd>{BALANCE_NAME[draft.target]}</dd>
          <dt>Valor atual</dt>
          <dd>{money(draft.amount)}</dd>
        </dl>
        {status === 'pending' ? (
          <div className="assistant-proposal-actions">
            <button className="btn primary" onClick={onConfirm}>
              <Icon name="check" /> Confirmar
            </button>
            <button className="btn ghost" onClick={onDismiss}>
              Descartar
            </button>
          </div>
        ) : (
          <small className="muted">{status === 'saved' ? 'Saldo atualizado.' : 'Descartado.'}</small>
        )}
      </div>
    )
  }
  const { draft, status } = message.proposal
  const method = METHODS.find((m) => m.id === draft.method)?.label ?? draft.method

  return (
    <div className="assistant-proposal" role="group" aria-label="Lançamento proposto">
      <strong>{status === 'pending' ? 'Registrar esta movimentação?' : 'Movimentação proposta'}</strong>
      <dl>
        <dt>Descrição</dt>
        <dd>{draft.description}</dd>
        <dt>Valor</dt>
        <dd className={draft.direction === 'in' ? 'pos' : ''}>
          {draft.direction === 'in' ? 'Entrada de ' : 'Saída de '}
          {money(draft.amount)}
        </dd>
        <dt>Forma</dt>
        <dd>{method}</dd>
        <dt>Categoria</dt>
        <dd>{draft.category}</dd>
        <dt>Data</dt>
        <dd>{brDate(draft.date)}</dd>
      </dl>
      {status === 'pending' ? (
        <div className="assistant-proposal-actions">
          <button className="btn primary" onClick={onConfirm}>
            <Icon name="check" /> Confirmar
          </button>
          <button className="btn ghost" onClick={onDismiss}>
            Descartar
          </button>
        </div>
      ) : (
        <small className="muted">{status === 'saved' ? 'Registrada em Movimentações.' : 'Descartada.'}</small>
      )}
    </div>
  )
}

interface AssistantPageProps {
  data: Data
  month: string
  filter: Filter
  name: string
  chat: AssistantChat
  actions: Pick<Actions, 'togglePaid' | 'toggleHousePaid'>
  onRegister: (draft: MovementProposal) => void
  onSetBalance: (target: BalanceTarget, amount: number) => void
  /** pergunta pronta que entra no campo ao abrir, sem enviar */
  draft?: string
  onDraftUsed?: () => void
}

/** Aba Assistente: chat com modelos da NVIDIA, que enxerga os números do mês aberto e propõe lançamentos. */
export function AssistantPage({
  data,
  month,
  filter,
  name,
  chat,
  actions,
  onRegister,
  onSetBalance,
  draft = '',
  onDraftUsed,
}: AssistantPageProps) {
  const [question, setQuestion] = useState(draft)
  const [isHappy, setIsHappy] = useState(false)
  const [isHistoryOpen, setIsHistoryOpen] = useState(false)
  const [attachments, setAttachments] = useState<Attachment[]>([])
  const [isPreparing, setIsPreparing] = useState(false)
  const [localError, setLocalError] = useState<string | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const log = useRef<HTMLDivElement>(null)
  const {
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
  } = chat

  // a conversa abre no fim; a tela de boas-vindas, no começo
  const hasMessages = messages.length > 0
  useEffect(() => {
    if (messages.length > 0) log.current?.scrollTo({ top: log.current.scrollHeight })
  }, [messages])

  // a pergunta pronta vale só para esta abertura: ao voltar depois, o campo começa vazio
  useEffect(() => {
    if (draft) onDraftUsed?.()
  }, [draft, onDraftUsed])

  /** No celular o teclado encolhe a área visível; o chat acompanha essa altura em vez da tela inteira. */
  useEffect(() => {
    const viewport = window.visualViewport
    if (!viewport) return
    const root = document.documentElement
    const sync = () => {
      // teclado aberto: a área visível fica bem menor que a janela
      root.classList.toggle('assistant-keyboard', viewport.height < window.innerHeight - 120)
      root.style.setProperty('--app-height', `${viewport.height}px`)
      root.style.setProperty('--app-top', `${viewport.offsetTop}px`)
      if (hasMessages) log.current?.scrollTo({ top: log.current.scrollHeight })
    }
    sync()
    viewport.addEventListener('resize', sync)
    viewport.addEventListener('scroll', sync)
    return () => {
      viewport.removeEventListener('resize', sync)
      viewport.removeEventListener('scroll', sync)
      root.classList.remove('assistant-keyboard')
      root.style.removeProperty('--app-height')
      root.style.removeProperty('--app-top')
    }
  }, [hasMessages])

  /** O ditado escreve depois do que já estava no campo quando o microfone ligou. */
  const dictationBase = useRef('')
  const showDictation = useCallback((text: string) => {
    const base = dictationBase.current.trim()
    setQuestion((base ? `${base} ${text}` : text).slice(0, MAX_QUESTION_CHARS))
  }, [])
  const dictation = useDictation(showDictation, setLocalError, apiAvailable)

  function toggleDictation() {
    if (!dictation.isListening) {
      dictationBase.current = question
      setLocalError(null)
    }
    dictation.toggle()
  }

  useEffect(() => {
    if (!isHappy) return
    const timer = setTimeout(() => setIsHappy(false), HAPPY_MS)
    return () => clearTimeout(timer)
  }, [isHappy])

  function ask(text: string) {
    const trimmed = text.trim().slice(0, MAX_QUESTION_CHARS)
    if ((!trimmed && attachments.length === 0) || isStreaming || isPreparing) return
    dictation.cancel()
    setQuestion('')
    setAttachments([])
    setLocalError(null)
    send(trimmed || DEFAULT_ATTACHMENT_QUESTION, buildAssistantContext(data, month, filter), allCategories(data), attachments)
  }

  async function addFiles(e: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? [])
    e.target.value = ''
    if (files.length === 0) return
    setLocalError(null)
    if (attachments.length + files.length > MAX_ATTACHMENTS) {
      setLocalError(`Anexe no máximo ${MAX_ATTACHMENTS} arquivos por pergunta.`)
      return
    }
    setIsPreparing(true)
    try {
      const prepared: Attachment[] = []
      for (const file of files) prepared.push(await prepareAttachment(file))
      const next = [...attachments, ...prepared]
      if (next.flatMap((a) => a.images).length > MAX_IMAGES) throw new Error(`No máximo ${MAX_IMAGES} imagens por pergunta.`)
      setAttachments(next)
    } catch (error) {
      setLocalError(error instanceof Error ? error.message : 'Não foi possível ler o anexo.')
    } finally {
      setIsPreparing(false)
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    ask(question)
  }

  function onKey(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      ask(question)
    }
  }

  function confirmProposal(message: ChatMessage) {
    const proposal = message.proposal
    if (!proposal) return
    if (proposal.kind === 'balance') onSetBalance(proposal.draft.target, proposal.draft.amount)
    else onRegister(proposal.draft)
    resolveProposal(message.id, 'saved')
    setIsHappy(true)
  }

  function startNew() {
    clear()
    setIsHistoryOpen(false)
  }

  function openConversation(id: string) {
    select(id)
    setIsHistoryOpen(false)
  }

  const isCouple = data.people.length > 1

  /** Quem abriu a conversa, pelo e-mail guardado no banco. */
  function opener(conversation: Conversation) {
    const email = conversation.created_by?.toLowerCase()
    return email ? data.people.find((p) => p.emails.some((e) => e.toLowerCase() === email)) : undefined
  }

  function removeConversation(conversation: Conversation) {
    if (confirm(`Excluir a conversa "${conversation.title}"?${isCouple ? ' Isso apaga para o casal inteiro.' : ''}`))
      remove(conversation.id)
  }

  if (!apiAvailable) {
    return (
      <section className="card empty">
        <h2>Assistente indisponível no modo demonstração</h2>
        <p className="muted">
          O assistente precisa do login do Supabase para liberar o acesso. Configure o Supabase (veja o README) para usar o chat.
        </p>
      </section>
    )
  }

  function markPaid(line: Line) {
    if (!confirm(`Marcar "${line.item.name}" como paga?`)) return
    if (line.house) actions.toggleHousePaid(line.house, month)
    else actions.togglePaid(line.item.id, month)
  }

  /** Sugestões do mês aberto: conta vencida primeiro, depois o resultado e um registro de exemplo. */
  function suggestions(): Suggestion[] {
    const summary = summarize(data, month, filter)
    const today = new Date().getDate()
    const late =
      month === currentMonth()
        ? summary.expenseLines.find((l) => !l.movement && !l.paid && (l.item.due_day ?? 0) > 0 && l.item.due_day! < today)
        : undefined
    const label = monthName(month).toLowerCase()
    const list: Suggestion[] = []
    if (late) {
      const days = today - late.item.due_day!
      list.push({
        alert: `Vencida há ${days} ${days === 1 ? 'dia' : 'dias'}:`,
        label: `${late.item.name} (${money(late.amount)}). Marcar como paga?`,
        run: () => markPaid(late),
      })
    }
    const result =
      summary.balance < 0 ? `Por que ${label} fechou ${money(-summary.balance)} no negativo?` : `Quanto ainda dá para gastar em ${label}?`
    list.push({ label: result, run: () => ask(result) })
    list.push({ label: 'Quais foram as maiores despesas do mês?', run: () => ask('Quais foram as maiores despesas do mês?') })
    list.push({
      label: 'Registrar um gasto: "R$ 30 no Pix de Uber"',
      run: () => ask('Registre um gasto de R$ 30 no Pix de Uber, em Transporte.'),
    })
    return list
  }

  const groups = conversations.reduce<{ title: string; items: Conversation[] }[]>((all, c) => {
    const title = dayGroup(c.updated_at)
    const last = all[all.length - 1]
    if (last?.title === title) last.items.push(c)
    else all.push({ title, items: [c] })
    return all
  }, [])

  const lastIsEmpty = isStreaming && !stripThinking(messages[messages.length - 1]?.content ?? '')
  const mood: MascotMood = isStreaming ? 'thinking' : isHappy ? 'happy' : 'idle'

  return (
    <div className="assistant-layout">
      <aside className="card assistant-side" aria-label="Conversas">
        <div className="assistant-side-bar">
          <button className="btn primary assistant-new" disabled={isStreaming || messages.length === 0} onClick={startNew}>
            <Icon name="plus" /> Nova conversa
          </button>
          <button
            className="btn assistant-toggle"
            aria-expanded={isHistoryOpen}
            aria-controls="assistant-history"
            onClick={() => setIsHistoryOpen(!isHistoryOpen)}
          >
            Conversas ({conversations.length}) <Icon name="chevronDown" size={14} />
          </button>
        </div>
        <div id="assistant-history" className={`assistant-history-wrap ${isHistoryOpen ? 'open' : ''}`}>
          {conversations.length === 0 ? (
            <p className="muted small">As conversas salvas aparecem aqui.</p>
          ) : (
            groups.map((group) => (
              <div key={group.title} className="assistant-history-group">
                <span className="assistant-history-day">{group.title}</span>
                <ul className="assistant-history">
                  {group.items.map((c) => (
                    <li key={c.id} className={c.id === conversationId ? 'active' : ''}>
                      <button
                        className="assistant-history-open"
                        disabled={isStreaming}
                        aria-current={c.id === conversationId}
                        onClick={() => openConversation(c.id)}
                      >
                        <span>{c.title}</span>
                        <small className="assistant-history-meta">
                          {opener(c) && <span className={`dot ${opener(c)?.id}`} />}
                          {opener(c)?.name ?? 'Alguém'}
                        </small>
                      </button>
                      <button
                        className="icon-btn ghost"
                        aria-label={`Excluir conversa ${c.title}`}
                        disabled={isStreaming}
                        onClick={() => removeConversation(c)}
                      >
                        <Icon name="x" size={14} />
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ))
          )}
        </div>
      </aside>

      <section className="card assistant-chat">
        {messages.length > 0 && (
          <div className="assistant-title">
            <MascotStage filter={filter} mood={mood} />
            <div>
              <h2>Assistente</h2>
              {isCouple && <p className="muted small">As conversas ficam salvas para os dois.</p>}
            </div>
          </div>
        )}

        <div ref={log} className="assistant-log" role="log" aria-live="polite" aria-label="Conversa com o assistente">
          {messages.length === 0 ? (
            <div className="assistant-empty">
              <div className="assistant-hello">
                <MascotStage filter={filter} mood={mood} />
                <h1>Oi, {name}. O que vamos ver hoje?</h1>
                {isCouple && <p className="muted">As conversas ficam salvas para os dois.</p>}
              </div>
              <div className="assistant-suggestions">
                <span className="assistant-suggestions-title">Sugestões para {monthName(month).toLowerCase()}</span>
                {suggestions().map((item) => (
                  <button
                    key={item.label}
                    className={`assistant-suggestion ${item.alert ? 'late' : ''}`}
                    disabled={isStreaming}
                    onClick={item.run}
                  >
                    <span>
                      {item.alert && <b>{item.alert}</b>} {item.label}
                    </span>
                    <Icon name="right" />
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((m) => {
              const text = stripThinking(m.content)
              if (m.role === 'assistant' && !text && !m.proposal) return null
              return (
                <div key={m.id} className={`assistant-msg ${m.role}`}>
                  <span className="assistant-who">{m.role === 'user' ? 'Você' : 'Assistente'}</span>
                  {text && <p>{text}</p>}
                  <ProposalCard message={m} onConfirm={() => confirmProposal(m)} onDismiss={() => resolveProposal(m.id, 'dismissed')} />
                </div>
              )
            })
          )}
          {lastIsEmpty && <p className="assistant-thinking muted small">Pensando…</p>}
        </div>

        {(localError ?? error) && (
          <div className="banner error" role="alert">
            {localError ?? error}
          </div>
        )}

        <form className="assistant-composer" onSubmit={onSubmit}>
          {attachments.length > 0 && (
            <ul className="assistant-chips" aria-label="Anexos">
              {attachments.map((a) => (
                <li key={a.id}>
                  <span>{a.name}</span>
                  <button
                    type="button"
                    className="icon-btn ghost"
                    aria-label={`Remover ${a.name}`}
                    onClick={() => setAttachments(attachments.filter((x) => x.id !== a.id))}
                  >
                    <Icon name="x" size={12} />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <label className="sr-only" htmlFor="assistant-question">
            Sua pergunta
          </label>
          <textarea
            id="assistant-question"
            rows={2}
            enterKeyHint="send"
            maxLength={MAX_QUESTION_CHARS}
            placeholder="Pergunte, peça um registro ou anexe uma nota fiscal..."
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            onKeyDown={onKey}
          />
          <div className="assistant-composer-bar">
            <div className="assistant-composer-left">
              <input ref={fileInput} type="file" hidden multiple accept={ACCEPTED_TYPES} aria-label="Anexar arquivos" onChange={addFiles} />
              <button
                type="button"
                className="assistant-round"
                aria-label="Anexar foto ou PDF"
                disabled={isStreaming || isPreparing}
                onClick={() => fileInput.current?.click()}
              >
                <Icon name="paperclip" size={18} />
              </button>
              {dictation.isSupported && (
                <button
                  type="button"
                  className={`assistant-round ${dictation.isListening ? 'on' : ''}`}
                  aria-label={dictation.isListening ? 'Parar o ditado' : 'Ditar com o microfone'}
                  aria-pressed={dictation.isListening}
                  disabled={isStreaming || dictation.isTranscribing}
                  onClick={toggleDictation}
                >
                  <Icon name="mic" size={18} />
                </button>
              )}
              {models.length > 0 && (
                <label className="assistant-model">
                  <span className="sr-only">Modelo</span>
                  <select aria-label="Modelo" value={model} disabled={isStreaming} onChange={(e) => setModel(e.target.value)}>
                    {models.map((id) => (
                      <option key={id} value={id}>
                        {id.split('/').pop()}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
            {isStreaming ? (
              <button type="button" className="assistant-send" aria-label="Parar" onClick={stop}>
                <Icon name="x" size={18} />
              </button>
            ) : (
              <button
                type="submit"
                className="assistant-send"
                aria-label="Enviar"
                disabled={isPreparing || (!question.trim() && attachments.length === 0)}
              >
                <Icon name="send" size={18} />
              </button>
            )}
          </div>
          {isPreparing && <small className="muted">Lendo o anexo...</small>}
          {dictation.isListening && (
            <small className="muted" role="status">
              Ouvindo... toque no microfone para parar.
            </small>
          )}
          {dictation.isTranscribing && (
            <small className="muted" role="status">
              Transcrevendo o áudio...
            </small>
          )}
          {attachments.some((a) => a.images.length > 0) && (
            <small className="muted">Com foto, o assistente usa um modelo que lê imagens, mesmo que outro esteja escolhido.</small>
          )}
        </form>
      </section>
    </div>
  )
}
