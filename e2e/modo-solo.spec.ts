import { expect, test, type Page } from '@playwright/test'

const DEMO_KEY = 'gastos-casal-demo-v1'

const EMPTY_PANEL = { transactions: [], houseBills: [], houseAmounts: [], cardInvoices: [], cards: [], balances: [] }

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

test('cadastro sozinho: sem a outra pessoa o painel abre sem o seletor de casal', async ({ page }) => {
  await openWith(page, { people: [], ...EMPTY_PANEL })
  const form = page.getByRole('form', { name: 'Cadastro do casal' })

  await form.getByLabel('Seu nome').fill('Bruno')
  await form.getByLabel('E-mail Google da outra pessoa (opcional)').fill('ana@gmail.com')
  await form.getByRole('button', { name: 'Começar' }).click()
  await expect(form.getByRole('alert')).toHaveText('Informe o nome da outra pessoa ou apague o e-mail.')

  await form.getByLabel('E-mail Google da outra pessoa (opcional)').fill('')
  await form.getByRole('button', { name: 'Começar' }).click()
  await expect(page.getByRole('heading', { name: 'Olá, Bruno!' })).toBeVisible()
  await expect(page.getByRole('group', { name: 'De quem' })).toHaveCount(0)
  await expect(page.getByText('Finanças pessoais')).toBeAttached()

  await page.reload()
  await expect(page.getByRole('heading', { name: 'Olá, Bruno!' })).toBeVisible()
  await expect(page.getByRole('group', { name: 'De quem' })).toHaveCount(0)
})

test('casa sozinho: a conta nova não tem divisão e entra inteira', async ({ page }) => {
  await openWith(page, { people: [{ id: 'p1', emails: ['voce@exemplo.com'], name: 'Bruno' }], ...EMPTY_PANEL })
  await menu(page, 'Casa')
  await page.getByRole('button', { name: 'Nova conta da casa' }).click()

  const dialog = page.getByRole('dialog', { name: 'Nova conta da casa' })
  await expect(dialog.getByRole('group', { name: 'Divisão' })).toHaveCount(0)
  await dialog.getByLabel('Conta').fill('Aluguel')
  await dialog.getByLabel('Valor total (R$)').fill('1200')
  await dialog.getByRole('button', { name: 'Salvar' }).click()

  await expect(page.getByRole('row', { name: /^Total da casa/ })).toContainText('1.200,00')
  await expect(page.getByRole('row', { name: /Parte de/ })).toHaveCount(0)

  await menu(page, 'Visão geral')
  const house = page.locator('.ov-house')
  await expect(house.getByRole('heading', { name: 'Casa', exact: true })).toBeVisible()
  await expect(house).toContainText('R$ 1.200,00')
  await expect(house).not.toContainText('50/50')
})

test('quem começou sozinho inclui a outra pessoa em Ajustes e o painel vira do casal', async ({ page }) => {
  await openWith(page, { people: [{ id: 'p1', emails: ['voce@exemplo.com'], name: 'Bruno' }], ...EMPTY_PANEL })
  await menu(page, 'Ajustes')

  const form = page.getByRole('form', { name: 'Adicionar outra pessoa' })
  await form.getByLabel('E-mails Google que entram no painel (opcional)').fill('voce@exemplo.com')
  await form.getByLabel('Nome da outra pessoa').fill('Ana')
  await form.getByRole('button', { name: 'Adicionar' }).click()
  await expect(page.getByRole('alert')).toHaveText('O e-mail da outra pessoa precisa ser diferente do seu.')

  await form.getByLabel('E-mails Google que entram no painel (opcional)').fill('ana@gmail.com')
  await form.getByRole('button', { name: 'Adicionar' }).click()
  await expect(page.getByRole('form', { name: 'Dados de Ana' })).toBeVisible()
  await expect(page.getByRole('form', { name: 'Adicionar outra pessoa' })).toHaveCount(0)

  await page.reload()
  await expect(page.getByRole('form', { name: 'Dados de Ana' })).toBeVisible()
  await expect(page.getByText('Bruno & Ana')).toBeAttached()
})
