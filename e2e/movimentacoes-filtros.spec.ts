import { expect, test, type Page } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-11-12T22:00:00'))
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Olá, Bruno!' })).toBeVisible()
  await openMovements(page)
})

async function openMovements(page: Page) {
  const open = page.getByRole('button', { name: 'Abrir menu' })
  if ((await open.isVisible()) && (await open.getAttribute('aria-expanded')) !== 'true') await open.click()
  await page.getByRole('button', { name: 'Movimentações', exact: true }).click()
}

test('movimentações: busca pela descrição ignora maiúsculas e acentos', async ({ page }) => {
  const rows = page.locator('.movement-row')
  const total = await rows.count()

  await page.getByLabel('Buscar movimentações').fill('FARMACIA')
  await expect(rows).toHaveCount(1)
  await expect(rows.first()).toContainText('Farmácia')
  await expect(page.locator('.movements-filter')).toContainText('1 resultado')

  await page.getByRole('button', { name: 'Limpar filtros' }).click()
  await expect(rows).toHaveCount(total)
  await expect(page.getByLabel('Buscar movimentações')).toHaveValue('')
})

test('movimentações: filtros de categoria, forma e tipo se combinam e avisam quando nada bate', async ({ page }) => {
  const rows = page.locator('.movement-row')

  await page.getByRole('button', { name: /Filtros/ }).click()
  const drawer = page.getByRole('dialog', { name: 'Filtros' })
  await drawer.getByLabel('Categoria').selectOption('Alimentação')
  await drawer.getByLabel('Forma de pagamento').selectOption('credito')
  await drawer.getByRole('button', { name: 'Aplicar filtros' }).click()
  await expect(drawer).toHaveCount(0)
  await expect(rows.first()).toContainText('Alimentação')
  await expect(rows.first()).toContainText('Crédito')
  await expect(page.getByRole('button', { name: 'Filtros · 2' })).toBeVisible()

  await page.getByRole('button', { name: /Filtros/ }).click()
  await page.getByRole('dialog', { name: 'Filtros' }).getByLabel('Tipo').selectOption('in')
  await page.getByRole('button', { name: 'Aplicar filtros' }).click()
  await expect(rows).toHaveCount(0)
  await expect(page.getByText('Nenhuma movimentação com esses filtros.')).toBeVisible()

  await page.getByRole('button', { name: 'Limpar filtros' }).click()
  await expect(page.getByText('Nenhuma movimentação com esses filtros.')).toHaveCount(0)
  await expect(rows.first()).toBeVisible()
})
