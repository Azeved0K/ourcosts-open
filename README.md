# OurCosts

Painel de finanças para uma pessoa ou um casal: lança gastos, rendas, cartões e contas da casa, e mostra o mês. Em casal, os dois usam o mesmo painel.

## Stack

- React 19, TypeScript e Vite
- Supabase (banco PostgreSQL e login com Google)
- Funções da Vercel em `api/` para o assistente com IA (NVIDIA), o ditado por voz (Groq) e o banco (Pluggy, opcional)
- Playwright para os testes

Requisito: Node 22 ou mais novo.

## Rodar no seu computador

```sh
npm install
npm run dev
```

Sem nenhuma configuração, o app abre em **modo demonstração**, com um casal de exemplo (Bruno e Ana). Tudo fica salvo só no navegador.

`npm run dev` usa esse modo mesmo com o Supabase configurado no `.env`, para os testes locais não mexerem no banco de verdade. Para ligar o servidor local no banco, coloque `VITE_USE_REMOTE_DB=true` no `.env`.

## Usar com os seus dados

O passo a passo para criar o banco no Supabase, ligar o login com Google, publicar na Vercel e gerar as chaves da NVIDIA e do Groq está em [docs/instalacao.md](docs/instalacao.md).

As variáveis de ambiente estão em `.env.example`, com um comentário em cada uma.

## Scripts

- `npm run dev`: servidor de desenvolvimento
- `npm run build`: confere os tipos e gera a pasta `dist`
- `npm run test:e2e`: roda os testes do Playwright no modo demonstração
- `npm run lint`: confere o código com o Oxlint
- `npm run format`: formata com o Prettier (`format:check` só confere)
- `npm run typecheck`: confere os tipos

O `npm install` liga um pre-commit que roda o lint e o Prettier nos arquivos do commit.

## Licença

MIT. Veja [LICENSE](LICENSE).
