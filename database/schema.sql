-- Esquema completo do OurCosts. Rode inteiro no SQL Editor do Supabase; pode rodar de novo sem duplicar.
-- O casal se cadastra pelo app no primeiro login (função setup_couple, no final).

-- Pessoas do painel: p1 é quem fez o cadastro, p2 é a outra pessoa do casal (não existe quando é uma pessoa só).
create table if not exists people (
  id     text primary key check (id in ('p1', 'p2')),
  emails text[] not null default '{}',  -- todos os e-mails com que a pessoa entra
  name   text not null check (length(trim(name)) between 1 and 40)
);

-- Saldos informados: conta, VR/VA ou Flexível.
create table if not exists balances (
  id         uuid primary key default gen_random_uuid(),
  person     text not null references people(id),
  amount     numeric(12,2) not null,
  kind       text not null default 'account' check (kind in ('account', 'voucher', 'flex')),
  created_by text default (auth.jwt() ->> 'email'),
  created_at timestamptz not null default now()
);

create table if not exists cards (
  id           uuid primary key default gen_random_uuid(),
  person       text not null references people(id),
  name         text not null,
  style        text not null default 'black'
               check (style in ('black', 'orange', 'purple', 'green', 'red', 'blue', 'gold', 'lime', 'forest', 'graphite')),
  closing_day  int check (closing_day between 1 and 31),
  due_day      int check (due_day between 1 and 31),
  credit_limit numeric(12,2),
  sort         int not null default 0,
  created_at   timestamptz not null default now()
);

-- Contas da casa: valor total por mês; share = fração do p1, o p2 fica com o resto.
create table if not exists house_bills (
  id         uuid primary key default gen_random_uuid(),
  name       text not null,
  due_day    int check (due_day between 1 and 31),
  share      numeric(5,4) not null default .5 check (share between 0 and 1),
  sort       int not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists house_amounts (
  bill_id    uuid not null references house_bills(id) on delete cascade,
  month      text not null check (month ~ '^\d{4}-\d{2}$'),
  amount     numeric(12,2) not null,
  paid       boolean not null default false,
  updated_by text default (auth.jwt() ->> 'email'),
  updated_at timestamptz not null default now(),
  primary key (bill_id, month)
);

-- Movimentações: compras, Pix, débitos, entradas e contas previstas.
create table if not exists transactions (
  id                uuid primary key default gen_random_uuid(),
  person            text not null references people(id),
  date              date not null default current_date,
  description       text not null,
  amount            numeric(12,2) not null check (amount > 0),
  direction         text not null default 'out' check (direction in ('out', 'in')),
  method            text not null default 'debito' check (method in ('debito', 'credito', 'pix', 'dinheiro', 'vale')),
  card_id           uuid references cards(id) on delete set null, -- compra no crédito: qual cartão
  category          text not null default 'Outros',
  installment_no    smallint check (installment_no is null or installment_no >= 1), -- parcela atual no crédito
  installment_total smallint check (installment_total is null or installment_total between 2 and 60),
  outside_account   boolean not null default false, -- de outra conta: conta nos meses, mas não no saldo em conta
  paid              boolean not null default true,  -- falso = conta ainda não paga (previsão)
  series_id         uuid,                           -- liga as repetições mensais de um lançamento
  is_fixed          boolean not null default false, -- gasto fixo (faculdade, financiamento...)
  external_id       text unique,                    -- id da transação na Pluggy: impede importar duas vezes
  duplicate_hint    text,                           -- lançamento que a importada parece repetir
  created_by        text default (auth.jwt() ->> 'email'),
  created_at        timestamptz not null default now()
);

create index if not exists transactions_person_date on transactions (person, date desc);
create index if not exists transactions_series on transactions (series_id) where series_id is not null;

-- Fatura do cartão no mês: valor lançado à mão (fora as compras no crédito) e se foi paga.
create table if not exists card_invoices (
  card_id    uuid not null references cards(id) on delete cascade,
  month      text not null check (month ~ '^\d{4}-\d{2}$'),
  amount     numeric(12,2) not null default 0,
  paid       boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (card_id, month)
);

-- Categorias criadas pelo casal (as padrão ficam no app).
create table if not exists categories (
  id         uuid primary key default gen_random_uuid(),
  name       text not null unique check (length(trim(name)) between 1 and 40),
  created_at timestamptz not null default now()
);

-- Caderninho: listas de compras e do que falta em casa.
create table if not exists shopping_lists (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (length(trim(name)) between 1 and 40),
  sort       int not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists shopping_items (
  id         uuid primary key default gen_random_uuid(),
  list_id    uuid not null references shopping_lists(id) on delete cascade,
  name       text not null check (length(trim(name)) between 1 and 80),
  done       boolean not null default false,
  price      numeric(12,2) check (price >= 0), -- quanto foi pago quando o item foi pego
  person     text not null references people(id), -- quem anotou
  created_at timestamptz not null default now()
);

create index if not exists shopping_items_list on shopping_items (list_id, created_at);

-- Assistente: conversas do chat, do casal.
create table if not exists chat_conversations (
  id         uuid primary key default gen_random_uuid(),
  title      text not null check (length(trim(title)) between 1 and 80),
  created_by text default (auth.jwt() ->> 'email'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists chat_messages (
  id              uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references chat_conversations(id) on delete cascade,
  role            text not null check (role in ('user', 'assistant')),
  content         text not null check (length(content) <= 8000),
  proposal        jsonb, -- lançamento proposto pela IA e se foi confirmado
  created_at      timestamptz not null default now()
);

create index if not exists chat_conversations_updated on chat_conversations (updated_at desc);
create index if not exists chat_messages_conversation on chat_messages (conversation_id, created_at);

-- Interesses de compra.
create table if not exists wishlist_items (
  id             uuid primary key default gen_random_uuid(),
  name           text not null check (length(trim(name)) between 1 and 80),
  url            text check (url is null or url ~* '^https?://'),
  store          text not null default 'Outro' check (store in ('TikTok Shop', 'Shopee', 'Mercado Livre', 'Outro')),
  price          numeric(12,2) check (price >= 0), -- valor esperado; ao comprar vira o valor pago
  person         text not null references people(id), -- quem anotou
  bought         boolean not null default false,
  transaction_id uuid references transactions(id) on delete set null, -- movimentação criada na compra
  created_at     timestamptz not null default now()
);

create index if not exists wishlist_items_bought on wishlist_items (bought, created_at);

-- Contas que a Pluggy devolve; person nulo = conta ignorada na importação.
create table if not exists bank_accounts (
  id         text primary key, -- id da conta na Pluggy
  person     text references people(id),
  card_id    uuid references cards(id) on delete set null, -- conta de crédito: qual cartão
  name       text not null,
  kind       text not null check (kind in ('BANK', 'CREDIT')),
  subtype    text,
  created_at timestamptz not null default now()
);

-- Teto de gasto por categoria e metas do casal com os aportes de cada pessoa.
create table if not exists budgets (
  category   text primary key check (length(trim(category)) between 1 and 40),
  amount     numeric(12,2) not null check (amount > 0), -- teto do mês
  updated_at timestamptz not null default now()
);

create table if not exists goals (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (length(trim(name)) between 1 and 80),
  target     numeric(12,2) not null check (target > 0),
  deadline   date, -- nulo = sem prazo
  sort       int not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists goal_contributions (
  id         uuid primary key default gen_random_uuid(),
  goal_id    uuid not null references goals(id) on delete cascade,
  person     text not null references people(id),
  amount     numeric(12,2) not null check (amount <> 0), -- negativo = retirada
  date       date not null,
  created_at timestamptz not null default now()
);

create index if not exists goal_contributions_goal on goal_contributions (goal_id);

-- Movimentações do banco que o casal excluiu: a sincronização não importa de novo.
create table if not exists ignored_bank_transactions (
  external_id text primary key,
  created_at  timestamptz not null default now()
);

create or replace function remember_ignored_bank_transaction() returns trigger
language plpgsql set search_path = public as $$
begin
  insert into ignored_bank_transactions (external_id) values (old.external_id) on conflict do nothing;
  return old;
end $$;

drop trigger if exists transactions_remember_ignored on transactions;
create trigger transactions_remember_ignored
  before delete on transactions
  for each row when (old.external_id is not null)
  execute function remember_ignored_bank_transaction();

-- Listas iniciais do Caderninho (só se ainda não houver nenhuma).
insert into shopping_lists (name, sort)
select v.name, v.sort from (values ('Mercado', 0), ('Falta em casa', 1)) as v(name, sort)
where not exists (select 1 from shopping_lists);

-- Só quem está na tabela people enxerga ou altera qualquer coisa.
create or replace function is_member() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from people p, unnest(p.emails) e
    where lower(e) = lower(auth.jwt() ->> 'email')
  )
$$;

do $$
declare
  t text;
begin
  foreach t in array array[
    'balances', 'cards', 'house_bills', 'house_amounts', 'transactions', 'card_invoices', 'categories',
    'shopping_lists', 'shopping_items', 'chat_conversations', 'chat_messages', 'wishlist_items',
    'bank_accounts', 'budgets', 'goals', 'goal_contributions', 'ignored_bank_transactions'
  ] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists members_all on %I', t);
    execute format('create policy members_all on %I for all to authenticated using (is_member()) with check (is_member())', t);
  end loop;
end $$;

-- people: os membros leem e editam nomes e e-mails; o cadastro é pelo setup_couple e quem começou sozinho pode incluir o p2 depois.
alter table people enable row level security;
drop policy if exists members_read on people;
create policy members_read on people for select to authenticated using (is_member());
drop policy if exists members_update on people;
create policy members_update on people for update to authenticated using (is_member()) with check (is_member());
drop policy if exists members_add_partner on people;
create policy members_add_partner on people for insert to authenticated with check (is_member() and id = 'p2');

-- Diz ao app se o casal já foi cadastrado (a tabela people fica escondida de quem ainda não é membro).
create or replace function couple_ready() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from people)
$$;

-- Primeiro login: quem entra vira p1 e, se informar o nome, cadastra a outra pessoa como p2. Só funciona com a tabela vazia.
create or replace function setup_couple(my_name text, partner_name text default null, partner_email text default null)
returns void
language plpgsql security definer set search_path = public as $$
declare
  my_email text := lower(trim(auth.jwt() ->> 'email'));
  other_email text := nullif(lower(trim(partner_email)), '');
  other_name text := nullif(trim(partner_name), '');
begin
  if my_email is null or my_email = '' then
    raise exception 'Entre com uma conta antes de cadastrar o casal.';
  end if;
  if length(trim(coalesce(my_name, ''))) not between 1 and 40 or length(coalesce(other_name, 'x')) > 40 then
    raise exception 'Os nomes precisam ter de 1 a 40 letras.';
  end if;
  if other_email is not null and other_email = my_email then
    raise exception 'O e-mail da outra pessoa precisa ser diferente do seu.';
  end if;
  if other_name is null and other_email is not null then
    raise exception 'Informe o nome da outra pessoa ou apague o e-mail.';
  end if;
  -- trava a tabela para dois primeiros logins ao mesmo tempo não cadastrarem dois casais
  lock table people in exclusive mode;
  if exists (select 1 from people) then
    raise exception 'O casal já foi cadastrado neste painel.';
  end if;
  insert into people (id, emails, name) values ('p1', array[my_email], trim(my_name));
  if other_name is not null then
    insert into people (id, emails, name) values ('p2', case when other_email is null then '{}'::text[] else array[other_email] end, other_name);
  end if;
end $$;

revoke all on function setup_couple(text, text, text) from public, anon;
grant execute on function setup_couple(text, text, text) to authenticated;
revoke all on function couple_ready() from public, anon;
grant execute on function couple_ready() to authenticated;
