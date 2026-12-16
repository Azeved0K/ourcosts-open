import { expect, test, type Page } from '@playwright/test'
import type { Budget, Data, GoalContribution, Transaction } from '../../frontend/src/domain/types'

const DEMO_KEY = 'gastos-casal-demo-v1'
const GOAL_ID = 'meta-viagem'

// Relógio fixo em 12/11/2026: o mês atual é novembro e o último mês fechado é outubro.
test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-11-12T22:00:00'))
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Olá, Bruno!' })).toBeVisible()
  await loadScenario(page)
})

/** No celular abre a gaveta do menu (se ainda estiver fechada). */
async function openDrawer(page: Page) {
  const open = page.getByRole('button', { name: 'Abrir menu' })
  if ((await open.isVisible()) && (await open.getAttribute('aria-expanded')) !== 'true') await open.click()
}

async function openOverview(page: Page) {
  await openDrawer(page)
  await page.getByRole('button', { name: 'Visão geral', exact: true }).click()
  await expect(page.locator('.ov-summary')).toBeVisible()
}

async function pickCouple(page: Page) {
  await openDrawer(page)
  await page.getByRole('button', { name: 'Casal', exact: true }).locator('visible=true').first().click()
}

const tx = (fields: Partial<Transaction> & Pick<Transaction, 'date' | 'amount' | 'category' | 'description'>): Transaction => ({
  id: crypto.randomUUID(),
  person: 'p1',
  direction: 'out',
  method: 'pix',
  card_id: null,
  installment_no: null,
  installment_total: null,
  created_at: `${fields.date}T12:00:00Z`,
  paid: true,
  series_id: null,
  is_fixed: false,
  ...fields,
})

const contribution = (person: string, amount: number, date: string): GoalContribution => ({
  id: crypto.randomUUID(),
  goal_id: GOAL_ID,
  person,
  amount,
  date,
  created_at: `${date}T12:00:00Z`,
})

const transactions: Transaction[] = [
  // assinaturas: Netflix em 3 meses seguidos e Spotify (da Ana) em 2
  tx({ date: '2026-09-10', description: 'Netflix', amount: 55.9, category: 'Assinaturas' }),
  tx({ date: '2026-10-10', description: 'NETFLIX.COM', amount: 55.9, category: 'Assinaturas' }),
  tx({ date: '2026-11-10', description: 'Netflix', amount: 55.9, category: 'Assinaturas' }),
  tx({ date: '2026-10-15', description: 'Spotify', amount: 21.9, category: 'Assinaturas', person: 'p2' }),
  tx({ date: '2026-11-15', description: 'Spotify', amount: 21.9, category: 'Assinaturas', person: 'p2' }),
  // não são assinatura: compra de valor parecido num mês só, parcela e valor que variou mais de 15%
  tx({ date: '2026-10-20', description: 'Fone bluetooth', amount: 55, category: 'Compras' }),
  tx({
    date: '2026-09-08',
    description: 'Celular Samsung',
    amount: 400,
    category: 'Compras',
    method: 'credito',
    installment_no: 1,
    installment_total: 10,
  }),
  tx({
    date: '2026-10-08',
    description: 'Celular Samsung',
    amount: 400,
    category: 'Compras',
    method: 'credito',
    installment_no: 2,
    installment_total: 10,
  }),
  tx({
    date: '2026-11-08',
    description: 'Celular Samsung',
    amount: 400,
    category: 'Compras',
    method: 'credito',
    installment_no: 3,
    installment_total: 10,
  }),
  tx({ date: '2026-09-02', description: 'Academia Smart', amount: 100, category: 'Outros' }),
  tx({ date: '2026-10-02', description: 'Academia Smart', amount: 130, category: 'Outros' }),
  tx({ date: '2026-11-02', description: 'Academia Smart', amount: 100, category: 'Outros' }),
  // outubro contra setembro: Mercado +220, Lazer +180, Compras +55, Alimentação +50, Transporte caiu
  tx({ date: '2026-10-05', description: 'Salário', amount: 5000, category: 'Renda', direction: 'in' }),
  tx({ date: '2026-10-05', description: 'Salário', amount: 3000, category: 'Renda', direction: 'in', person: 'p2' }),
  tx({ date: '2026-09-12', description: 'Atacadão', amount: 400, category: 'Mercado' }),
  tx({ date: '2026-10-12', description: 'Mercado Bom Preço', amount: 620, category: 'Mercado', person: 'p2' }),
  tx({ date: '2026-09-18', description: 'Show', amount: 100, category: 'Lazer' }),
  tx({ date: '2026-10-18', description: 'Cinema e jantar', amount: 280, category: 'Lazer' }),
  tx({ date: '2026-09-22', description: 'Pizzaria', amount: 300, category: 'Alimentação' }),
  tx({ date: '2026-10-22', description: 'Restaurante', amount: 350, category: 'Alimentação' }),
  tx({ date: '2026-09-25', description: 'Uber', amount: 200, category: 'Transporte' }),
  tx({ date: '2026-10-25', description: 'Posto', amount: 150, category: 'Transporte' }),
  tx({ date: '2026-10-26', description: 'Farmácia', amount: 30, category: 'Saúde' }),
]

const budgets: Budget[] = [
  { category: 'Mercado', amount: 500 },
  { category: 'Lazer', amount: 300 },
]

/** Troca os dados do modo local pelo cenário de setembro a novembro de 2026 e abre a Visão geral. */
async function loadScenario(page: Page) {
  const data: Data = {
    people: [
      { id: 'p1', emails: ['voce@exemplo.com'], name: 'Bruno' },
      { id: 'p2', emails: ['ana@exemplo.com'], name: 'Ana' },
    ],
    balances: [],
    voucherBalances: [],
    flexBalances: [],
    cards: [],
    cardInvoices: [],
    houseBills: [],
    houseAmounts: [],
    transactions,
    categories: [],
    shoppingLists: [],
    shoppingItems: [],
    wishlist: [],
    bankAccounts: [],
    budgets,
    goals: [{ id: GOAL_ID, name: 'Viagem', target: 3000, deadline: null, sort: 0, created_at: '2026-09-01T12:00:00Z' }],
    // outubro: 200 do Bruno, 150 da Ana menos uma retirada de 50; o aporte de novembro fica fora
    goalContributions: [
      contribution('p1', 200, '2026-10-05'),
      contribution('p2', 150, '2026-10-20'),
      contribution('p2', -50, '2026-10-25'),
      contribution('p1', 999, '2026-11-05'),
    ],
  }
  await page.evaluate(([key, value]) => localStorage.setItem(key, value), [DEMO_KEY, JSON.stringify(data)])
  await page.reload()
  await openOverview(page)
}

test('assinaturas lista só as cobranças repetidas e soma o total por mês e por ano', async ({ page }) => {
  const box = page.locator('.subs')
  // filtro do Bruno: só a Netflix
  await expect(box.locator('.subs-item')).toHaveCount(1)
  await expect(box.locator('.subs-item')).toContainText('Netflix')
  await expect(box.locator('.subs-item')).toContainText('R$ 55,90')
  await expect(box.locator('.subs-item')).toContainText('nov 26')
  await expect(box.locator('.subs-monthly')).toHaveText('R$ 55,90')
  await expect(box.locator('.subs-yearly')).toHaveText('R$ 670,80')
  for (const name of ['Fone bluetooth', 'Celular Samsung', 'Academia Smart']) await expect(box).not.toContainText(name)

  await pickCouple(page)
  await expect(box.locator('.subs-item')).toHaveCount(2)
  await expect(box).toContainText('Spotify')
  await expect(box.locator('.subs-monthly')).toHaveText('R$ 77,80')
  await expect(box.locator('.subs-yearly')).toHaveText('R$ 933,60')

  // em setembro a janela (junho a setembro) só tem uma cobrança de cada
  await page.getByRole('button', { name: 'Mês anterior' }).click()
  await page.getByRole('button', { name: 'Mês anterior' }).click()
  await expect(box).toContainText('Nenhuma cobrança repetida encontrada')
  await page.screenshot({ path: 'test-results/assinaturas-fechamento/assinaturas.png', fullPage: true })
})

test('acerto da casa em dois meses com valores parecidos não aparece como assinatura', async ({ page }) => {
  const settles: Transaction[] = [
    tx({ date: '2026-10-28', description: 'Acerto da casa para Ana', amount: 190, category: 'Casa' }),
    tx({ date: '2026-10-28', description: 'Acerto da casa de Bruno', amount: 190, category: 'Casa', direction: 'in', person: 'p2' }),
    tx({ date: '2026-11-11', description: 'Acerto da casa para Ana', amount: 200, category: 'Casa' }),
    tx({ date: '2026-11-11', description: 'Acerto da casa de Bruno', amount: 200, category: 'Casa', direction: 'in', person: 'p2' }),
  ]
  await page.evaluate(
    ([key, extra]) => {
      const saved = JSON.parse(localStorage.getItem(key) ?? '{}')
      saved.transactions = [...saved.transactions, ...JSON.parse(extra)]
      localStorage.setItem(key, JSON.stringify(saved))
    },
    [DEMO_KEY, JSON.stringify(settles)],
  )
  await page.reload()
  await openOverview(page)

  const box = page.locator('.subs')
  await expect(box.locator('.subs-item')).toHaveCount(1)
  await expect(box).not.toContainText('Acerto da casa')
  await expect(box.locator('.subs-monthly')).toHaveText('R$ 55,90')
  await page.screenshot({ path: test.info().outputPath('assinaturas-sem-acerto.png'), fullPage: true })
})

test('mercado e posto repetidos com valor parecido não aparecem como assinatura', async ({ page }) => {
  const everyday: Transaction[] = [
    tx({ date: '2026-10-14', description: 'FULANO DE TAL', amount: 18, category: 'Mercado' }),
    tx({ date: '2026-11-03', description: 'FULANO DE TAL', amount: 18, category: 'Mercado' }),
    tx({ date: '2026-10-06', description: 'POSTO CENTRAL', amount: 80, category: 'Combustível' }),
    tx({ date: '2026-11-06', description: 'POSTO CENTRAL', amount: 80, category: 'Combustível' }),
  ]
  await page.evaluate(
    ([key, extra]) => {
      const saved = JSON.parse(localStorage.getItem(key) ?? '{}')
      saved.transactions = [...saved.transactions, ...JSON.parse(extra)]
      localStorage.setItem(key, JSON.stringify(saved))
    },
    [DEMO_KEY, JSON.stringify(everyday)],
  )
  await page.reload()
  await openOverview(page)

  const box = page.locator('.subs')
  await expect(box.locator('.subs-item')).toHaveCount(1)
  await expect(box).not.toContainText('FULANO DE TAL')
  await expect(box).not.toContainText('POSTO CENTRAL')
  await page.screenshot({ path: test.info().outputPath('assinaturas-sem-consumo.png'), fullPage: true })
})

test('fechamento de outubro mostra os números do mês e leva ao assistente com a pergunta pronta', async ({ page }) => {
  await pickCouple(page)
  const review = page.locator('.review')
  await expect(review.locator('h2')).toHaveText('Fechamento de outubro')
  await expect(review.locator('.review-income')).toHaveText('R$ 8.000,00')
  await expect(review.locator('.review-expenses')).toHaveText('R$ 1.692,80')
  await expect(review.locator('.review-result')).toHaveText('R$ 6.307,20')

  const grown = review.locator('.review-grown li')
  await expect(grown).toHaveCount(3)
  await expect(grown.nth(0)).toContainText('Mercado')
  await expect(grown.nth(0)).toContainText('+R$ 220,00')
  await expect(grown.nth(1)).toContainText('Lazer')
  await expect(grown.nth(1)).toContainText('+R$ 180,00')
  await expect(grown.nth(2)).toContainText('Compras')
  await expect(grown.nth(2)).toContainText('+R$ 55,00')

  const over = review.locator('.review-over li')
  await expect(over).toHaveCount(1)
  await expect(over).toContainText('Mercado')
  await expect(over).toContainText('R$ 620,00 de R$ 500,00')

  const goals = review.locator('.review-goals')
  await expect(goals.locator('strong')).toHaveText('R$ 300,00')
  await expect(goals).toContainText('Bruno: R$ 200,00')
  await expect(goals).toContainText('Ana: R$ 100,00')
  await page.screenshot({ path: 'test-results/assinaturas-fechamento/fechamento.png', fullPage: true })

  await review.getByRole('button', { name: 'Conversar com o assistente' }).click()
  const question = page.getByLabel('Sua pergunta')
  await expect(question).toHaveValue(/^Me ajude a analisar o fechamento de outubro de 2026 do casal: /)
  await expect(question).toHaveValue(/entrou R\$ 8\.000,00, saiu R\$ 1\.692,80 e o resultado foi R\$ 6\.307,20/)
  await expect(question).toHaveValue(/Mercado \(\+R\$ 220,00\)/)
})

test('fechamento usa o mês selecionado quando ele já passou', async ({ page }) => {
  const review = page.locator('.review')
  await page.getByRole('button', { name: 'Mês anterior' }).click()
  await expect(review.locator('h2')).toHaveText('Fechamento de outubro')
  await page.getByRole('button', { name: 'Mês anterior' }).click()
  await expect(review.locator('h2')).toHaveText('Fechamento de setembro')
  // só o Bruno em setembro: Netflix, Celular no crédito (fora do Saiu, vai na fatura), Academia, Atacadão, Show, Pizzaria e Uber
  await expect(review.locator('.review-expenses')).toHaveText('R$ 1.155,90')
})
