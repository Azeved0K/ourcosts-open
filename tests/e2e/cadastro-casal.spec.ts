import { expect, test, type Page } from '@playwright/test'

const DEMO_KEY = 'gastos-casal-demo-v1'

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-11-12T22:00:00'))
})

/** No celular abre a gaveta do menu (se ainda estiver fechada). */
async function menu(page: Page, name: string) {
  const open = page.getByRole('button', { name: 'Abrir menu' })
  if ((await open.isVisible()) && (await open.getAttribute('aria-expanded')) !== 'true') await open.click()
  await page.getByRole('button', { name, exact: true }).click()
}

/** Abre o app com os dados locais trocados antes do primeiro carregamento. */
async function openWith(page: Page, saved: object) {
  await page.addInitScript(
    ([key, value]) => {
      if (!sessionStorage.getItem('dados-trocados')) {
        localStorage.setItem(key, value)
        sessionStorage.setItem('dados-trocados', '1')
      }
    },
    [DEMO_KEY, JSON.stringify(saved)],
  )
  await page.goto('/')
}

test('cadastro do casal: sem pessoas o app pede os nomes, valida e abre o painel com eles', async ({ page }) => {
  await openWith(page, { people: [] })
  const form = page.getByRole('form', { name: 'Cadastro do casal' })
  await expect(form).toBeVisible()

  await form.getByRole('button', { name: 'Começar' }).click()
  await expect(form.getByRole('alert')).toHaveText('Informe o seu nome.')

  await form.getByLabel('Seu nome').fill('João')
  await form.getByLabel('Nome da outra pessoa').fill('Carla')
  await form.getByLabel('E-mail Google da outra pessoa (opcional)').fill('carla')
  await form.getByRole('button', { name: 'Começar' }).click()
  await expect(form.getByRole('alert')).toContainText('E-mail inválido')

  await form.getByLabel('E-mail Google da outra pessoa (opcional)').fill('carla@gmail.com')
  await form.getByRole('button', { name: 'Começar' }).click()
  await expect(page.getByRole('heading', { name: 'Olá, João!' })).toBeVisible()

  // o cadastro fica salvo
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Olá, João!' })).toBeVisible()
  await page.goto('/ajustes')
  await expect(page.getByRole('form', { name: 'Dados de Carla' })).toBeVisible()
})

test('ajustes: troca o nome da pessoa e não deixa tirar o próprio e-mail', async ({ page }) => {
  await page.goto('/ajustes')
  const me = page.getByRole('form', { name: 'Dados de Bruno' })
  await me.getByLabel('E-mails Google que entram no painel').fill('outro@gmail.com')
  await me.getByRole('button', { name: 'Salvar' }).click()
  await expect(page.getByRole('alert')).toContainText('senão você perde o acesso')

  const partner = page.getByRole('form', { name: 'Dados de Ana' })
  await partner.getByLabel('Nome').fill('Aninha')
  await partner.getByRole('button', { name: 'Salvar' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Salvo.' })).toBeVisible()

  await page.reload()
  await expect(page.getByRole('form', { name: 'Dados de Aninha' })).toBeVisible()
})

test('banco vazio: todas as abas abrem sem dados e sem quebrar', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await openWith(page, {
    people: [
      { id: 'p1', emails: ['voce@exemplo.com'], name: 'Bruno' },
      { id: 'p2', emails: [], name: 'Ana' },
    ],
    transactions: [],
    houseBills: [],
    houseAmounts: [],
    cardInvoices: [],
    cards: [],
    balances: [],
  })
  await expect(page.getByRole('heading', { name: 'Olá, Bruno!' })).toBeVisible()
  for (const tab of ['Visão geral', 'Movimentações', 'Lançamentos', 'Cartões', 'Casa', 'Caderninho', 'Interesses', 'Metas', 'Ajustes']) {
    await menu(page, tab)
    await expect(page.locator('main')).not.toBeEmpty()
  }
  expect(errors).toEqual([])
})
