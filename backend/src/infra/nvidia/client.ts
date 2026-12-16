// Modelos da NVIDIA (API compatível com a da OpenAI), com resposta em stream.
import type { ChatCompletion } from '../../application/chat.js'
import { AppError } from '../../application/errors.js'
import type { ChatModel } from '../../application/ports.js'

const NVIDIA_URL = 'https://integrate.api.nvidia.com/v1/chat/completions'
// modelos de raciocínio gastam parte do limite pensando antes de responder
const MAX_REPLY_TOKENS = 4_096
const UPSTREAM_TIMEOUT_MS = 55_000

export function nvidiaChatModel(apiKey: string): ChatModel {
  const call = (completion: ChatCompletion, withTools: boolean) =>
    fetch(NVIDIA_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json', Accept: 'text/event-stream' },
      body: JSON.stringify({
        model: completion.model,
        messages: completion.messages,
        max_tokens: MAX_REPLY_TOKENS,
        temperature: 0.4,
        top_p: 0.95,
        stream: true,
        ...(withTools ? { tools: completion.tools, tool_choice: 'auto' } : {}),
      }),
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    })

  return {
    async stream(completion) {
      let upstream: Response
      try {
        upstream = await call(completion, true)
        // modelo sem suporte a ferramentas recusa o pedido: repete só com texto
        if (upstream.status === 400) upstream = await call(completion, false)
      } catch {
        throw new AppError(504, 'O assistente demorou demais para responder.')
      }
      if (!upstream.ok || !upstream.body) {
        // só o status vai para o log: o corpo pode ecoar dados do painel
        console.error(`NVIDIA respondeu ${upstream.status}`)
        if (upstream.status === 429) throw new AppError(429, 'Muitas perguntas seguidas. Espere um pouco e tente de novo.')
        throw new AppError(502, 'O assistente não respondeu. Tente de novo.')
      }
      return upstream.body
    },
  }
}
