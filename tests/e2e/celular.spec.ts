import { expect, test, type Page } from '@playwright/test'
import { loadScenario, openTab, tx } from './apoio'

// iPhone com as barras do Safari à vista: a menor altura em que as telas precisam caber.
test.use({ viewport: { width: 390, height: 664 } })
test.skip(({ isMobile }) => !isMobile, 'só no celular; o computador mantém o menu lateral, a grade e o modal')

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-11-12T22:00:00'))
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Olá, Bruno!' })).toBeVisible()
})

const tabbar = (page: Page) => page.getByRole('navigation', { name: 'Abas' })

test('barra de abas troca de tela, adiciona o que a tela pede e abre o resto em Mais', async ({ page }) => {
  await tabbar(page).getByRole('button', { name: 'Movimentações' }).click()
  await expect(page.getByText('Gasto em novembro')).toBeVisible()
  await expect(tabbar(page).getByRole('button', { name: 'Movimentações' })).toHaveAttribute('aria-current', 'page')
  // um Adicionar só: o da barra do mês saiu
  await expect(page.getByRole('button', { name: /^Adicionar/ })).toHaveCount(1)

  await tabbar(page).getByRole('button', { name: /^Mais/ }).click()
  await expect(page.locator('#menu')).toBeVisible()
  await expect(tabbar(page)).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(tabbar(page).getByRole('button', { name: /^Mais/ })).toBeFocused()

  await openTab(page, 'Metas')
  await tabbar(page).getByRole('button', { name: 'Adicionar meta' }).click()
  await expect(page.getByLabel('Nome da meta')).toBeFocused()
})

test('barra de abas some com o teclado aberto e volta quando ele fecha', async ({ page }) => {
  // o navegador de teste não tem teclado virtual: encolhe a área visível como ele faz
  const resizeVisible = (height: number) =>
    page.evaluate((value) => {
      Object.defineProperty(window.visualViewport, 'height', { configurable: true, value })
      window.visualViewport?.dispatchEvent(new Event('resize'))
    }, height)
  await resizeVisible(370)
  await expect(tabbar(page)).toHaveCount(0)
  await resizeVisible(664)
  await expect(tabbar(page)).toBeVisible()
})

test('os 8 atalhos do Início cabem entre o topo e a barra de abas', async ({ page }) => {
  // o aviso do modo local não existe em produção
  await page.addStyleTag({ content: '.banner { display: none }' })
  const cards = page.getByLabel('Atalhos').getByRole('button')
  await expect(cards).toHaveCount(8)
  const bar = await tabbar(page).boundingBox()
  await expect
    .poll(async () => {
      const last = await cards.last().boundingBox()
      return (last?.y ?? Infinity) + (last?.height ?? 0)
    })
    .toBeLessThanOrEqual(bar?.y ?? 0)
  await page.screenshot({ path: test.info().outputPath('inicio-iphone.png') })
})

test('visão geral: a divisão da casa curta ainda acerta a conta e leva à aba Casa', async ({ page }) => {
  await loadScenario(page, {
    houseBills: [{ id: 'aluguel', name: 'Aluguel', due_day: 5, share: 0.5, sort: 0 }],
    houseAmounts: [{ bill_id: 'aluguel', month: '2026-11', amount: 1000, paid: true }],
    transactions: [tx({ date: '2026-11-03', description: 'Cortina', amount: 200, category: 'Casa' })],
  })
  await tabbar(page).getByRole('button', { name: 'Visão geral' }).click()
  const house = page.locator('.ov-house')
  await expect(house.locator('.big')).toHaveText(/1\.200\s*,00/)
  await expect(house).not.toContainText('Aluguel')
  await expect(house).toContainText('Ana → Bruno · R$ 100,00')
  await house.getByRole('button', { name: 'Marcar acertado' }).click()
  await expect(house).toContainText('Dividido em 50/50')

  await house.getByRole('button', { name: 'Ver Casa' }).click()
  await expect(page).toHaveURL(/\/casa$/)
})

test('nova movimentação: abre no valor, com as categorias do mês, e o crédito mostra cartão e parcelas', async ({ page }) => {
  await loadScenario(page, {
    cards: [{ id: 'cartao', person: 'p1', name: 'Roxinho', style: 'purple', closing_day: 5, due_day: 15, credit_limit: null, sort: 0 }],
    transactions: [
      tx({ date: '2026-11-03', description: 'Uber', amount: 20, category: 'Transporte' }),
      tx({ date: '2026-11-04', description: 'Uber', amount: 22, category: 'Transporte' }),
      tx({ date: '2026-11-05', description: 'Padaria', amount: 12, category: 'Alimentação' }),
      // mais usada, mas em outro mês
      ...[1, 2, 3].map((day) => tx({ date: `2026-10-0${day}`, description: 'Ração', amount: 50, category: 'Pets' })),
    ],
  })
  await tabbar(page).getByRole('button', { name: 'Adicionar movimentação' }).click()
  const sheet = page.getByRole('dialog', { name: 'Nova movimentação' })
  await expect(sheet.getByLabel('Valor (R$)')).toBeFocused()

  const shortcuts = sheet.getByRole('group', { name: 'Atalhos de categoria' }).getByRole('button')
  // Mercado já vem escolhida e fica à vista junto da mais usada do mês
  await expect(shortcuts).toHaveText(['Mercado', 'Transporte'])
  await shortcuts.nth(1).click()
  await expect(shortcuts).toHaveText(['Transporte', 'Alimentação'])
  await expect(sheet.getByLabel('Categoria', { exact: true })).toHaveValue('Transporte')

  await expect(sheet.getByLabel('Parcelas')).toHaveCount(0)
  await sheet.getByLabel('Forma de pagamento').selectOption('credito')
  await expect(sheet.getByLabel('Cartão')).toHaveValue('cartao')
  await sheet.getByLabel('Parcelas').selectOption('3')
  await expect(sheet.locator('.sheet-more')).not.toHaveAttribute('open')

  await sheet.getByLabel('Valor (R$)').fill('300')
  await sheet.getByRole('button', { name: 'Salvar' }).click()
  await expect(sheet.getByRole('alert')).toContainText('Descreva a movimentação')
  await sheet.getByLabel('Descrição').fill('Passagem')
  // o Salvar fica no topo da folha, longe do teclado
  expect((await sheet.getByRole('button', { name: 'Salvar' }).boundingBox())?.y).toBeLessThan(120)
  await page.screenshot({ path: test.info().outputPath('folha-credito.png') })
  await sheet.getByRole('button', { name: 'Salvar' }).click()

  await openTab(page, 'Movimentações')
  const row = page.locator('.movement-row', { hasText: 'Passagem' })
  await expect(row).toContainText('R$ 100,00')
  await expect(row).toContainText('parcela 1/3')
  await expect(row).toContainText('Cartão Roxinho')
})

test('interesses: a lista vem primeiro e o formulário abre e fecha', async ({ page }) => {
  await openTab(page, 'Interesses')
  await expect(page.locator('.interest-photo')).toHaveCount(0)
  await expect(page.getByLabel('Link do produto')).toHaveCount(0)
  await page.getByRole('button', { name: 'Colar link' }).click()
  await expect(page.getByLabel('Link do produto')).toBeFocused()
  await page.getByLabel('Nome').fill('Luminária de mesa')
  await page.getByRole('button', { name: 'Adicionar', exact: true }).click()
  await expect(page.getByLabel('Link do produto')).toHaveCount(0)
  await expect(page.locator('.interest-card', { hasText: 'Luminária de mesa' })).toContainText('Sem valor')
  await page.screenshot({ path: test.info().outputPath('interesses-iphone.png') })
})
