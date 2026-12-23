import { expect, test } from '@playwright/test'
import { loadScenario, openMoreOptions, openTab, pickCouple, tx } from './apoio'

const RENT = 'aluguel'
const INTERNET = 'internet'

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-11-12T22:00:00'))
  await page.goto('/')
})

test('lançamentos: destaca o que falta pagar e, com tudo pago, avisa', async ({ page }) => {
  await loadScenario(page, {
    houseBills: [{ id: RENT, name: 'Aluguel', due_day: 5, share: 0.5, sort: 0 }],
    houseAmounts: [{ bill_id: RENT, month: '2026-11', amount: 900, paid: true }],
    transactions: [
      tx({ date: '2026-11-20', description: 'Academia', amount: 89, category: 'Lazer', paid: false }),
      tx({ date: '2026-11-25', description: 'Freela', amount: 300, category: 'Renda', direction: 'in', paid: false }),
      tx({ date: '2026-11-03', description: 'Mercado', amount: 50, category: 'Mercado' }),
    ],
  })
  await openTab(page, 'Lançamentos')
  const status = page.locator('.entries-status')
  await expect(status).toContainText('Falta pagar 1 · R$ 89,00')
  await expect(status).toContainText('Pago R$ 500,00')
  await expect(page.getByRole('row', { name: /Academia/ })).toContainText('Falta pagar')
  // renda a receber não é conta a pagar
  await expect(page.getByRole('row', { name: /Freela/ })).not.toContainText('Falta pagar')

  await openTab(page, 'Movimentações')
  await page.locator('.movement-row', { hasText: 'Academia' }).click()
  await openMoreOptions(page)
  await page.getByLabel('Já foi pago').check()
  await page.getByRole('button', { name: 'Salvar' }).click()
  await openTab(page, 'Lançamentos')
  await expect(status).toContainText('Tudo pago')
})

test('casa: conta sem valor é avisada e o total com centavo ímpar é igual ao da visão geral', async ({ page }) => {
  await loadScenario(page, {
    houseBills: [
      { id: RENT, name: 'Aluguel', due_day: null, share: 0.5, sort: 0 },
      { id: INTERNET, name: 'Internet', due_day: 12, share: 0.5, sort: 1 },
    ],
    houseAmounts: [{ bill_id: RENT, month: '2026-11', amount: 900.01, paid: true }],
  })
  await openTab(page, 'Casa')
  await expect(page.getByText('1 de 1 pagas · 1 sem valor')).toBeVisible()
  await expect(page.locator('.big').first()).toHaveText(/900\s*,01/)

  await openTab(page, 'Visão geral')
  await expect(page.locator('.ov-house .big').first()).toHaveText(/900\s*,01/)
  await pickCouple(page)
  await expect(page.locator('.ov-expenses')).toContainText('R$ 900,01')
})

test('movimentações: conta, crédito e vale somam o gasto do mês e a fatura sem dia não inventa data', async ({ page, isMobile }) => {
  await loadScenario(page, {
    cards: [{ id: 'cartao', person: 'p1', name: 'Loja', style: 'black', closing_day: null, due_day: null, credit_limit: null, sort: 0 }],
    transactions: [
      tx({ date: '2026-11-03', description: 'Farmácia', amount: 60, category: 'Saúde' }),
      tx({ date: '2026-11-03', description: 'Padaria', amount: 15.5, category: 'Alimentação' }),
      tx({ date: '2026-11-03', description: 'Reembolso', amount: 20, category: 'Renda', direction: 'in' }),
      tx({ date: '2026-11-04', description: 'Tênis', amount: 200, category: 'Compras', method: 'credito', card_id: 'cartao' }),
      tx({ date: '2026-11-05', description: 'Mercado no vale', amount: 40, category: 'Mercado', method: 'vale' }),
    ],
  })
  await openTab(page, 'Movimentações')
  const summary = page.locator('.movements-summary')
  await expect(summary.locator('.big')).toHaveText(/315\s*,50/)
  await expect(summary).toContainText(/Saiu da conta\s*R\$ 75,50/)
  await expect(summary).toContainText(/No crédito\s*R\$ 200,00/)
  await expect(summary).toContainText(/Vale e outras contas\s*R\$ 40,00/)

  const noDueDay = page.locator('.movement-day', { hasText: 'Faturas sem dia de vencimento' })
  await expect(noDueDay.locator('.movement-row')).toContainText('Loja')

  // o total por dia só aparece na tela larga
  if (isMobile) return
  // a entrada conta como movimentação, mas não entra no total gasto do dia
  const day = page.locator('.movement-day', { hasText: 'Farmácia' })
  await expect(day.locator('.movement-day-total')).toHaveText('3 movimentações · − R$ 75,50')
})

test('no celular, o botão de quem troca os números sem abrir o menu', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'no computador a troca fica aberta na barra de cima')
  await loadScenario(page, {
    transactions: [
      tx({ date: '2026-11-03', description: 'Farmácia', amount: 60, category: 'Saúde' }),
      tx({ date: '2026-11-04', description: 'Livro', amount: 30, category: 'Educação', person: 'p2' }),
    ],
  })
  await openTab(page, 'Movimentações')
  const total = page.locator('.movements-summary .big')
  await expect(total).toHaveText(/60\s*,00/)

  await page.getByRole('button', { name: 'De quem: Bruno' }).click()
  await page.getByRole('button', { name: 'Ana', exact: true }).locator('visible=true').click()
  await expect(total).toHaveText(/30\s*,00/)
  await expect(page.getByRole('group', { name: 'Escolher de quem' })).toHaveCount(0)

  await pickCouple(page)
  await expect(total).toHaveText(/90\s*,00/)
})
