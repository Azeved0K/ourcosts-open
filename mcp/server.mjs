// Servidor MCP local do OurCosts (stdio). Grava como o usuário logado; as regras do banco (RLS) valem.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { z } from 'zod'
import { makeClient } from './client.mjs'
import { balanceRow } from './balanceRow.mjs'
import { editMovement } from './editMovement.mjs'
import { findHouseBill, houseAmountRow } from './houseBill.mjs'

const supabase = makeClient()

const CATEGORIES = [
  'Mercado',
  'Alimentação',
  'Transporte',
  'Combustível',
  'Saúde',
  'Casa',
  'Lazer',
  'Compras',
  'Assinaturas',
  'Educação',
  'Financiamentos',
  'Pets',
  'Renda',
  'Outros',
]
const METHODS = ['debito', 'credito', 'pix', 'dinheiro', 'vale']
const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
const money = (n) => brl.format(n)
const today = () => new Date().toLocaleDateString('sv-SE')
const thisMonth = () => today().slice(0, 7)
const addMonths = (m, n) => {
  const [y, mo] = m.split('-').map(Number)
  const total = y * 12 + (mo - 1) + n
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}`
}
const nextMonth = (m) => addMonths(m, 1)
/** Data no mês com o dia pedido, limitado ao último dia do mês. */
const withDay = (m, day) => {
  const last = new Date(Number(m.slice(0, 4)), Number(m.slice(5)), 0).getDate()
  return `${m}-${String(Math.min(day, last)).padStart(2, '0')}`
}
/** Mês da fatura em que cai uma compra no crédito (mesma regra do app). */
const invoiceMonth = (card, date) => {
  const month = date.slice(0, 7)
  if (!card || card.closing_day == null || card.due_day == null) return month
  const closes = Number(date.slice(8)) <= card.closing_day ? month : addMonths(month, 1)
  return card.due_day > card.closing_day ? closes : addMonths(closes, 1)
}
/** Ainda não aconteceu: conta não paga, ou renda com data depois de hoje. */
const isPending = (t) => (t.direction === 'in' ? t.date > today() : !t.paid)
const monthSchema = z
  .string()
  .regex(/^\d{4}-\d{2}$/)
  .optional()
  .describe('Mês no formato AAAA-MM. Padrão: mês atual.')
const personSchema = z.string().optional().describe('Nome da pessoa (ex.: "Ana") ou "casal". Padrão: quem está logado.')

const text = (t) => ({ content: [{ type: 'text', text: t }] })
const fail = (t) => ({ content: [{ type: 'text', text: t }], isError: true })

function check(res) {
  if (res.error) throw new Error(res.error.message)
  return res.data
}

/** Pessoa logada e a lista de pessoas; erro claro se ainda não fez login. */
async function context() {
  const { data } = await supabase.auth.getSession()
  const email = data.session?.user.email
  if (!email) throw new Error('O MCP ainda não está logado. No terminal, dentro da pasta mcp do projeto, rode: npm run login')
  const people = check(await supabase.from('people').select('id,name,emails').order('id'))
  const me = people.find((p) => p.emails.some((e) => e.toLowerCase() === email.toLowerCase()))
  if (!me) throw new Error(`${email} não está autorizado no OurCosts.`)
  return { me, people }
}

/** Resolve "Ana", "eu" ou vazio para o id da pessoa; "casal" vira null (todos). */
function resolvePerson(ctx, name) {
  if (!name || /^(eu|me|mim)$/i.test(name)) return ctx.me.id
  if (/^(casal|todos|ambos)$/i.test(name)) return null
  const norm = (s) =>
    s
      .normalize('NFD')
      .replace(/\p{Diacritic}/gu, '')
      .toLowerCase()
  const found = ctx.people.find((p) => norm(p.name) === norm(name) || norm(p.name).startsWith(norm(name)))
  if (!found) throw new Error(`Pessoa "${name}" não encontrada. Opções: ${ctx.people.map((p) => p.name).join(', ')}, casal.`)
  return found.id
}

const server = new McpServer({ name: 'ourcosts', version: '0.1.0' })

server.registerTool(
  'registrar_movimentacao',
  {
    title: 'Registrar movimentação',
    description:
      'Registra uma compra, Pix, débito ou entrada avulsa na aba Movimentações do OurCosts. ' +
      `Escolha a categoria pela descrição, entre: ${CATEGORIES.join(', ')}, ou uma das personalizadas (veja listar_categorias). ` +
      'Débito, Pix e dinheiro descontam do saldo em conta; crédito vai para a fatura do cartão.',
    inputSchema: {
      descricao: z.string().min(1).describe('O que foi, ex.: "Mercado Bom Preço"'),
      valor: z.number().positive().describe('Valor em reais, ex.: 45.9'),
      forma: z.enum(METHODS).describe('debito, credito, pix, dinheiro ou vale'),
      categoria: z.string().optional().describe('Uma das categorias da lista. Padrão: Outros'),
      data: z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/)
        .optional()
        .describe('AAAA-MM-DD. Padrão: hoje'),
      tipo: z.enum(['saida', 'entrada']).optional().describe('Padrão: saida'),
      cartao: z.string().optional().describe('Nome do cartão quando forma = credito, ex.: "Itaú"'),
      pessoa: personSchema,
      fora_da_conta: z
        .boolean()
        .optional()
        .describe('true quando é de outra conta (ex.: outro banco): conta nos meses, mas não no saldo em conta'),
      pendente: z.boolean().optional().describe('true para conta que ainda vai ser paga (ex.: faculdade do mês). Padrão: já paga'),
      fixo: z.boolean().optional().describe('true para gasto fixo (faculdade, financiamento, consórcio)'),
      repetir_meses: z
        .number()
        .int()
        .min(1)
        .max(60)
        .optional()
        .describe('Repete todo mês por N meses (salário, faculdade); as dos próximos meses ficam pendentes. Padrão: 1'),
    },
  },
  async (a) => {
    try {
      const ctx = await context()
      const person = resolvePerson(ctx, a.pessoa) ?? ctx.me.id
      let card_id = null
      if (a.forma === 'credito' && a.cartao) {
        const cards = check(await supabase.from('cards').select('id,name').eq('person', person).ilike('name', `%${a.cartao}%`))
        if (cards.length === 0) return fail(`Cartão "${a.cartao}" não encontrado para essa pessoa.`)
        card_id = cards[0].id
      }
      const row = {
        person,
        date: a.data ?? today(),
        description: a.descricao.trim(),
        amount: Math.round(a.valor * 100) / 100,
        direction: a.tipo === 'entrada' ? 'in' : 'out',
        method: a.forma,
        card_id,
        category: a.categoria?.trim() || 'Outros',
        is_fixed: !!a.fixo,
        ...(a.fora_da_conta ? { outside_account: true } : {}),
      }
      const repeat = a.repetir_meses ?? 1
      const series_id = repeat > 1 ? crypto.randomUUID() : null
      const rows = Array.from({ length: repeat }, (_, i) => ({
        ...row,
        date: withDay(addMonths(row.date.slice(0, 7), i), Number(row.date.slice(8))),
        paid: i === 0 ? !a.pendente : row.direction === 'in',
        series_id,
      }))
      const saved = check(await supabase.from('transactions').insert(rows).select('id'))
      const sinal = row.direction === 'in' ? '+' : '−'
      const extra = repeat > 1 ? `, repetindo por ${repeat} meses` : ''
      const status = a.pendente ? ' (pendente)' : ''
      return text(
        `Registrado: ${row.description} ${sinal} ${money(row.amount)} (${row.category}, ${row.method}) em ${row.date}${status}${extra}. id=${saved[0].id}`,
      )
    } catch (e) {
      return fail(e.message)
    }
  },
)

server.registerTool(
  'listar_categorias',
  {
    title: 'Listar categorias',
    description: 'Lista as categorias de movimentação: as padrão e as criadas pelo casal na aba Ajustes.',
    inputSchema: {},
    annotations: { readOnlyHint: true },
  },
  async () => {
    try {
      await context()
      const res = await supabase.from('categories').select('name').order('name')
      const custom = res.error ? [] : res.data.map((c) => c.name)
      return text(`Padrão: ${CATEGORIES.join(', ')}\nPersonalizadas: ${custom.length ? custom.join(', ') : 'nenhuma'}`)
    } catch (e) {
      return fail(e.message)
    }
  },
)

server.registerTool(
  'listar_movimentacoes',
  {
    title: 'Listar movimentações',
    description: 'Lista as movimentações de um mês, com total por categoria.',
    inputSchema: { mes: monthSchema, pessoa: personSchema },
    annotations: { readOnlyHint: true },
  },
  async (a) => {
    try {
      const ctx = await context()
      const person = resolvePerson(ctx, a.pessoa)
      const month = a.mes ?? thisMonth()
      let q = supabase
        .from('transactions')
        .select('id,person,date,description,amount,direction,method,category,outside_account,paid,series_id')
        .gte('date', `${month}-01`)
        .lt('date', `${nextMonth(month)}-01`)
        .order('date', { ascending: false })
      if (person) q = q.eq('person', person)
      const rows = check(await q)
      if (rows.length === 0) return text(`Nenhuma movimentação em ${month}.`)
      const byCat = {}
      for (const r of rows) if (r.direction === 'out') byCat[r.category] = (byCat[r.category] ?? 0) + Number(r.amount)
      const lines = rows.map(
        (r) =>
          `${r.date} · ${r.description} · ${r.direction === 'in' ? '+' : '−'}${money(Number(r.amount))} · ${r.category} · ${r.method}${r.outside_account ? ' · fora da conta' : ''}${r.paid === false && isPending(r) ? ' · pendente' : ''}${r.series_id ? ' · todo mês' : ''} · id=${r.id}`,
      )
      const cats = Object.entries(byCat)
        .sort((x, y) => y[1] - x[1])
        .map(([c, v]) => `${c}: ${money(v)}`)
      return text(`Movimentações de ${month}:\n${lines.join('\n')}\n\nSaídas por categoria:\n${cats.join('\n')}`)
    } catch (e) {
      return fail(e.message)
    }
  },
)

server.registerTool(
  'editar_movimentacao',
  {
    title: 'Editar movimentação',
    description:
      'Altera uma movimentação pelo id (veja o id em listar_movimentacoes). Só muda os campos informados; os outros ficam como estão. ' +
      'Para passar uma compra para o cartão, informe forma = credito e o nome do cartão.',
    inputSchema: {
      id: z.string().uuid(),
      descricao: z.string().min(1).optional().describe('Novo texto da movimentação'),
      valor: z.number().positive().optional().describe('Novo valor em reais'),
      forma: z.enum(METHODS).optional().describe('debito, credito, pix, dinheiro ou vale'),
      categoria: z.string().optional().describe('Uma das categorias da lista'),
      data: z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/)
        .optional()
        .describe('AAAA-MM-DD'),
      tipo: z.enum(['saida', 'entrada']).optional(),
      cartao: z.string().optional().describe('Nome do cartão, só vale quando a forma é credito'),
      pessoa: z.string().optional().describe('Nome da pessoa dona da movimentação (não aceita "casal")'),
      fora_da_conta: z
        .boolean()
        .optional()
        .describe('true marca como de outra conta (ex.: outro banco), fora do saldo em conta; false desmarca'),
    },
  },
  async (a) => {
    try {
      const ctx = await context()
      const { row: r, error } = await editMovement({ supabase, ctx, resolvePerson, args: a })
      if (error) return fail(error)
      const sinal = r.direction === 'in' ? '+' : '−'
      return text(`Atualizada: ${r.description} ${sinal} ${money(Number(r.amount))} (${r.category}, ${r.method}) em ${r.date}.`)
    } catch (e) {
      return fail(e.message)
    }
  },
)

server.registerTool(
  'excluir_movimentacao',
  {
    title: 'Excluir movimentação',
    description: 'Exclui uma movimentação pelo id (veja o id em listar_movimentacoes). Confirme com o usuário antes.',
    inputSchema: { id: z.string().uuid() },
    annotations: { destructiveHint: true },
  },
  async (a) => {
    try {
      await context()
      const rows = check(await supabase.from('transactions').delete().eq('id', a.id).select('description'))
      return rows.length ? text(`Excluída: ${rows[0].description}`) : fail('Movimentação não encontrada.')
    } catch (e) {
      return fail(e.message)
    }
  },
)

/** Contas do mês de uma pessoa ou do casal: movimentações previstas (repetem, fixas ou pendentes), faturas e parte na casa. */
async function monthBills(person, month) {
  let q = supabase
    .from('transactions')
    .select('id,person,date,description,amount,direction,method,card_id,paid,series_id,is_fixed')
    .gte('date', `${month}-01`)
    .lt('date', `${nextMonth(month)}-01`)
  if (person) q = q.eq('person', person)
  const tx = check(await q)
  const out = []
  for (const t of tx) {
    // crédito entra pela fatura; entrada no vale não passa pela conta
    if (t.method === 'credito' || (t.direction === 'in' && t.method === 'vale')) continue
    if (!t.series_id && !t.is_fixed && !isPending(t)) continue
    out.push({
      kind: t.direction === 'in' ? 'income' : 'expense',
      ref: { transaction_id: t.id },
      name: t.description,
      due: Number(t.date.slice(8)),
      amount: Number(t.amount),
      paid: !isPending(t),
    })
  }
  let cq = supabase.from('cards').select('id,name,person,closing_day,due_day')
  if (person) cq = cq.eq('person', person)
  const cards = check(await cq)
  if (cards.length > 0) {
    const ids = cards.map((c) => c.id)
    const invoices = check(await supabase.from('card_invoices').select('card_id,amount,paid').eq('month', month).in('card_id', ids))
    const credit = check(
      await supabase
        .from('transactions')
        .select('card_id,date,amount,direction')
        .eq('method', 'credito')
        .in('card_id', ids)
        .gte('date', `${addMonths(month, -2)}-01`)
        .lt('date', `${nextMonth(month)}-01`),
    )
    for (const card of cards) {
      const inv = invoices.find((i) => i.card_id === card.id)
      const charges = credit
        .filter((t) => t.card_id === card.id && invoiceMonth(card, t.date) === month)
        .reduce((s, t) => s + (t.direction === 'in' ? -1 : 1) * Number(t.amount), 0)
      const amount = Math.round(((inv ? Number(inv.amount) : 0) + charges) * 100) / 100
      if (amount === 0) continue
      out.push({
        kind: 'expense',
        ref: { card_id: card.id },
        name: `Fatura ${card.name}`,
        due: card.due_day,
        amount,
        paid: inv?.paid ?? false,
      })
    }
  }
  const bills = check(await supabase.from('house_bills').select('id,name,due_day,share'))
  const house = check(await supabase.from('house_amounts').select('bill_id,amount,paid').eq('month', month))
  for (const h of house) {
    const bill = bills.find((b) => b.id === h.bill_id)
    if (!bill) continue
    const pct = person == null ? 1 : person === 'p1' ? Number(bill.share) : 1 - Number(bill.share)
    if (pct <= 0) continue
    out.push({
      kind: 'expense',
      ref: { bill_id: bill.id },
      name: `${bill.name} (casa)`,
      due: bill.due_day,
      amount: Math.round(Number(h.amount) * pct * 100) / 100,
      paid: h.paid,
    })
  }
  return out.sort((x, y) => (x.due ?? 99) - (y.due ?? 99))
}

server.registerTool(
  'contas_pendentes',
  {
    title: 'Contas pendentes do mês',
    description: 'Lista as contas ainda não pagas do mês (lançamentos e parte nas contas da casa).',
    inputSchema: { mes: monthSchema, pessoa: personSchema },
    annotations: { readOnlyHint: true },
  },
  async (a) => {
    try {
      const ctx = await context()
      const month = a.mes ?? thisMonth()
      const list = (await monthBills(resolvePerson(ctx, a.pessoa), month)).filter((b) => b.kind === 'expense' && !b.paid)
      if (list.length === 0) return text(`Nenhuma conta pendente em ${month}.`)
      const total = list.reduce((s, b) => s + b.amount, 0)
      return text(
        `Pendentes em ${month} (${money(total)}):\n` +
          list.map((b) => `${b.due ? `dia ${String(b.due).padStart(2, '0')}` : 'sem data'} · ${b.name} · ${money(b.amount)}`).join('\n'),
      )
    } catch (e) {
      return fail(e.message)
    }
  },
)

server.registerTool(
  'marcar_conta_paga',
  {
    title: 'Marcar conta como paga',
    description: 'Marca como paga uma conta do mês pelo nome (busca aproximada). Se houver mais de uma, devolve as opções.',
    inputSchema: { conta: z.string().min(2).describe('Parte do nome, ex.: "faculdade"'), mes: monthSchema, pessoa: personSchema },
  },
  async (a) => {
    try {
      const ctx = await context()
      const month = a.mes ?? thisMonth()
      const norm = (s) =>
        s
          .normalize('NFD')
          .replace(/\p{Diacritic}/gu, '')
          .toLowerCase()
      const matches = (await monthBills(resolvePerson(ctx, a.pessoa), month)).filter(
        (b) => b.kind === 'expense' && !b.paid && norm(b.name).includes(norm(a.conta)),
      )
      if (matches.length === 0) return fail(`Nenhuma conta com "${a.conta}" em ${month}.`)
      if (matches.length > 1) return fail(`Mais de uma conta encontrada, seja mais específico: ${matches.map((m) => m.name).join(' | ')}`)
      const [m] = matches
      if (m.ref.transaction_id) {
        // pagar agora: entra no saldo em conta a partir deste momento
        check(
          await supabase.from('transactions').update({ paid: true, created_at: new Date().toISOString() }).eq('id', m.ref.transaction_id),
        )
      } else if (m.ref.card_id) {
        check(await supabase.from('card_invoices').upsert({ card_id: m.ref.card_id, month, paid: true }, { onConflict: 'card_id,month' }))
      } else check(await supabase.from('house_amounts').update({ paid: true }).eq('bill_id', m.ref.bill_id).eq('month', month))
      return text(`Marcada como paga: ${m.name} (${money(m.amount)}) em ${month}.`)
    } catch (e) {
      return fail(e.message)
    }
  },
)

server.registerTool(
  'lancar_fatura',
  {
    title: 'Lançar valor da fatura',
    description:
      'Define o valor da fatura de um cartão num mês, além das compras no crédito já registradas (o mesmo campo da aba Cartões).',
    inputSchema: { cartao: z.string().min(2).describe('Nome do cartão, ex.: "Itaú"'), valor: z.number().positive(), mes: monthSchema },
  },
  async (a) => {
    try {
      await context()
      const month = a.mes ?? thisMonth()
      const cards = check(await supabase.from('cards').select('id,name').ilike('name', `%${a.cartao}%`))
      if (cards.length !== 1)
        return fail(cards.length ? `Mais de um cartão: ${cards.map((c) => c.name).join(', ')}` : `Cartão "${a.cartao}" não encontrado.`)
      check(
        await supabase
          .from('card_invoices')
          .upsert({ card_id: cards[0].id, month, amount: Math.round(a.valor * 100) / 100 }, { onConflict: 'card_id,month' }),
      )
      return text(`Fatura do ${cards[0].name} em ${month}: ${money(a.valor)}.`)
    } catch (e) {
      return fail(e.message)
    }
  },
)

server.registerTool(
  'listar_contas_casa',
  {
    title: 'Listar contas da casa',
    description: 'Contas da aba Casa (aluguel, luz, internet...) com o valor total do mês, se foi paga e a parte de cada pessoa.',
    inputSchema: { mes: monthSchema },
    annotations: { readOnlyHint: true },
  },
  async (a) => {
    try {
      const ctx = await context()
      const month = a.mes ?? thisMonth()
      const bills = check(await supabase.from('house_bills').select('id,name,due_day,share').order('sort'))
      if (bills.length === 0) return text('Nenhuma conta cadastrada na aba Casa.')
      const amounts = check(await supabase.from('house_amounts').select('bill_id,amount,paid').eq('month', month))
      const [p1, p2] = ctx.people
      const lines = bills.map((b) => {
        const h = amounts.find((x) => x.bill_id === b.id)
        const share = Number(b.share)
        const parts = `${p1.name} ${Math.round(share * 100)}% · ${p2.name} ${Math.round((1 - share) * 100)}%`
        const value = h ? `${money(Number(h.amount))}${h.paid ? ' · paga' : ' · pendente'}` : 'sem valor no mês'
        return `${b.name}${b.due_day ? ` (dia ${b.due_day})` : ''} · ${value} · ${parts}`
      })
      return text(`Contas da casa em ${month}:\n${lines.join('\n')}`)
    } catch (e) {
      return fail(e.message)
    }
  },
)

server.registerTool(
  'editar_conta_casa',
  {
    title: 'Editar conta da casa no mês',
    description:
      'Muda o valor total de uma conta da aba Casa num mês (ex.: aluguel com desconto) e/ou marca como paga. O que não for informado fica como está.',
    inputSchema: {
      conta: z.string().min(2).describe('Nome da conta, ex.: "Aluguel"'),
      mes: monthSchema,
      valor: z.number().positive().optional().describe('Novo valor total da conta no mês, em reais'),
      paga: z.boolean().optional().describe('true marca como paga; false volta para pendente'),
    },
  },
  async (a) => {
    try {
      await context()
      const month = a.mes ?? thisMonth()
      const bills = check(await supabase.from('house_bills').select('id,name').order('sort'))
      const found = findHouseBill(bills, a.conta)
      if (found.error) return fail(found.error)
      const previous = check(
        await supabase.from('house_amounts').select('amount,paid').eq('bill_id', found.bill.id).eq('month', month).maybeSingle(),
      )
      const built = houseAmountRow(found.bill.id, month, a, previous)
      if (built.error) return fail(built.error)
      check(await supabase.from('house_amounts').upsert(built.row, { onConflict: 'bill_id,month' }))
      const before = previous ? ` (antes ${money(Number(previous.amount))})` : ''
      return text(`${found.bill.name} em ${month}: ${money(built.row.amount)}${before}, ${built.row.paid ? 'paga' : 'pendente'}.`)
    } catch (e) {
      return fail(e.message)
    }
  },
)

server.registerTool(
  'registrar_saldo',
  {
    title: 'Registrar saldo da conta, do VR ou do Flexível',
    description:
      'Informa quanto tem agora na conta (padrão) ou no VR (tipo = vr) ou no Flexível (tipo = flexivel). Atualiza os saldos do resumo do mês.',
    inputSchema: {
      valor: z.number().describe('Saldo atual em reais'),
      tipo: z
        .enum(['conta', 'vr', 'flexivel'])
        .optional()
        .describe('conta (padrão), vr (vale refeição e alimentação) ou flexivel (vale combustível)'),
      pessoa: personSchema,
    },
  },
  async (a) => {
    try {
      const ctx = await context()
      const person = resolvePerson(ctx, a.pessoa) ?? ctx.me.id
      check(await supabase.from('balances').insert(balanceRow(person, a.valor, a.tipo)))
      return text(`Saldo ${a.tipo ?? 'conta'} registrado: ${money(a.valor)}.`)
    } catch (e) {
      return fail(e.message)
    }
  },
)

server.registerTool(
  'resumo_do_mes',
  {
    title: 'Resumo do mês',
    description: 'Renda, contas, pendências, saldo previsto e gastos do extrato no mês.',
    inputSchema: { mes: monthSchema, pessoa: personSchema },
    annotations: { readOnlyHint: true },
  },
  async (a) => {
    try {
      const ctx = await context()
      const person = resolvePerson(ctx, a.pessoa)
      const month = a.mes ?? thisMonth()
      const bills = await monthBills(person, month)
      let q = supabase
        .from('transactions')
        .select('date,amount,direction,method,paid,series_id,is_fixed')
        .gte('date', `${month}-01`)
        .lt('date', `${nextMonth(month)}-01`)
      if (person) q = q.eq('person', person)
      const tx = check(await q)
      const sum = (list) => list.reduce((s, x) => s + Number(x.amount), 0)
      // avulsas já aconteceram e não estão em bills; crédito entra pela fatura e entrada no vale fica de fora
      const loose = tx.filter(
        (t) => t.method !== 'credito' && !(t.direction === 'in' && t.method === 'vale') && !t.series_id && !t.is_fixed && !isPending(t),
      )
      const income = sum(bills.filter((b) => b.kind === 'income')) + sum(loose.filter((t) => t.direction === 'in'))
      const expenses = sum(bills.filter((b) => b.kind === 'expense')) + sum(loose.filter((t) => t.direction === 'out'))
      const pending = sum(bills.filter((b) => b.kind === 'expense' && !b.paid))
      const spent = sum(tx.filter((t) => t.direction === 'out' && !isPending(t)))
      const who = person ? ctx.people.find((p) => p.id === person).name : 'Casal'
      return text(
        `${who} · ${month}\nRenda: ${money(income)}\nContas do mês: ${money(expenses)} (pendente: ${money(pending)})\n` +
          `Saldo previsto: ${money(income - expenses)}\nGasto no extrato (movimentações): ${money(spent)}`,
      )
    } catch (e) {
      return fail(e.message)
    }
  },
)

await server.connect(new StdioServerTransport())
