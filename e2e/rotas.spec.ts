import { expect, test, type Page } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-11-12T22:00:00'))
})

/** No celular abre a gaveta do menu (se ainda estiver fechada). */
async function menu(page: Page, name: string) {
  const open = page.getByRole('button', { name: 'Abrir menu' })
  if ((await open.isVisible()) && (await open.getAttribute('aria-expanded')) !== 'true') await open.click()
  await page.getByRole('button', { name, exact: true }).click()
}

test('rotas: cada aba tem endereço próprio, o F5 mantém a aba e o voltar do navegador troca', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Olá, Bruno!' })).toBeVisible()

  await menu(page, 'Casa')
  await expect(page).toHaveURL(/\/casa$/)
  await menu(page, 'Metas')
  await expect(page).toHaveURL(/\/metas$/)

  await page.reload()
  await expect(page).toHaveURL(/\/metas$/)
  await expect(page.locator('.goals-page')).toBeVisible()

  await page.goBack()
  await expect(page).toHaveURL(/\/casa$/)
  await expect(page.getByRole('heading', { name: 'Compras para a casa' })).toBeVisible()
})

test('rotas: abrir o endereço direto mostra a aba, e endereço desconhecido cai no início', async ({ page }) => {
  await page.goto('/cartoes')
  await expect(page.getByLabel('Resumo dos cartões')).toBeVisible()

  await page.goto('/nao-existe')
  await expect(page.getByRole('heading', { name: 'Olá, Bruno!' })).toBeVisible()
})
