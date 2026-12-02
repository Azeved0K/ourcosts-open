import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

type ApiHandler = (request: Request) => Promise<Response>

/** Em dev, atende as rotas de /api com as mesmas funções que a Vercel roda em produção. */
function apiDev(mode: string): Plugin {
  return {
    name: 'api-dev',
    configureServer(server) {
      // nos testes (--mode e2e) o .env local fica de fora: as funções nunca usam as chaves reais
      if (mode !== 'e2e') Object.assign(process.env, loadEnv(mode, process.cwd(), ''))
      // o modo local não tem login: a função de dev dispensa a checagem de acesso
      process.env.API_SKIP_ACCESS_CHECK = '1'
      for (const route of ['chat', 'pluggy', 'transcribe'])
        server.middlewares.use(`/api/${route}`, async (req, res) => {
          const chunks: Buffer[] = []
          for await (const chunk of req) chunks.push(chunk as Buffer)
          const method = req.method ?? 'GET'
          const request = new Request(`http://localhost${req.originalUrl ?? `/api/${route}`}`, {
            method,
            headers: req.headers as Record<string, string>,
            body: method === 'GET' || method === 'HEAD' ? undefined : Buffer.concat(chunks),
          })

          const module = (await server.ssrLoadModule(`/api/${route}.ts`)) as Record<string, ApiHandler | undefined>
          const handler = module[method]
          if (!handler) {
            res.statusCode = 405
            res.end()
            return
          }

          const response = await handler(request)
          res.writeHead(response.status, Object.fromEntries(response.headers))
          if (!response.body) {
            res.end()
            return
          }
          const reader = response.body.getReader()
          for (;;) {
            const { done, value } = await reader.read()
            if (done) break
            res.write(value)
          }
          res.end()
        })
    },
  }
}

export default defineConfig(({ mode }) => ({
  plugins: [react(), apiDev(mode)],
  build: {
    rolldownOptions: {
      output: {
        // bibliotecas em arquivos próprios: ficam em cache entre deploys do app
        advancedChunks: {
          groups: [
            { name: 'supabase', test: /node_modules[\\/]@supabase/ },
            { name: 'react', test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/ },
          ],
        },
      },
    },
  },
}))
