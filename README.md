# OurCosts

Painel de finanças para uma pessoa ou um casal: lança gastos, rendas, cartões e contas da casa, e mostra o mês. Em casal, os dois usam o mesmo painel.

## Stack

- Frontend em `frontend/`: React 19, TypeScript e Vite
- Backend em `backend/`: TypeScript nas funções da Vercel (`api/` só repassa para `backend/src/http`), com validação em Zod
- Supabase (banco PostgreSQL com RLS e login com Google), schema em `database/`
- Assistente com IA (NVIDIA), ditado por voz (Groq) e banco pela Pluggy (opcional)
- Playwright para os testes, em `tests/`

Requisito: Node 22 ou mais novo.

## Rodar no seu computador

```sh
npm run setup
npm run dev
```

`npm run setup` instala as dependências da raiz, do `frontend` e do `backend`.

Sem nenhuma configuração, o app abre em **modo demonstração**, com um casal de exemplo (Bruno e Ana). Tudo fica salvo só no navegador.

`npm run dev` usa esse modo mesmo com o Supabase configurado, para os testes locais não mexerem no banco de verdade. Para ligar o servidor local no banco, coloque `VITE_USE_REMOTE_DB=true` no `frontend/.env`.

## Usar com os seus dados

O passo a passo para criar o banco no Supabase, ligar o login com Google, publicar na Vercel e gerar as chaves da NVIDIA e do Groq está em [docs/instalacao.md](docs/instalacao.md).

As variáveis de ambiente estão em `frontend/.env.example` e `backend/.env.example`, com um comentário em cada uma. Segredo só no backend, nunca com prefixo `VITE_`.

## Scripts

- `npm run dev`: servidor de desenvolvimento, já com as rotas de `/api`
- `npm run build`: confere os tipos e gera `frontend/dist`
- `npm run test:e2e`: roda os testes do Playwright no modo demonstração
- `npm run lint`: confere o código com o Oxlint
- `npm run format`: formata com o Prettier (`format:check` só confere)
- `npm run typecheck`: confere os tipos do frontend e do backend
- `npm run licenses`: falha se alguma dependência tiver licença fora da lista permitida

O `npm run setup` liga um pre-commit que roda o lint e o Prettier nos arquivos do commit.

## Licença

MIT. Veja [LICENSE](LICENSE).
