import { expect, test, type Page } from '@playwright/test'
import type { Balance, Budget, Card, Data, HouseAmount, HouseBill, Transaction } from '../../frontend/src/domain/types'

const DEMO_KEY = 'gastos-casal-demo-v1'

// Relógio fixo em 12/11/2026: faltam 18 dias para o fim de novembro.
test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-11-12T22:00:00'))
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Olá, Bruno!' })).toBeVisible()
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

/** No computador o filtro fica na barra de cima; no celular, na gaveta do menu. */
async function pickCouple(page: Page) {
  const top = page.getByRole('group', { name: 'De quem' }).getByRole('button', { name: 'Casal' })
  if (await top.isVisible()) return top.click()
  await openDrawer(page)
  await page.locator('.sidebar-profile').getByRole('button', { name: 'Casal' }).click()
}

const tx = (fields: Partial<Transaction> & Pick<Transaction, 'date' | 'amount' | 'category'>): Transaction => ({
  id: crypto.randomUUID(),
  person: 'p1',
  description: fields.category,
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

const balance = (person: string, amount: number): Balance => ({
  id: crypto.randomUUID(),
  person,
  amount,
  created_at: '2026-11-10T12:00:00Z',
})

/** Troca os dados do modo local por um cenário montado à mão e recarrega na Visão geral. */
async function loadScenario(
  page: Page,
  scenario: {
    transactions: Transaction[]
    balances?: Balance[]
    budgets?: Budget[]
    cards?: Card[]
    houseBills?: HouseBill[]
    houseAmounts?: HouseAmount[]
  },
) {
  const data: Data = {
    people: [
      { id: 'p1', emails: ['voce@exemplo.com'], name: 'Bruno' },
      { id: 'p2', emails: ['ana@exemplo.com'], name: 'Ana' },
    ],
    balances: scenario.balances ?? [],
    voucherBalances: [],
    flexBalances: [],
    cards: scenario.cards ?? [],
    cardInvoices: [],
    houseBills: scenario.houseBills ?? [],
    houseAmounts: scenario.houseAmounts ?? [],
    transactions: scenario.transactions,
    categories: [],
    shoppingLists: [],
    shoppingItems: [],
    wishlist: [],
    bankAccounts: [],
    budgets: scenario.budgets ?? [],
    goals: [],
    goalContributions: [],
    ignoredBankTransactions: [],
  }
  await page.evaluate(([key, value]) => localStorage.setItem(key, value), [DEMO_KEY, JSON.stringify(data)])
  await page.reload()
  await openOverview(page)
}

test('teto mostra ok, alerta e estourado pelo gasto do casal no mês', async ({ page }) => {
  await loadScenario(page, {
    budgets: [
      { category: 'Lazer', amount: 100 },
      { category: 'Pets', amount: 100 },
      { category: 'Casa', amount: 100 },
    ],
    transactions: [
      // 85% em Lazer, somando as duas pessoas
      tx({ date: '2026-11-03', amount: 60, category: 'Lazer', method: 'debito' }),
      tx({ date: '2026-11-04', amount: 25, category: 'Lazer', person: 'p2' }),
      // 120% em Pets: compra no crédito e conta ainda não paga também contam
      tx({ date: '2026-11-05', amount: 70, category: 'Pets', method: 'credito' }),
      tx({ date: '2026-11-20', amount: 50, category: 'Pets', paid: false }),
      // 50% em Casa: o acerto da casa não conta de novo
      tx({ date: '2026-11-06', amount: 50, category: 'Casa', method: 'debito' }),
      tx({ date: '2026-11-08', amount: 200, category: 'Casa', description: 'Acerto da casa para Ana' }),
    ],
  })

  const box = page.locator('.budget-box')
  const row = (category: string) => box.locator('.budget-row', { hasText: category })
  await expect(row('Lazer')).toHaveAttribute('data-state', 'alert')
  await expect(row('Lazer')).toContainText('R$ 85,00 de R$ 100,00')
  await expect(row('Lazer')).toContainText('Perto do teto')
  await expect(row('Pets')).toHaveAttribute('data-state', 'over')
  await expect(row('Pets')).toContainText('R$ 120,00 de R$ 100,00')
  await expect(row('Pets')).toContainText('Estourado')
  await expect(row('Casa')).toHaveAttribute('data-state', 'ok')
  await expect(row('Casa')).toContainText('R$ 50,00 de R$ 100,00')
})

test('teto de Casa soma as contas da aba Casa do mês pelo valor total', async ({ page }) => {
  await loadScenario(page, {
    budgets: [{ category: 'Casa', amount: 1000 }],
    houseBills: [{ id: 'aluguel', name: 'Aluguel', due_day: 5, share: 0.5, sort: 0 }],
    // só novembro conta; a conta ainda não paga também compromete o teto
    houseAmounts: [
      { bill_id: 'aluguel', month: '2026-11', amount: 750, paid: false },
      { bill_id: 'aluguel', month: '2026-12', amount: 750, paid: false },
    ],
    transactions: [tx({ date: '2026-11-06', amount: 50, category: 'Casa', method: 'debito' })],
  })

  const casa = page.locator('.budget-box .budget-row', { hasText: 'Casa' })
  await expect(casa).toContainText('R$ 800,00 de R$ 1.000,00')
  await expect(casa).toHaveAttribute('data-state', 'alert')
  await page.screenshot({ path: test.info().outputPath('teto-casa-contas.png'), fullPage: true })
})

test('criar, editar e remover teto continua valendo depois de recarregar', async ({ page }) => {
  await openOverview(page)
  const box = page.locator('.budget-box')
  const lazer = box.locator('.budget-row', { hasText: 'Lazer' })

  await box.getByRole('button', { name: 'Adicionar teto' }).click()
  await box.getByLabel('Categoria').selectOption('Lazer')
  await box.getByLabel('Teto no mês').fill('150')
  await box.getByRole('button', { name: 'Salvar' }).click()
  await page.reload()
  await openOverview(page)
  await expect(lazer).toContainText('de R$ 150,00')

  await box.getByRole('button', { name: 'Editar teto de Lazer' }).click()
  await box.getByLabel('Teto no mês').fill('250,50')
  await box.getByRole('button', { name: 'Salvar' }).click()
  await page.reload()
  await openOverview(page)
  await expect(lazer).toContainText('de R$ 250,50')

  await box.getByRole('button', { name: 'Remover teto de Lazer' }).click()
  await page.reload()
  await openOverview(page)
  await expect(box.locator('.budget-row', { hasText: 'Mercado' })).toBeVisible()
  await expect(lazer).toHaveCount(0)
})

test('formulário do teto não oferece Renda e o Esc fecha devolvendo o foco ao botão', async ({ page }) => {
  await openOverview(page)
  const box = page.locator('.budget-box')
  const add = box.getByRole('button', { name: 'Adicionar teto' })

  await add.click()
  await expect(box.getByLabel('Categoria').locator('option', { hasText: 'Lazer' })).toHaveCount(1)
  await expect(box.getByLabel('Categoria').locator('option', { hasText: 'Renda' })).toHaveCount(0)
  await box.getByLabel('Teto no mês').press('Escape')
  await expect(box.locator('.budget-form')).toHaveCount(0)
  await expect(add).toBeFocused()

  const edit = box.getByRole('button', { name: 'Editar teto de Mercado' })
  await edit.click()
  await box.getByLabel('Teto no mês').press('Escape')
  await expect(edit).toBeFocused()
})

test('previsão do fim do mês bate com a conta feita à mão, por pessoa e no casal', async ({ page }) => {
  const card: Card = { id: 'c1', person: 'p1', name: 'Roxinho', style: 'purple', closing_day: 5, due_day: 15, credit_limit: null, sort: 0 }
  await loadScenario(page, {
    cards: [card],
    balances: [balance('p1', 2000), balance('p2', 500)],
    transactions: [
      // depois do saldo informado: sai da conta e entra no ritmo
      tx({ date: '2026-11-11', amount: 120, category: 'Mercado' }),
      // antes do saldo: já está nele, mas entra no ritmo
      tx({ date: '2026-11-05', amount: 60, category: 'Alimentação', method: 'debito', person: 'p2' }),
      // fixo e pago: fora do ritmo
      tx({ date: '2026-11-05', amount: 300, category: 'Educação', is_fixed: true }),
      // conta pendente, entrada a receber e compra no crédito que vence na fatura de novembro
      tx({ date: '2026-11-20', amount: 800, category: 'Casa', description: 'Aluguel', paid: false, created_at: '2026-11-01T12:00:00Z' }),
      tx({
        date: '2026-11-25',
        amount: 1000,
        category: 'Renda',
        description: 'Freela',
        direction: 'in',
        created_at: '2026-11-01T12:00:00Z',
      }),
      tx({ date: '2026-11-02', amount: 90, category: 'Alimentação', method: 'credito', card_id: 'c1' }),
    ],
  })

  // Bruno: 2000 - 120 = 1880 hoje; ritmo 120 / 12 dias = 10 por dia x 18 dias = 180; 1880 + 1000 - 800 - 90 - 180 = 1810
  const box = page.locator('.forecast-box')
  await expect(box.locator('.forecast-phrase')).toHaveText('Se continuar nesse ritmo, sobra R$ 1.810,00')
  const lines = box.locator('.forecast-lines')
  await expect(lines).toContainText('Saldo em conta hojeR$ 1.880,00')
  await expect(lines).toContainText('A receber no mês+ R$ 1.000,00')
  await expect(lines).toContainText('Contas a pagar− R$ 800,00')
  await expect(lines).toContainText('Faturas abertas− R$ 90,00')
  await expect(lines).toContainText('Ritmo de gastos (R$ 10,00/dia)− R$ 180,00')

  // casal: 2380 hoje; ritmo 180 / 12 = 15 por dia x 18 = 270; 2380 + 1000 - 800 - 90 - 270 = 2220
  await pickCouple(page)
  await expect(box.locator('.forecast-phrase')).toHaveText('Se continuar nesse ritmo, sobra R$ 2.220,00')
  await expect(lines).toContainText('Ritmo de gastos (R$ 15,00/dia)− R$ 270,00')

  await page.getByRole('button', { name: 'Mês anterior' }).click()
  await expect(page.locator('.ov-summary h2')).toHaveText('Resumo de outubro')
  await expect(box).toHaveCount(0)
})

test('previsão sem saldo informado pede para informar o saldo', async ({ page }) => {
  await loadScenario(page, { transactions: [tx({ date: '2026-11-03', amount: 40, category: 'Mercado' })] })
  const box = page.locator('.forecast-box')
  await expect(box).toContainText('Informe o saldo em conta em Atualizar saldos, no resumo do mês, para ver a previsão.')
  await expect(box.locator('.forecast-lines')).toHaveCount(0)
})
