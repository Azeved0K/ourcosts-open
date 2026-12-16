// Configuração lida do ambiente. Os segredos só existem no servidor (Vercel ou backend/.env), nunca com prefixo VITE_.

const env = (name: string): string | undefined => process.env[name]?.trim() || undefined

const DEFAULT_MODELS = [
  'nvidia/nemotron-3.5-lightning-30b-a3b',
  'nvidia/nemotron-3.5-super-vl-120b-a12b',
  'nvidia/nemotron-3-ultra-550b-a55b',
  'deepseek-ai/deepseek-v4.1-flash',
]
const DEFAULT_VISION_MODEL = 'nvidia/nemotron-3.5-super-vl-120b-a12b'
const DEFAULT_TRANSCRIPTION_MODEL = 'whisper-large-v3-turbo'
// aplicações da Pluggy lidas juntas: a sua sem sufixo e as de outras pessoas com _2, _3...
const MAX_PLUGGY_CONNECTIONS = 5

const list = (value: string | undefined) =>
  (value ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)

/** URL e chave pública do Supabase; aceita os nomes antigos com VITE_ para não quebrar o ambiente já cadastrado. */
export function supabaseConfig(): { url: string; anonKey: string } | null {
  const url = env('SUPABASE_URL') ?? env('VITE_SUPABASE_URL')
  const anonKey = env('SUPABASE_ANON_KEY') ?? env('VITE_SUPABASE_ANON_KEY')
  return url && anonKey ? { url, anonKey } : null
}

/** Só o servidor de desenvolvimento (frontend/vite.config.ts) liga esta variável: o modo local não tem login. */
export const skipAccessCheck = () => env('API_SKIP_ACCESS_CHECK') === '1'

export function nvidiaConfig(): { apiKey: string; models: string[]; visionModel: string } | null {
  const apiKey = env('NVIDIA_API_KEY')
  if (!apiKey) return null
  const models = list(env('NVIDIA_MODELS'))
  return {
    apiKey,
    models: models.length > 0 ? models : DEFAULT_MODELS,
    visionModel: env('NVIDIA_VISION_MODEL') ?? DEFAULT_VISION_MODEL,
  }
}

export function groqConfig(): { apiKey: string; model: string } | null {
  const apiKey = env('GROQ_API_KEY')
  return apiKey ? { apiKey, model: env('GROQ_TRANSCRIPTION_MODEL') ?? DEFAULT_TRANSCRIPTION_MODEL } : null
}

/** Uma aplicação da Pluggy com as credenciais e os itens (bancos) que ela lê. */
export interface PluggyConnection {
  clientId: string
  clientSecret: string
  items: string[]
}

/** PLUGGY_CLIENT_ID, PLUGGY_CLIENT_SECRET e PLUGGY_ITEM_IDS; outras aplicações repetem os nomes com _2, _3... */
export function configuredConnections(source: Record<string, string | undefined> = process.env): PluggyConnection[] {
  const connections: PluggyConnection[] = []
  for (let n = 1; n <= MAX_PLUGGY_CONNECTIONS; n++) {
    const suffix = n === 1 ? '' : `_${n}`
    const clientId = source[`PLUGGY_CLIENT_ID${suffix}`]?.trim()
    const clientSecret = source[`PLUGGY_CLIENT_SECRET${suffix}`]?.trim()
    const items = list(source[`PLUGGY_ITEM_IDS${suffix}`])
    if (clientId && clientSecret && items.length > 0) connections.push({ clientId, clientSecret, items })
  }
  return connections
}
