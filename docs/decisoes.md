# Decisões de arquitetura

## Backend próprio entre o app e o banco

**Contexto:** o frontend gravava direto no Supabase, protegido só pelo RLS. Validação de formato e de limite ficava a cargo do navegador.

**Escolha:** toda leitura e gravação passa por `/api` (`backend/`). O frontend usa o Supabase só para login e sessão.

**Motivo:** a entrada é validada no servidor antes de chegar ao banco (Zod em `backend/src/domain` e `backend/src/application`), o erro devolvido não traz detalhe técnico e o acesso tem limite de chamadas por pessoa.

## O backend age com o token de quem chamou

**Contexto:** com a chave de serviço do Supabase, o RLS deixaria de valer e toda regra de acesso ficaria só no código.

**Escolha:** o backend cria o cliente do Supabase com o token da pessoa e a chave pública. Nenhuma chave de serviço é usada.

**Motivo:** são duas barreiras. A API recusa quem não é do casal e, se algo escapar, o RLS do banco recusa de novo.

## Camadas do backend

**Escolha:** `domain` (entidades e regras), `application` (casos de uso e interfaces da infra), `infra` (Supabase, Pluggy, NVIDIA, Groq e variáveis de ambiente) e `http` (rotas, acesso, respostas). A dependência aponta para dentro: `domain` não importa nada das outras e `application` fala com a infra só pelas interfaces de `ports.ts`.

**Motivo:** trocar um provedor (outro modelo de IA, outro agregador bancário) mexe só em `infra`.

## Backend em TypeScript na Vercel

**Contexto:** a Vercel não roda .NET. Uma API em C# exigiria outra hospedagem, como Cloud Run, com cartão cadastrado e risco de cobrança.

**Escolha:** TypeScript nas funções da Vercel, no plano gratuito, que suspende o serviço em vez de cobrar quando passa do limite.

## MCP usa a mesma API do painel

**Contexto:** o servidor MCP em `backend/mcp` roda na máquina de quem usa e consultava o Supabase direto.

**Escolha:** ele lê com `GET /api/data` e grava com `POST /api/data`, usando o token da sessão de login. O Supabase fica só para o login, como no frontend. As regras das ferramentas (contas do mês, fatura, edição) ficam em `backend/mcp/rules.mjs` e rodam sobre os dados carregados.

**Motivo:** um caminho só para o banco. O que o MCP grava passa pela mesma validação e pelo mesmo limite de chamadas que o painel.
