import { expect, test, type Page } from '@playwright/test'

// Relógio fixo em nov/2026: o modo local traz a meta "Viagem de fim de ano" com R$ 750 guardados.
test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-11-12T22:00:00'))
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Olá, Bruno!' })).toBeVisible()
})

/** No celular abre a gaveta do menu (se ainda estiver fechada). */
async function menu(page: Page, name: string) {
  const open = page.getByRole('button', { name: 'Abrir menu' })
  if ((await open.isVisible()) && (await open.getAttribute('aria-expanded')) !== 'true') await open.click()
  await page.getByRole('button', { name, exact: true }).click()
}

function goalCard(page: Page, name: string) {
  return page.locator('.goals-card').filter({ has: page.getByRole('heading', { name, exact: true }) })
}

/** O F5 mantém a aba Metas aberta, porque ela tem endereço próprio. */
async function reloadOnGoals(page: Page) {
  await page.reload()
  await expect(page.locator('.goals-page')).toBeVisible()
}

test('meta com prazo mostra quanto guardar por mês e criar, editar e excluir persistem', async ({ page, isMobile }) => {
  await menu(page, 'Metas')
  // no celular o formulário abre em Criar meta
  if (isMobile) await page.getByRole('button', { name: 'Criar meta' }).click()
  await page.getByLabel('Nome da meta').fill('Notebook novo')
  await page.getByLabel('Alvo').fill('1.200,00')
  await page.getByLabel('Prazo (opcional)').fill('2027-04')
  await page.getByRole('button', { name: 'Criar meta' }).click()

  const card = goalCard(page, 'Notebook novo')
  await card.getByRole('button', { name: 'Guardar ou retirar' }).click()
  await card.getByLabel('Valor').fill('300')
  await card.getByRole('button', { name: 'Salvar aporte' }).click()
  await expect(card.locator('.goals-saved')).toHaveText('R$ 300,00')
  await expect(card.locator('.goals-plan')).toContainText('Falta guardar R$ 150,00 por mês até abril de 2027 (6 meses)')

  await reloadOnGoals(page)
  await expect(card.locator('.goals-plan')).toContainText('R$ 150,00 por mês')

  await card.getByRole('button', { name: 'Mais ações de Notebook novo' }).click()
  await page.getByRole('menuitem', { name: 'Editar' }).click()
  await page.getByLabel('Alvo').fill('1.500,00')
  await page.getByRole('button', { name: 'Salvar meta' }).click()
  await expect(card.locator('.goals-plan')).toContainText('R$ 200,00 por mês')

  await reloadOnGoals(page)
  await expect(card).toContainText('de R$ 1.500,00')

  page.once('dialog', (dialog) => dialog.accept())
  await card.getByRole('button', { name: 'Mais ações de Notebook novo' }).click()
  await page.getByRole('menuitem', { name: 'Excluir' }).click()
  await expect(card).toHaveCount(0)

  await reloadOnGoals(page)
  await expect(goalCard(page, 'Viagem de fim de ano')).toBeVisible()
  await expect(card).toHaveCount(0)
  await page.screenshot({ path: test.info().outputPath('metas-crud.png'), fullPage: true })
})

test('aporte e retirada atualizam o guardado e a parte de cada um; retirada maior que a parte da pessoa é recusada', async ({ page }) => {
  await menu(page, 'Metas')
  const card = goalCard(page, 'Viagem de fim de ano')
  await expect(card.locator('.goals-saved')).toHaveText('R$ 750,00')

  await card.getByRole('button', { name: 'Guardar ou retirar' }).click()
  await card.getByRole('button', { name: 'Retirar', exact: true }).click()
  await card.getByLabel('Quem').selectOption({ label: 'Ana' })
  // a meta tem R$ 750, mas a parte da Ana é R$ 350
  await card.getByLabel('Valor').fill('400')
  await card.getByRole('button', { name: 'Salvar retirada' }).click()
  await expect(card.getByRole('alert')).toHaveText('Não dá para retirar R$ 400,00: Ana tem R$ 350,00 guardados nesta meta.')
  await expect(card.locator('.goals-saved')).toHaveText('R$ 750,00')

  await card.getByLabel('Valor').fill('100')
  await card.getByRole('button', { name: 'Salvar retirada' }).click()
  await expect(card.locator('.goals-saved')).toHaveText('R$ 650,00')
  await expect(card.locator('.goals-split li', { hasText: 'Ana guardou' })).toContainText('R$ 250,00')

  await card.getByRole('button', { name: 'Guardar ou retirar' }).click()
  await card.getByLabel('Quem').selectOption({ label: 'Bruno' })
  await card.getByLabel('Valor').fill('50')
  await card.getByRole('button', { name: 'Salvar aporte' }).click()
  await expect(card.locator('.goals-saved')).toHaveText('R$ 700,00')
  await expect(card.locator('.goals-split li', { hasText: 'Bruno guardou' })).toContainText('R$ 450,00')
  await page.screenshot({ path: test.info().outputPath('metas-aportes.png'), fullPage: true })
})

test('virar meta num interesse cria a meta com o nome e o preço dele', async ({ page, isMobile }) => {
  await menu(page, 'Interesses')
  const interest = page.locator('.interest-card', { hasText: 'Aspirador de pó robô' })
  if (isMobile) {
    await interest.getByRole('button', { name: /Mais ações/ }).click()
    await interest.getByRole('menuitem', { name: 'Virar meta' }).click()
  } else {
    await interest.getByRole('button', { name: 'Virar meta: Aspirador de pó robô' }).click()
  }

  const card = goalCard(page, 'Aspirador de pó robô')
  await expect(card).toBeVisible()
  await expect(card).toContainText('de R$ 899,90')
  await expect(card.locator('.goals-plan')).toHaveText('Faltam R$ 899,90. Sem prazo.')

  await menu(page, 'Interesses')
  await expect(interest).toContainText('Já virou meta')
  await menu(page, 'Metas')
  await expect(card).toHaveCount(1)
  await page.screenshot({ path: test.info().outputPath('metas-interesse.png'), fullPage: true })
})

test('card Metas do Início mostra o guardado e abre a aba Metas', async ({ page, isMobile }) => {
  const card = page.getByLabel('Atalhos').getByRole('button', { name: /^Metas/ })
  await expect(card.locator('.home-card-metric')).toHaveText(isMobile ? 'Guardado R$ 750,00' : 'R$ 750,00 de R$ 3.000,00')
  await card.click()
  await expect(goalCard(page, 'Viagem de fim de ano')).toBeVisible()
})

test('atalhos do Início ficam em 2 linhas de 4 no desktop e em 2 colunas no celular', async ({ page }) => {
  const boxes = await page
    .getByLabel('Atalhos')
    .getByRole('button')
    .evaluateAll((cards) =>
      cards.map((card) => {
        const rect = card.getBoundingClientRect()
        return { top: Math.round(rect.top), left: Math.round(rect.left) }
      }),
    )
  expect(boxes).toHaveLength(8)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)

  if (test.info().project.name === 'desktop') {
    const rows = [...new Set(boxes.map((box) => box.top))]
    expect(rows).toHaveLength(2)
    expect(boxes.filter((box) => box.top === rows[0])).toHaveLength(4)
  } else {
    expect(new Set(boxes.map((box) => box.left)).size).toBe(2)
  }
  await page.screenshot({ path: test.info().outputPath('inicio-atalhos.png'), fullPage: true })
})
