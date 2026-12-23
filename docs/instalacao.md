# Instalação

Cada instalação tem a própria cópia: o próprio banco no Supabase, o próprio site na Vercel e as próprias chaves. Nada é compartilhado com outras instalações.

Tudo abaixo cabe nos planos gratuitos.

## 1. Banco no Supabase

1. **Crie um projeto** em https://supabase.com.

2. **Rode o schema.** Abra o SQL Editor, cole o conteúdo inteiro de `database/schema.sql` e execute. Ele cria as tabelas e as regras de acesso, e pode rodar de novo sem duplicar nada.

3. **Anote a URL e a chave `anon`** em Project Settings > API. Elas vão para `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY`.

## 2. Login com Google

1. **Crie um cliente OAuth** no Google Cloud Console (APIs e serviços > Credenciais > Criar credenciais > ID do cliente OAuth, tipo "Aplicativo da Web").

2. **Em "URIs de redirecionamento autorizados"**, coloque o endereço que o Supabase mostra em Authentication > Providers > Google. Ele tem este formato:

   ```text
   https://SEU-PROJETO.supabase.co/auth/v1/callback
   ```

3. **No Supabase**, em Authentication > Providers > Google, ligue o Google e cole o Client ID e o Client Secret.

4. **Em Authentication > URL Configuration**, coloque o endereço do site em Site URL. Enquanto não publicar, use `http://localhost:5173`.

O app também aceita entrar por link no e-mail. Para o e-mail sair com a cara do OurCosts, cole `database/templates/magic-link.html` em Authentication > Emails > Magic Link.

## 3. Publicar na Vercel

1. **Importe o repositório** em https://vercel.com/new. Instalação, build e pasta publicada já vêm do `vercel.json`: o site sai de `frontend/dist` e as rotas de `api/` chamam o código de `backend/`.

2. **Cadastre as variáveis** em Settings > Environment Variables. Os modelos estão em `frontend/.env.example` e `backend/.env.example`. As obrigatórias são `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` e `VITE_SITE_URL` (frontend) e `SUPABASE_URL` e `SUPABASE_ANON_KEY` (backend), com os mesmos valores do Supabase.

3. **Faça o deploy** e volte ao Supabase para trocar a Site URL pelo endereço publicado, por exemplo `https://seu-app.vercel.app`.

Outro serviço de hospedagem também funciona, desde que rode as funções da pasta `api/`. Sem elas o painel não carrega os dados, porque toda leitura e gravação passa pelo backend.

## 4. Primeiro acesso

Entre no site publicado com a sua conta Google. Como o banco ainda está vazio, o app pede o seu nome e, se for usar em casal, o nome e o e-mail Google da outra pessoa. Para usar sozinho, deixe a outra pessoa em branco.

Quem faz esse cadastro vira a primeira pessoa do painel. Ele só funciona uma vez, então faça logo depois do deploy: antes disso, qualquer conta Google que abrir o site primeiro ficaria com o painel.

Para trocar os nomes ou liberar o e-mail da outra pessoa, use os cards das pessoas em Ajustes. Quem começou sozinho inclui a outra pessoa no card Usar em casal, também em Ajustes.

Instalação feita antes do modo para uma pessoa: rode o `database/schema.sql` de novo no SQL Editor. Ele só atualiza a função de cadastro e as regras de acesso, sem apagar dados.

## 5. Assistente com IA (NVIDIA)

1. **Gere a chave** em https://build.nvidia.com (Get API Key).

2. **Coloque em `NVIDIA_API_KEY`** no `backend/.env` e na Vercel. Essa chave fica só no servidor: nunca use o prefixo `VITE_` nela.

3. **Opcional:** troque os modelos em `NVIDIA_MODELS` (ids separados por vírgula; o primeiro é o padrão) e o modelo que lê fotos de nota fiscal em `NVIDIA_VISION_MODEL`.

O assistente só propõe os lançamentos: eles entram em Movimentações depois do seu clique em Confirmar. Ele também lê foto de nota fiscal e PDF.

## 6. Ditado por voz (Groq)

No Chrome e no Safari o ditado usa o reconhecimento de voz do próprio navegador. No Brave, o áudio é transcrito pelo Whisper do Groq.

1. **Gere a chave** em https://console.groq.com/keys.

2. **Coloque em `GROQ_API_KEY`** no `backend/.env` e na Vercel.

Sem essa chave, o ditado no Brave avisa que a transcrição não foi configurada.

## 7. Banco pela Pluggy (opcional)

O botão Sincronizar banco, em Movimentações, traz as transações das contas conectadas no MeuPluggy (https://meu.pluggy.ai, gratuito para uso pessoal). O app também sincroniza sozinho ao abrir ou voltar para ele, se a última vez naquele aparelho foi há mais de 12 horas.

1. **Conecte os bancos** no MeuPluggy e autorize cada um na sua aplicação do https://dashboard.pluggy.ai (conector MeuPluggy). Anote o id do item de cada banco.

2. **Preencha** `PLUGGY_CLIENT_ID`, `PLUGGY_CLIENT_SECRET` e `PLUGGY_ITEM_IDS` no `backend/.env` e na Vercel. Se a outra pessoa tem a própria aplicação na Pluggy, use os mesmos nomes com `_2`.

3. **Sincronize uma vez.** As contas aparecem em Ajustes > Contas do banco: escolha o dono de cada uma e, nas de cartão, a qual cartão do painel as compras vão. Depois sincronize de novo.

O MeuPluggy atualiza os dados uma vez por dia, então uma compra de hoje pode aparecer só amanhã. A mesma transação nunca entra duas vezes. Quando a importada parece repetir um lançamento manual, ela fica marcada como "Parece repetida" para você decidir.

## 8. MCP local (opcional)

A pasta `backend/mcp/` tem um servidor MCP para registrar gastos conversando com o Claude Code. Ele roda na sua máquina e lê e grava pela mesma API do painel, como você: vale a mesma validação e as mesmas regras de acesso.

1. **No Supabase**, em Authentication > URL Configuration > Redirect URLs, adicione:

   ```text
   http://127.0.0.1:54329/callback
   ```

2. **Aponte para o OurCosts publicado.** No `backend/.env`, preencha `OURCOSTS_API_URL` com o endereço do site, por exemplo `https://seu-app.vercel.app`.

3. **Faça o login uma vez.** O comando abre o Google no navegador e guarda a sessão em `~/.config/ourcosts/session.json`.

   ```sh
   cd backend
   npm ci
   npm run mcp:login
   ```

4. **Registre no Claude Code**, ainda dentro da pasta `backend`:

   ```sh
   claude mcp add ourcosts --scope user -- node "$PWD/mcp/server.mjs"
   ```

Exemplos de pedido: "registra 45,90 no mercado no Pix", "paguei a faculdade", "meu saldo da conta é 130,03", "quanto falta pagar este mês?".

Para desconectar, apague `~/.config/ourcosts/session.json`.

## Instalar no iPhone

No Safari, abra o site publicado, toque em Compartilhar e depois em Adicionar à Tela de Início.

## Como os números são calculados

As regras de saldo, previsão e divisão da casa estão em [regras-de-negocio.md](regras-de-negocio.md).
