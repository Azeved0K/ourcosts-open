import { expect, test } from '@playwright/test'
import { loadScenario, openTab, tx } from './apoio'

const LIGHT = 'conta-luz'

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-11-12T22:00:00'))
  await page.goto('/')
  await loadScenario(page, {
    balances: [{ id: 'saldo', person: 'p1', amount: 1000, created_at: '2026-11-01T12:00:00Z' }],
    houseBills: [{ id: LIGHT, name: 'Luz', due_day: 15, share: 0.5, sort: 0 }],
    houseAmounts: [{ bill_id: LIGHT, month: '2026-11', amount: 140.01, paid: false }],
    transactions: [
      tx({ date: '2026-11-03', description: 'Mercado Bom Preço', amount: 80, category: 'Mercado' }),
      tx({
        date: '2026-11-04',
        description: 'COMPRA MERCADO',
        amount: 80,
        category: 'Mercado',
        duplicate_hint: 'Mercado Bom Preço em 03/11',
      }),
      tx({ date: '2026-11-09', description: 'Pagamento conta de luz', amount: 140.01, category: 'Casa' }),
      tx({ date: '2026-11-09', description: 'Tapete', amount: 60, category: 'Casa' }),
    ],
  })
  await openTab(page, 'Movimentações')
})

test('excluir a repetida pela lista pede confirmação e a faixa some quando não sobra nenhuma', async ({ page }) => {
  const rows = page.locator('.movement-row')
  await expect(page.getByText('2 parecem repetidas')).toBeVisible()
  await page.getByRole('button', { name: 'Ver só elas' }).click()
  await expect(rows).toHaveCount(2)

  const notice = page.getByRole('group', { name: 'Resolver repetida: COMPRA MERCADO' })
  await expect(notice).toContainText('Parece repetida. Mercado Bom Preço em 03/11.')
  page.once('dialog', (dialog) => dialog.dismiss())
  await notice.getByRole('button', { name: 'Excluir esta' }).click()
  await expect(rows).toHaveCount(2)

  page.once('dialog', (dialog) => dialog.accept())
  await notice.getByRole('button', { name: 'Excluir esta' }).click()
  await expect(rows).toHaveCount(1)
  await page.getByRole('button', { name: 'São diferentes' }).click()
  await expect(page.getByText(/parecem? repetida/i)).toHaveCount(0)
  await expect(rows.filter({ hasText: 'Mercado Bom Preço' })).toBeVisible()
  await expect(rows.filter({ hasText: 'COMPRA MERCADO' })).toHaveCount(0)
})

test('é a mesma: a conta da casa fica paga, a movimentação sai e o saldo em conta não muda', async ({ page }) => {
  const balance = page.locator('.ov-summary .ov-mini', { hasText: 'Saldo da conta' })
  await openTab(page, 'Visão geral')
  await expect(balance).toContainText('R$ 639,99')

  await openTab(page, 'Movimentações')
  const notice = page.getByRole('group', { name: 'Resolver repetida: Pagamento conta de luz' })
  await expect(notice).toContainText('Parece a conta da casa. Luz, em Casa.')
  page.once('dialog', (dialog) => dialog.accept())
  await notice.getByRole('button', { name: 'É a mesma' }).click()
  await expect(page.locator('.movement-row', { hasText: 'Pagamento conta de luz' })).toHaveCount(0)

  await openTab(page, 'Casa')
  await expect(page.getByText('1 de 1 pagas')).toBeVisible()
  // 140,01 da conta e 60,00 do tapete: o pagamento deixou de contar em dobro
  await expect(page.locator('.big').first()).toHaveText(/200\s*,01/)
  await openTab(page, 'Visão geral')
  await expect(balance).toContainText('R$ 639,99')
})

test('são diferentes: o aviso da conta da casa não volta depois de recarregar', async ({ page }) => {
  const notice = page.getByRole('group', { name: 'Resolver repetida: Pagamento conta de luz' })
  await notice.getByRole('button', { name: 'São diferentes' }).click()
  await expect(notice).toHaveCount(0)

  await page.reload()
  await expect(page.locator('.movement-row', { hasText: 'Pagamento conta de luz' })).toBeVisible()
  await expect(notice).toHaveCount(0)
  await expect(page.getByText('1 parece repetida')).toBeVisible()
})
