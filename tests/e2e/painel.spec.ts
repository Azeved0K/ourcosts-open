import { expect, test, type Page } from '@playwright/test'
import { openBills, openInterestForm, openMoreOptions, openUpcoming, pickCouple } from './apoio'

// Relógio fixo: o modo demonstração traz dados de exemplo de nov/2026 a abr/2027.
test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-11-12T22:00:00'))
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Olá, Bruno!' })).toBeVisible()
  await menu(page, 'Visão geral')
  await expect(page.locator('.ov-summary .big').first()).toBeVisible()
})

/** No celular abre a gaveta do menu (se ainda estiver fechada). */
async function openDrawer(page: Page) {
  const open = page.getByRole('button', { name: 'Abrir menu' })
  if ((await open.isVisible()) && (await open.getAttribute('aria-expanded')) !== 'true') await open.click()
}

async function menu(page: Page, name: string) {
  await openDrawer(page)
  await page.getByRole('button', { name, exact: true }).click()
}

test('visão geral: duas colunas sem buracos no computador e duas abas no celular', async ({ page, isMobile }) => {
  // os cards entram com animação de subida: mede só depois que ela termina
  await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished)))
  const box = async (selector: string) => {
    const found = await page.locator(selector).first().boundingBox()
    if (!found) throw new Error(`sem caixa para ${selector}`)
    return found
  }
  const columns = page.locator('.ov-column')
  const titles = async (index: number) =>
    (await columns.nth(index).locator('> .card').locator('h2').allInnerTexts()).map((t) => t.split(/\n| · /)[0].trim())
  const left = ['Despesas do mês', 'Contas a pagar', 'Assinaturas repetidas', 'Divisão da casa', 'Cartões']
  const right = ['Tetos do mês', 'Previsão do fim do mês', 'Parcelamentos', 'Maiores gastos', 'Sobra dos próximos meses']

  await expect(page.locator('.ov-balance')).toHaveCount(0)
  await expect(columns).toHaveCount(isMobile ? 1 : 2)
  if (isMobile) {
    expect(await titles(0)).toEqual([
      'Contas a pagar',
      'Previsão do fim do mês',
      'Despesas do mês',
      'Tetos do mês',
      'Maiores gastos',
      'Divisão da casa',
      'Fechamento de outubro',
    ])
    await openUpcoming(page)
    expect(await titles(0)).toEqual(['Sobra dos próximos meses', 'Parcelamentos', 'Assinaturas repetidas', 'Cartões'])
    return
  }
  expect(await titles(0)).toEqual(left)
  expect(await titles(1)).toEqual(right)
  // cada card começa logo abaixo do anterior, sem esperar o vizinho da outra coluna
  for (const column of await columns.all()) {
    const boxes = await column.locator('> .card').evaluateAll((cards) => cards.map((c) => c.getBoundingClientRect().toJSON() as DOMRect))
    boxes.slice(1).forEach((card, i) => expect(Math.round(card.top - boxes[i].bottom)).toBe(20))
  }

  // o botão do fechamento fica no canto direito do cabeçalho, na linha do título
  const review = await box('.review')
  const ask = await box('.review-ask')
  const title = await box('#review-title')
  expect(Math.round(review.x + review.width - (ask.x + ask.width))).toBeLessThan(40)
  expect(Math.abs(ask.y + ask.height / 2 - (title.y + title.height / 2))).toBeLessThan(12)
  await page.screenshot({ path: test.info().outputPath('visao-geral-layout.png'), fullPage: true })
})

test('contas a pagar navega pelos dias com as setas', async ({ page }) => {
  const bills = page.locator('.bills')
  await openBills(page)
  await expect(bills.locator('h2')).toContainText('Dia 13')
  await expect(bills.locator('.bills-when')).toHaveText('Vence amanhã')
  await expect(bills.getByLabel('Vencimento anterior')).toBeDisabled()

  await bills.getByLabel('Próximo vencimento').click()
  await expect(bills.locator('h2')).toContainText('Dia 15')
  await expect(bills.locator('.bills-when')).toHaveText('Vence em 3 dias')
  await expect(bills.getByLabel('Próximo vencimento')).toBeDisabled()
  await expect(bills.locator('.bills-foot')).toContainText('Pendente no mês: R$ 99,80')
})

test('precisa de atenção mostra a conta vencida e ela some ao marcar paga', async ({ page }) => {
  await expect(page.locator('.ov-alert.late')).toHaveCount(0)

  await page.clock.setFixedTime(new Date('2026-11-14T22:00:00'))
  await page.reload()
  await menu(page, 'Visão geral')
  const late = page.locator('.ov-alert.late')
  await expect(late).toContainText('Vencida há 1 dia')
  await expect(late).toContainText('Fone de ouvido (5x)')

  await late.getByRole('button', { name: 'Marcar paga' }).click()
  await expect(late).toHaveCount(0)
})

test('resumo do mês mostra o resultado, a sobra na conta e a renda dividida', async ({ page, isMobile }) => {
  const summary = page.locator('.ov-summary')
  await expect(summary.locator('h2')).toHaveText('Resumo de novembro')
  await expect(summary).toContainText('Resultado do mês')
  await expect(summary.locator('.big').first()).toContainText('180,90')
  await expect(summary.locator('.ov-mini', { hasText: 'Saldo da conta' })).toContainText('R$ 545,50')
  if (isMobile) {
    await expect(summary).toContainText('VR não registrado · Flexível não registrado')
    return
  }
  await expect(summary).toContainText('Sobra 4% da renda')
  const legend = summary.locator('.ov-legend')
  await expect(legend).toContainText('R$ 4.900,00')
  await expect(legend).not.toContainText('Sobra na conta')
  await expect(legend).not.toContainText('Sobra no VR')
  await expect(summary.locator('.ov-mini', { hasText: 'Saldo do VR' })).toContainText('Não registrado')
})

test('ocultar descrições troca os nomes só na exibição', async ({ page }) => {
  await openDrawer(page)
  await page.getByLabel('Ocultar descrições').check()
  await menu(page, 'Lançamentos')

  const table = page.locator('.tablecard')
  await expect(table).not.toContainText('Consórcio Carro')
  await expect(table).toContainText('Movimentação')

  // o modal recebe o nome real
  await menu(page, 'Movimentações')
  const row = page.locator('.movements .movement-row').first()
  await expect(row).toContainText('Movimentação')
  await row.click()
  await expect(page.getByLabel('Descrição')).not.toHaveValue(/^Movimentação/)
})

test('divisão da casa mostra a parte das contas fixas e o peso na renda', async ({ page }) => {
  const head = page.locator('.ov-house .category-head')
  await expect(head).not.toContainText('da renda')

  await page.getByRole('button', { name: 'Próximo mês' }).click()
  await expect(head).toContainText('405')
  await expect(head).toContainText('11% da renda')
  await expect(page.locator('.ov-alert', { hasText: 'Moradia' })).toHaveCount(0)
})

test('movimentações mostram de quem é o gasto', async ({ page }) => {
  await menu(page, 'Movimentações')
  await expect(page.getByText('Gasto em novembro')).toBeVisible()
  await expect(page.locator('.movements-summary .ov-head')).toContainText('Bruno')
})

test('lançamentos é só leitura e mostra as contas previstas das movimentações', async ({ page }) => {
  await page.getByRole('button', { name: 'Próximo mês' }).click()
  await menu(page, 'Lançamentos')
  const table = page.locator('.tablecard')
  const faculdade = page.locator('tbody tr', { hasText: 'Faculdade' }).first()
  await expect(faculdade).toHaveClass(/fixed-row/)
  await expect(faculdade.locator('.tag-fixed')).toHaveText('Fixo')
  await expect(faculdade).toContainText('379,90')
  await expect(table.locator('input')).toHaveCount(0)

  await table.getByRole('button', { name: 'Lançar ou editar em Movimentações' }).click()
  await expect(page.getByRole('heading', { name: 'Movimentações', exact: true })).toBeVisible()
})

test('modal de lançamento repetido não tem scroll lateral com os dois botões de excluir', async ({ page }) => {
  await menu(page, 'Movimentações')
  await page.getByLabel('Buscar movimentações').fill('faculdade')
  await page
    .locator('.movements')
    .getByRole('button', { name: /Faculdade/ })
    .first()
    .click()
  await expect(page.getByRole('button', { name: 'Excluir esta e as próximas' })).toBeVisible()
  const modal = page.locator('.modal')
  expect(await modal.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0)
  await page.screenshot({ path: test.info().outputPath('modal-sem-scroll.png') })
})

test('conta fixa lançada em movimentações repete, aparece em lançamentos e é paga na visão geral', async ({ page }) => {
  await menu(page, 'Movimentações')
  const split = page.locator('.house-split')
  await expect(split).toContainText('R$ 2.809,00')

  await page.getByRole('button', { name: 'Adicionar movimentação' }).click()
  await page.getByLabel('Descrição').fill('Academia')
  await page.getByLabel('Valor (R$)').fill('99,90')
  await page.getByLabel('Data').fill('2026-11-20')
  await page.getByLabel('Categoria', { exact: true }).selectOption('Lazer')
  await openMoreOptions(page)
  await page.getByLabel('Já foi pago').uncheck()
  await page.getByLabel('Gasto fixo (faculdade, financiamento...)').check()
  await page.getByLabel('Repetir').selectOption({ label: 'Todo mês, por 3 meses' })
  await page.getByRole('button', { name: 'Salvar' }).click()

  // pendente: aparece na lista, mas fora do gasto
  await page.getByLabel('Buscar movimentações').fill('Academia')
  await expect(page.locator('.movements .movement-row', { hasText: /Academia/ })).toContainText('Pendente')
  await expect(split).toContainText('R$ 2.809,00')

  await menu(page, 'Lançamentos')
  await page.getByRole('button', { name: '6 meses' }).click()
  const academia = page.locator('tbody tr', { hasText: /Academia/ })
  await expect(academia).toHaveCount(1)
  await expect(academia.locator('.cell')).toHaveText(['99,90', '99,90', '99,90', '–', '–', '–'])

  // em Contas a pagar: dia 13, 15 e então 20
  await menu(page, 'Visão geral')
  const bills = page.locator('.bills')
  await openBills(page)
  await bills.getByLabel('Próximo vencimento').click()
  await bills.getByLabel('Próximo vencimento').click()
  await expect(bills.locator('h2')).toContainText('Dia 20')
  // paga hoje: sai do dia 20 e entra no saldo em conta
  await bills
    .locator('li', { hasText: /Academia/ })
    .getByRole('checkbox')
    .click()
  await expect(bills.locator('li', { hasText: /Academia/ })).toHaveCount(0)

  await menu(page, 'Movimentações')
  await expect(split).toContainText('R$ 2.908,90') // 2.809,00 + 99,90
})

test('seletor de mês troca de ano e de mês', async ({ page }) => {
  await page.locator('.month-title').click()
  await page.getByRole('button', { name: 'Próximo ano' }).click()
  await page.getByRole('button', { name: 'Março de 2027' }).click()
  await expect(page.locator('.month-title h1')).toHaveText(/Março\s+2027/)
  await expect(page.locator('.month-pop')).toHaveCount(0)
})

test('movimentações registram gasto e descontam do saldo em conta', async ({ page }) => {
  await menu(page, 'Movimentações')
  const split = page.locator('.house-split')
  await expect(split).toContainText('R$ 2.809,00') // saiu da conta (débito, Pix, dinheiro; inclui as contas pagas do mês)
  await expect(split).toContainText('R$ 58,70') // no crédito

  await page.getByRole('button', { name: 'Adicionar movimentação' }).click()
  await page.getByLabel('Descrição').fill('Posto Shell')
  await page.getByLabel('Valor (R$)').fill('120,00')
  await page.getByLabel('Forma de pagamento').selectOption('pix')
  await expect(page.getByLabel('Forma de pagamento')).toHaveValue('pix')
  await page.getByLabel('Categoria', { exact: true }).selectOption('Combustível')
  await page.getByRole('button', { name: 'Salvar' }).click()
  await expect(split).toContainText('R$ 2.929,00')
  await expect(page.locator('.movements')).toContainText('Posto Shell')

  await menu(page, 'Visão geral')
  // 580,40 − 34,90 (farmácia) − 120,00
  await expect(page.locator('.ov-summary .ov-mini', { hasText: 'Saldo da conta' })).toContainText('R$ 425,50')
})

test('ajustes aplicam reajuste no salário e criam categoria', async ({ page }) => {
  await menu(page, 'Ajustes')
  const you = page.locator('.settings-grid:not(.people-grid) > section').first()
  await expect(you.getByLabel('Renda')).toHaveCount(0) // só um salário identificado
  await you.getByLabel('Reajuste (%)').fill('5')
  await you.getByLabel('A partir de').fill('2026-12')
  await expect(you.locator('.adjust-preview')).toContainText('5 meses vão mudar')
  await expect(you.locator('.adjust-preview')).toContainText('3.780,00')
  await you.getByRole('button', { name: 'Aplicar reajuste' }).click()
  await expect(you.getByRole('status')).toHaveText('Reajuste aplicado em 5 meses.')

  await page.getByLabel('Nova categoria').fill('Viagem')
  await page.getByRole('button', { name: 'Adicionar', exact: true }).click()
  await expect(page.locator('.chip-list')).toContainText('Viagem')
  await page.getByLabel('Nova categoria').fill('mercado')
  await page.getByRole('button', { name: 'Adicionar', exact: true }).click()
  await expect(page.getByRole('alert')).toHaveText('"mercado" já existe.')
})

test('caderninho anota, marca o que foi pego e soma o valor pago', async ({ page }) => {
  await menu(page, 'Caderninho')
  await expect(page.getByRole('tab', { name: 'Mercado' })).toHaveAttribute('aria-selected', 'true')

  for (const item of ['Leite', 'Café']) {
    await page.getByLabel('Novo item').fill(item)
    await page.getByLabel('Novo item').press('Enter')
  }
  await expect(page.getByRole('tab', { name: /Mercado/ })).toContainText('2')

  await page.locator('.notebook-list li', { hasText: 'Leite' }).getByRole('checkbox').check()
  await page.getByLabel('Valor pago por Leite').fill('5,49')
  await page.getByLabel('Valor pago por Leite').press('Enter')
  await expect(page.locator('.notebook-done-head')).toContainText('R$ 5,49')
  await expect(page.getByRole('tab', { name: /Mercado/ })).toContainText('1')

  await page.getByRole('button', { name: 'Nova lista' }).click()
  await page.getByLabel('Nome da lista').fill('Farmácia')
  await page.getByRole('button', { name: 'Criar' }).click()
  await expect(page.getByRole('tab', { name: 'Farmácia' })).toHaveAttribute('aria-selected', 'true')
  await expect(page.getByRole('tabpanel')).toContainText('Nada anotado nesta lista.')
})

test('caderninho lança o total pago como movimentação e limpa os itens pegos', async ({ page }) => {
  await menu(page, 'Caderninho')
  for (const item of ['Leite', 'Café']) {
    await page.getByLabel('Novo item').fill(item)
    await page.getByLabel('Novo item').press('Enter')
  }
  await page.locator('.notebook-list li', { hasText: 'Leite' }).getByRole('checkbox').check()
  await page.getByLabel('Valor pago por Leite').fill('5,49')
  await page.getByLabel('Valor pago por Leite').press('Enter')

  await page.getByRole('button', { name: 'Finalizar compra · R$ 5,49' }).click()
  await expect(page.getByLabel('Descrição')).toHaveValue('Mercado')
  await expect(page.getByLabel('Valor (R$)')).toHaveValue('5,49')
  await expect(page.getByLabel('Categoria', { exact: true })).toHaveValue('Mercado')
  await page.getByLabel('Forma de pagamento').selectOption('pix')
  await page.getByRole('button', { name: 'Salvar' }).click()

  await expect(page.locator('.notebook-foot')).toHaveCount(0)
  await expect(page.getByRole('tabpanel')).not.toContainText('Leite')
  await expect(page.getByRole('tabpanel')).toContainText('Café')

  await menu(page, 'Movimentações')
  const row = page.locator('.movement-row', { hasText: 'Mercado' }).first()
  await expect(row).toContainText('Mercado · Pix')
  await expect(row).toContainText('5,49')
})

test('movimentações aparecem em lançamentos por categoria, sem as do crédito', async ({ page }) => {
  await menu(page, 'Movimentações')
  await page.getByRole('button', { name: 'Adicionar movimentação' }).click()
  await page.getByLabel('Descrição').fill('Corte de cabelo')
  await page.getByLabel('Valor (R$)').fill('35,00')
  await page.getByLabel('Forma de pagamento').selectOption('pix')
  await page.getByLabel('Categoria', { exact: true }).selectOption({ label: 'Outra categoria...' })
  await page.getByLabel('Outra categoria').fill('Beleza')
  await page.getByRole('button', { name: 'Salvar' }).click()

  // o filtro de categoria mostra só as movimentações dela
  await page.getByRole('button', { name: /Filtros/ }).click()
  const drawer = page.getByRole('dialog', { name: 'Filtros' })
  await drawer.getByLabel('Categoria').selectOption('Beleza')
  await drawer.getByRole('button', { name: 'Aplicar filtros' }).click()
  await expect(page.locator('.movements')).toContainText('Corte de cabelo')
  await expect(page.locator('.movements')).not.toContainText('Uber')
  await page.getByRole('button', { name: 'Mostrar todas' }).click()
  await page.getByLabel('Buscar movimentações').fill('Uber')
  await expect(page.locator('.movements')).toContainText('Uber')

  await menu(page, 'Lançamentos')
  const group = (name: string) => page.getByRole('button', { name: new RegExp(`^${name} \\d+ moviment`) })
  const row = (name: string) => page.getByRole('row').filter({ has: group(name) })
  await expect(row('Beleza')).toContainText('35,00')
  await expect(row('Alimentação')).toContainText('12,50') // padaria em dinheiro; o iFood no crédito fica de fora
  await expect(row('Alimentação')).not.toContainText('71,20')

  // a categoria abre e mostra cada movimentação
  await expect(page.getByRole('row', { name: /Corte de cabelo/ })).toHaveCount(0)
  await group('Beleza').click()
  await expect(group('Beleza')).toHaveAttribute('aria-expanded', 'true')
  await expect(page.getByRole('row', { name: /Corte de cabelo/ })).toContainText('35,00')
})

test('lançamentos agrupam as contas da casa numa linha que abre', async ({ page }) => {
  await page.getByRole('button', { name: 'Próximo mês' }).click()
  await menu(page, 'Lançamentos')
  const casa = page.getByRole('button', { name: /^Contas da casa \d+ conta/ })
  await expect(page.getByRole('row').filter({ has: casa })).toContainText('405,00') // parte de Bruno em dez/2026
  await expect(page.getByRole('row', { name: /^Aluguel/ })).toHaveCount(0)
  await casa.click()
  await expect(page.getByRole('row', { name: /^Aluguel/ })).toContainText('300,00')
})

test('na aba movimentações o botão adicionar cria movimentação', async ({ page }) => {
  await menu(page, 'Movimentações')
  await page.getByRole('button', { name: 'Adicionar movimentação' }).click()
  await expect(page.getByRole('dialog', { name: 'Nova movimentação' })).toBeVisible()
})

test('desenvolvimento usa o modo local e avisa que não toca o banco de produção', async ({ page }) => {
  await expect(page.locator('.banner')).toContainText('o banco de produção não é usado')
})

test('assistente propõe um lançamento e só grava depois de confirmar', async ({ page }) => {
  const call = {
    index: 0,
    function: {
      name: 'registrar_movimentacao',
      arguments: JSON.stringify({
        description: 'Corte de cabelo',
        amount: 60,
        direction: 'out',
        method: 'pix',
        category: 'Saúde',
        date: '2026-11-12',
      }),
    },
  }
  await page.route('**/api/chat', async (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ json: { models: ['nvidia/modelo-teste'] } })
    return route.fulfill({
      contentType: 'text/event-stream',
      body: `data: ${JSON.stringify({ choices: [{ delta: { tool_calls: [call] } }] })}

data: [DONE]

`,
    })
  })

  await menu(page, 'Assistente')
  await page.getByLabel('Sua pergunta').fill('registra um corte de cabelo de 60 no pix')
  await page.getByRole('button', { name: 'Enviar' }).click()

  const card = page.getByRole('group', { name: 'Lançamento proposto' })
  await expect(card).toContainText('Corte de cabelo')
  await expect(card).toContainText('R$ 60,00')
  await menu(page, 'Movimentações')
  await expect(page.locator('.movement-row', { hasText: 'Corte de cabelo' })).toHaveCount(0)
  await menu(page, 'Assistente')

  await card.getByRole('button', { name: 'Confirmar' }).click()
  await expect(card).toContainText('Registrada em Movimentações.')
  await expect(page.getByRole('log')).toContainText('Registrei "Corte de cabelo" como saída de R$ 60,00')

  await menu(page, 'Movimentações')
  await expect(page.locator('.movement-row', { hasText: 'Corte de cabelo' })).toBeVisible()
})

/** Volta à tela inicial pelo logotipo (menu lateral no desktop, cabeçalho no celular). */
async function goHome(page: Page) {
  await page.getByRole('button', { name: 'OurCosts, ir para o início' }).click()
}

test('o logotipo leva à tela inicial e os cards abrem as abas', async ({ page }) => {
  await goHome(page)
  await expect(page.getByRole('heading', { name: 'Olá, Bruno!' })).toBeVisible()
  await expect(page.getByLabel('Atalhos').getByRole('button')).toHaveCount(8)

  await page
    .getByLabel('Atalhos')
    .getByRole('button', { name: /^Caderninho/ })
    .click()
  await expect(page.getByRole('heading', { name: 'Caderninho' })).toBeVisible()
})

test('o item Início do menu leva à tela inicial', async ({ page }) => {
  await menu(page, 'Início')
  await expect(page.getByRole('heading', { name: 'Olá, Bruno!' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Início', exact: true })).toHaveClass(/active/)
})

test('pedido feito na tela inicial abre o assistente com a pergunta enviada', async ({ page }) => {
  const reply = { choices: [{ delta: { content: 'Resumo pronto.' } }] }
  await page.route('**/api/chat', async (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ json: { models: ['nvidia/modelo-teste'] } })
    return route.fulfill({
      contentType: 'text/event-stream',
      body: `data: ${JSON.stringify(reply)}

data: [DONE]

`,
    })
  })

  await goHome(page)
  await page.getByLabel('Peça algo ao assistente').fill('resuma o mês')
  await page.getByRole('button', { name: 'Perguntar' }).click()

  await expect(page.getByRole('heading', { name: 'Assistente' })).toBeVisible()
  await expect(page.getByRole('log').getByText('resuma o mês')).toBeVisible()
  await expect(page.getByRole('log').getByText('Resumo pronto.')).toBeVisible()
})

test('interesses: o link preenche o nome e a loja e um link perigoso é recusado', async ({ page }) => {
  await menu(page, 'Interesses')
  await openInterestForm(page)
  await page.getByLabel('Link do produto').fill('javascript:alert(1)')
  await page.getByLabel('Nome').fill('Fritadeira airfryer')
  await page.getByRole('button', { name: 'Adicionar', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('Link inválido')

  await page.getByLabel('Nome').fill('')
  await page.getByLabel('Link do produto').fill('https://produto.mercadolivre.com.br/MLB-123456-fritadeira-airfryer-4l-preta-_JM')
  await page.getByLabel('Link do produto').blur()
  await expect(page.getByLabel('Nome')).toHaveValue('Fritadeira airfryer 4l preta')
  await page.getByLabel('Preço').fill('349,90')
  await page.getByRole('button', { name: 'Adicionar', exact: true }).click()

  const item = page.locator('.interest-card', { hasText: 'Fritadeira airfryer 4l preta' })
  await expect(item).toContainText('R$ 349,90')
  await expect(item).toContainText('Mercado Livre')
  const link = item.getByRole('link').first()
  await expect(link).toHaveAttribute('href', /mercadolivre\.com\.br/)
  await expect(link).toHaveAttribute('rel', /noopener/)
})

test('interesses: comprar no Pix lança a movimentação com o valor corrigido e move para comprados', async ({ page }) => {
  await menu(page, 'Interesses')
  await page.locator('.interest-card', { hasText: 'Aspirador de pó robô' }).getByRole('button', { name: 'Comprar' }).click()

  const dialog = page.getByRole('dialog', { name: 'Aspirador de pó robô' })
  await expect(dialog.getByLabel('Valor da compra (R$)')).toHaveValue('899,90')
  await dialog.getByLabel('Valor da compra (R$)').fill('849,90')
  await dialog.getByRole('radio', { name: /Pix · conta de Bruno/ }).click()
  await dialog.getByRole('button', { name: /Lançar/ }).click()

  await expect(page.getByRole('heading', { name: 'Comprados' })).toBeVisible()
  await expect(page.locator('.interest-card.bought', { hasText: 'Aspirador de pó robô' })).toContainText('R$ 849,90')

  await menu(page, 'Movimentações')
  const row = page.locator('.movement-row', { hasText: 'Aspirador de pó robô' })
  await expect(row).toContainText('849,90')
  await expect(row).toContainText('Pix')
})

test('interesses: compra no cartão mostra a fatura e vai para o crédito', async ({ page }) => {
  await menu(page, 'Interesses')
  await page.locator('.interest-card', { hasText: 'Aspirador de pó robô' }).getByRole('button', { name: 'Comprar' }).click()

  const dialog = page.getByRole('dialog', { name: 'Aspirador de pó robô' })
  const itaú = dialog.getByRole('radio', { name: /Itaú · crédito/ })
  await expect(itaú).toHaveAttribute('aria-checked', 'true')
  await expect(itaú).toContainText('Entra na fatura de novembro: R$ 1.050,30 → R$ 1.950,20')
  await dialog.getByRole('button', { name: 'Lançar compra · R$ 899,90' }).click()

  await menu(page, 'Movimentações')
  await expect(page.locator('.movement-row', { hasText: 'Aspirador de pó robô' })).toContainText('Cartão Itaú')
})

test('interesses: dividir no cartão lança a compra e a devolução da metade por Pix', async ({ page }) => {
  await menu(page, 'Interesses')
  await page.locator('.interest-card', { hasText: 'Aspirador de pó robô' }).getByRole('button', { name: 'Comprar' }).click()

  const dialog = page.getByRole('dialog', { name: 'Aspirador de pó robô' })
  await dialog.getByRole('button', { name: 'Dividir' }).click()
  await expect(dialog.getByLabel('Bruno dá')).toHaveValue('449,95')
  await expect(dialog.getByLabel('Ana dá')).toHaveValue('449,95')
  await dialog.getByRole('radio', { name: /Bruno paga no Itaú, Ana devolve R\$ 449,95/ }).click()
  await dialog.getByRole('button', { name: /Lançar/ }).click()

  await expect(page.locator('.interest-card.bought', { hasText: 'Aspirador de pó robô' })).toContainText('R$ 899,90')
  await pickCouple(page)
  await menu(page, 'Movimentações')
  await expect(page.locator('.movement-row', { hasText: 'Devolução: Aspirador de pó robô' })).toContainText('449,95')
  await expect(page.locator('.movement-row', { hasText: 'Devolução de Ana: Aspirador de pó robô' })).toContainText('+ R$ 449,95')
})

test('o Adicionar da barra começa um interesse novo na aba Interesses', async ({ page }) => {
  await menu(page, 'Interesses')
  const item = page.locator('.interest-card', { hasText: 'Aspirador de pó robô' })
  await item.getByRole('button', { name: /Mais ações/ }).click()
  await item.getByRole('menuitem', { name: 'Editar' }).click()
  await expect(page.getByLabel('Nome')).toHaveValue('Aspirador de pó robô')

  await page.getByRole('button', { name: 'Adicionar interesse', exact: true }).click()
  await expect(page.getByLabel('Link do produto')).toBeFocused()
  await expect(page.getByLabel('Nome')).toHaveValue('')
})

test('o menu lateral recolhe para ícones no desktop, continua navegável e lembra a escolha', async ({ page, isMobile }) => {
  test.skip(isMobile, 'o recolher só existe no desktop; no celular o menu é uma gaveta')
  const sidebar = page.locator('#menu')
  const expandedWidth = (await sidebar.boundingBox())?.width ?? 0

  await page.getByRole('button', { name: 'Recolher menu' }).click()
  await expect(page.getByRole('button', { name: 'Expandir menu' })).toHaveAttribute('aria-expanded', 'false')
  await expect.poll(async () => (await sidebar.boundingBox())?.width ?? 0).toBeLessThan(expandedWidth / 2)
  await expect(sidebar.getByText('Lançamentos', { exact: true })).toBeHidden()

  await page.getByRole('button', { name: 'Lançamentos', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Lançamentos', exact: true })).toHaveClass(/active/)

  await page.reload()
  await expect(page.getByRole('button', { name: 'Expandir menu' })).toBeVisible()

  await page.getByRole('button', { name: 'Expandir menu' }).click()
  await expect(sidebar.getByText('Lançamentos', { exact: true })).toBeVisible()
})

/** Resposta simulada do modelo com uma proposta de lançamento (nota fiscal de mercado). */
function mockNoteProposal(page: Page, onBody: (body: { messages: { content: string }[]; images?: string[] }) => void) {
  const args = {
    description: 'Compra mercado: Leite integral; Café moído; Dúzia de ovos',
    amount: 37.4,
    direction: 'out',
    method: 'pix',
    category: 'Mercado',
    date: '2026-11-12',
  }
  const call = { index: 0, function: { name: 'registrar_movimentacao', arguments: JSON.stringify(args) } }
  return page.route('**/api/chat', async (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ json: { models: ['nvidia/modelo-teste'] } })
    onBody(route.request().postDataJSON())
    return route.fulfill({
      contentType: 'text/event-stream',
      body: `data: ${JSON.stringify({ choices: [{ delta: { tool_calls: [call] } }] })}\n\ndata: [DONE]\n\n`,
    })
  })
}

const PIXEL_PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')

test('foto de nota fiscal vai reduzida ao assistente e vira uma proposta com os itens', async ({ page }) => {
  let sent: { messages: { content: string }[]; images?: string[] } | undefined
  await mockNoteProposal(page, (body) => (sent = body))

  await menu(page, 'Assistente')
  await page.getByLabel('Anexar arquivos').setInputFiles({ name: 'nota.png', mimeType: 'image/png', buffer: PIXEL_PNG })
  await expect(page.getByRole('list', { name: 'Anexos' })).toContainText('nota.png')
  await page.getByRole('button', { name: 'Enviar' }).click()

  const card = page.getByRole('group', { name: 'Lançamento proposto' })
  await expect(card).toContainText('Compra mercado: Leite integral; Café moído; Dúzia de ovos')
  await expect(page.getByRole('list', { name: 'Anexos' })).toHaveCount(0)
  expect(sent?.images).toHaveLength(1)
  expect(sent?.images?.[0]).toMatch(/^data:image\/jpeg;base64,/)
  expect(sent?.messages.at(-1)?.content).toContain('Leia o anexo')

  await card.getByRole('button', { name: 'Confirmar' }).click()
  await expect(page.getByRole('log')).toContainText('Registrei "Compra mercado: Leite integral; Café moído; Dúzia de ovos"')
})

test('PDF de fatura tem o texto extraído e enviado, sem mandar o arquivo', async ({ page }) => {
  let sent: { messages: { content: string }[]; images?: string[] } | undefined
  await mockNoteProposal(page, (body) => (sent = body))
  const text = 'Mercado Bom Preco Cupom 15/11/2026 Leite integral Cafe moido Total R$ 37,40 Pix'
  const stream = `BT /F1 12 Tf 20 100 Td (${text}) Tj ET`
  const pdf = [
    '%PDF-1.4',
    '1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj',
    '2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj',
    '3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 600 200]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj',
    `4 0 obj<</Length ${stream.length}>>stream`,
    stream,
    'endstream endobj',
    '5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj',
    'trailer<</Root 1 0 R/Size 6>>',
    '%%EOF',
  ].join('\n')

  await menu(page, 'Assistente')
  await page.getByLabel('Anexar arquivos').setInputFiles({ name: 'fatura.pdf', mimeType: 'application/pdf', buffer: Buffer.from(pdf) })
  await expect(page.getByRole('list', { name: 'Anexos' })).toContainText('fatura.pdf')
  await page.getByLabel('Sua pergunta').fill('lance esta fatura')
  await page.getByRole('button', { name: 'Enviar' }).click()

  await expect(page.getByRole('group', { name: 'Lançamento proposto' })).toBeVisible()
  expect(sent?.images).toBeUndefined()
  expect(sent?.messages.at(-1)?.content).toContain('Conteúdo extraído do anexo')
  expect(sent?.messages.at(-1)?.content).toContain('Total R$ 37,40')
  await expect(page.getByRole('log')).toContainText('[Anexo: fatura.pdf]')
})

test('arquivo que não é imagem nem PDF é recusado com aviso', async ({ page }) => {
  await menu(page, 'Assistente')
  await page.getByLabel('Anexar arquivos').setInputFiles({ name: 'dados.txt', mimeType: 'text/plain', buffer: Buffer.from('oi') })
  await expect(page.getByRole('alert')).toContainText('não é uma imagem nem um PDF')
})

test('o ditado por microfone aparece quando o navegador reconhece voz ou consegue gravar', async ({ page }) => {
  await menu(page, 'Assistente')
  const supported = await page.evaluate(
    () => 'SpeechRecognition' in window || 'webkitSpeechRecognition' in window || 'MediaRecorder' in window,
  )
  await expect(page.getByRole('button', { name: 'Ditar com o microfone' })).toHaveCount(supported ? 1 : 0)
})

/** Microfone e gravador falsos: o Chromium de teste não tem microfone. `failRecognition` simula o reconhecimento do navegador sem conexão. */
async function fakeRecorder(page: Page, options: { brave: boolean; failRecognition: boolean }) {
  await page.addInitScript(({ brave, failRecognition }) => {
    class FakeMediaRecorder {
      state = 'inactive'
      mimeType = 'audio/webm;codecs=opus'
      ondataavailable: ((event: { data: Blob }) => void) | null = null
      onstop: (() => void) | null = null
      start() {
        this.state = 'recording'
      }
      stop() {
        this.state = 'inactive'
        this.ondataavailable?.({ data: new Blob(['audio-falso'], { type: 'audio/webm' }) })
        this.onstop?.()
      }
    }
    class FailingRecognition {
      onerror: ((event: { error: string }) => void) | null = null
      onend: (() => void) | null = null
      start() {
        setTimeout(() => {
          this.onerror?.({ error: 'network' })
          this.onend?.()
        }, 0)
      }
      stop() {}
      abort() {}
    }
    const stream = { getTracks: () => [{ stop() {} }] }
    Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia: async () => stream } })
    Object.assign(window, { MediaRecorder: FakeMediaRecorder })
    if (brave) Object.defineProperty(navigator, 'brave', { value: { isBrave: async () => true } })
    if (failRecognition) Object.assign(window, { SpeechRecognition: FailingRecognition, webkitSpeechRecognition: FailingRecognition })
  }, options)
}

test('no Brave o ditado grava o áudio e escreve o texto transcrito pelo servidor', async ({ page }) => {
  await fakeRecorder(page, { brave: true, failRecognition: false })
  await page.route('**/api/chat', (route) => route.fulfill({ json: { models: ['nvidia/modelo-teste'] } }))
  let contentType = ''
  await page.route('**/api/transcribe', (route) => {
    contentType = route.request().headers()['content-type'] ?? ''
    return route.fulfill({ json: { text: 'gastei trinta no pix do uber' } })
  })
  await page.reload()
  await menu(page, 'Assistente')

  const field = page.getByLabel('Sua pergunta')
  await field.fill('Oi.')
  await page.getByRole('button', { name: 'Ditar com o microfone' }).click()
  await expect(page.getByRole('status')).toContainText('Ouvindo')
  await page.getByRole('button', { name: 'Parar o ditado' }).click()

  await expect(field).toHaveValue('Oi. gastei trinta no pix do uber')
  expect(contentType).toContain('audio/webm')
})

test('quando o reconhecimento do navegador fica sem conexão, o próximo toque grava pelo servidor', async ({ page }) => {
  await fakeRecorder(page, { brave: false, failRecognition: true })
  await page.route('**/api/chat', (route) => route.fulfill({ json: { models: ['nvidia/modelo-teste'] } }))
  await page.route('**/api/transcribe', (route) => route.fulfill({ json: { text: 'mercado cento e vinte' } }))
  await page.reload()
  await menu(page, 'Assistente')

  const mic = page.getByRole('button', { name: 'Ditar com o microfone' })
  await mic.click()
  await expect(page.getByRole('alert')).toContainText('vou gravar e transcrever pelo servidor')

  await mic.click()
  await page.getByRole('button', { name: 'Parar o ditado' }).click()
  await expect(page.getByLabel('Sua pergunta')).toHaveValue('mercado cento e vinte')
})

test('erro da transcrição aparece como aviso', async ({ page }) => {
  await fakeRecorder(page, { brave: true, failRecognition: false })
  await page.route('**/api/chat', (route) => route.fulfill({ json: { models: ['nvidia/modelo-teste'] } }))
  await page.route('**/api/transcribe', (route) =>
    route.fulfill({ status: 502, json: { error: { message: 'Não foi possível transcrever o áudio. Tente de novo.' } } }),
  )
  await page.reload()
  await menu(page, 'Assistente')

  await page.getByRole('button', { name: 'Ditar com o microfone' }).click()
  await page.getByRole('button', { name: 'Parar o ditado' }).click()
  await expect(page.getByRole('alert')).toContainText('Não foi possível transcrever o áudio')
})

test.describe('api de transcrição', () => {
  test('recusa chamada sem login', async ({ request }) => {
    const response = await request.post('/api/transcribe', { headers: { 'Content-Type': 'audio/webm' }, data: Buffer.from('audio') })
    expect(response.status()).toBe(401)
  })

  test('recusa formato que não é áudio e áudio vazio', async ({ request }) => {
    const headers = { Authorization: 'Bearer dev-local' }
    expect((await request.post('/api/transcribe', { headers: { ...headers, 'Content-Type': 'text/plain' }, data: 'oi' })).status()).toBe(
      415,
    )
    expect(
      (await request.post('/api/transcribe', { headers: { ...headers, 'Content-Type': 'audio/webm' }, data: Buffer.alloc(0) })).status(),
    ).toBe(400)
  })
})

test.describe('api do assistente', () => {
  test('recusa chamada sem login', async ({ request }) => {
    expect((await request.get('/api/chat')).status()).toBe(401)
    expect((await request.post('/api/chat', { data: { messages: [{ role: 'user', content: 'oi' }] } })).status()).toBe(401)
  })

  test('recusa credencial que não é Bearer', async ({ request }) => {
    const response = await request.post('/api/chat', { headers: { Authorization: 'Basic abc' }, data: {} })
    expect(response.status()).toBe(401)
  })

  test('recusa pedido com corpo inválido ou modelo fora da lista', async ({ request }) => {
    const headers = { Authorization: 'Bearer dev-local' }
    expect((await request.post('/api/chat', { headers, data: {} })).status()).toBe(400)
    const outsideList = { messages: [{ role: 'user', content: 'oi' }], model: 'outro/modelo' }
    expect((await request.post('/api/chat', { headers, data: outsideList })).status()).toBe(400)
    const badImage = { messages: [{ role: 'user', content: 'oi' }], images: ['http://exemplo.com/nota.png'] }
    expect((await request.post('/api/chat', { headers, data: badImage })).status()).toBe(400)
  })

  test('lista os modelos configurados', async ({ request }) => {
    const response = await request.get('/api/chat', { headers: { Authorization: 'Bearer dev-local' } })
    expect(response.status()).toBe(200)
    expect((await response.json()).models.length).toBeGreaterThan(0)
  })
})

test('no celular o chat cabe na tela e o campo não provoca zoom', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'só no celular')
  await page.route('**/api/chat', (route) => route.fulfill({ json: { models: ['nvidia/modelo-teste'] } }))
  await menu(page, 'Assistente')

  const field = page.getByLabel('Sua pergunta')
  expect(parseFloat(await field.evaluate((el) => getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(16)

  const chat = page.locator('.assistant-chat')
  await chat.scrollIntoViewIfNeeded()
  const box = await chat.boundingBox()
  const height = page.viewportSize()?.height ?? 0
  expect(box?.height ?? Infinity).toBeLessThanOrEqual(height)
  await expect(page.getByRole('button', { name: 'Enviar' })).toBeInViewport()
})

test('o ditado escreve ao vivo no campo, não para na pausa e junta trechos repetidos', async ({ page }) => {
  await page.addInitScript(() => {
    class FakeRecognition {
      lang = ''
      continuous = false
      interimResults = false
      onresult: ((event: unknown) => void) | null = null
      onerror: ((event: unknown) => void) | null = null
      onend: (() => void) | null = null
      start() {
        ;(window as unknown as { fakeMic: FakeRecognition }).fakeMic = this
      }
      stop() {
        this.onend?.()
      }
      abort() {
        this.onend?.()
      }
      say(parts: string[], isFinal: boolean) {
        const results = parts.map((transcript) => Object.assign([{ transcript }], { isFinal }))
        this.onresult?.({ resultIndex: 0, results })
      }
    }
    Object.assign(window, { SpeechRecognition: FakeRecognition, webkitSpeechRecognition: FakeRecognition })
  })
  await page.route('**/api/chat', (route) => route.fulfill({ json: { models: ['nvidia/modelo-teste'] } }))
  await page.reload()
  await menu(page, 'Assistente')

  const field = page.getByLabel('Sua pergunta')
  await field.fill('Oi.')
  await page.getByRole('button', { name: 'Ditar com o microfone' }).click()
  await expect(page.getByRole('status')).toContainText('Ouvindo')
  expect(await page.evaluate(() => (window as unknown as { fakeMic: { continuous: boolean } }).fakeMic.continuous)).toBe(true)

  await page.evaluate(() =>
    (window as unknown as { fakeMic: { say: (p: string[], f: boolean) => void } }).fakeMic.say(['gastei trinta'], false),
  )
  await expect(field).toHaveValue('Oi. gastei trinta')

  await page.evaluate(() =>
    (window as unknown as { fakeMic: { say: (p: string[], f: boolean) => void } }).fakeMic.say(
      ['gastei trinta', 'gastei trinta no pix'],
      true,
    ),
  )
  await expect(field).toHaveValue('Oi. gastei trinta no pix')
  await expect(page.getByRole('button', { name: 'Parar o ditado' })).toBeVisible()

  await page.getByRole('button', { name: 'Parar o ditado' }).click()
  await expect(page.getByRole('button', { name: 'Ditar com o microfone' })).toBeVisible()
  await expect(field).toHaveValue('Oi. gastei trinta no pix')
})

test('sincronizar banco: cartão ligado depois da conta corrente busca desde o mês retrasado', async ({ page }) => {
  const feed = {
    accounts: [
      { id: 'conta-corrente', name: 'Conta Itaú final 1234', kind: 'BANK', subtype: 'CHECKING_ACCOUNT', balance: 900 },
      { id: 'cartao', name: 'Itaú Black final 9876', kind: 'CREDIT', subtype: 'CREDIT_CARD', balance: 80 },
    ],
    transactions: [
      {
        id: 'tx-mercado',
        accountId: 'conta-corrente',
        date: '2026-11-11',
        description: 'COMPRA MERCADO BOM PRECO',
        amount: 145.9,
        direction: 'out',
        method: 'debito',
        category: 'Mercado',
        installment_no: null,
        installment_total: null,
      },
    ],
  }
  const urls: URL[] = []
  await page.route('**/api/pluggy?**', (route) => {
    urls.push(new URL(route.request().url()))
    return route.fulfill({ json: feed })
  })

  // só a conta corrente: a primeira busca não pede período maior para o cartão sem dono
  await menu(page, 'Movimentações')
  await page.getByRole('button', { name: 'Sincronizar banco' }).click()
  await menu(page, 'Ajustes')
  await page.getByRole('group', { name: 'Dono de Conta Itaú final 1234' }).getByRole('button', { name: 'Bruno' }).click()
  await menu(page, 'Movimentações')
  await page.getByRole('button', { name: 'Sincronizar banco' }).click()
  await expect(page.getByRole('status')).toContainText('1 movimentação nova')

  // o cartão ligado agora busca desde 1/10; a conta corrente segue na janela curta
  await menu(page, 'Ajustes')
  await page.getByRole('group', { name: 'Dono de Itaú Black final 9876' }).getByRole('button', { name: 'Bruno' }).click()
  await page.getByLabel('Cartão de Itaú Black final 9876').selectOption({ label: 'Itaú' })
  await menu(page, 'Movimentações')
  await page.getByRole('button', { name: 'Sincronizar banco' }).click()
  await expect(page.getByRole('status')).toContainText('0 movimentações novas')
  const last = urls[urls.length - 1]
  expect(last.searchParams.get('fresh')).toBe('cartao')
  expect(last.searchParams.get('freshFrom')).toBe('2026-09-01')
  expect(last.searchParams.get('from')).toBe('2026-11-01')
})

test('sincronizar banco: conta nova pede dono, importa sem repetir e marca a suspeita de repetida', async ({ page }) => {
  const feed = {
    accounts: [
      { id: 'conta-corrente', name: 'Conta Itaú final 1234', kind: 'BANK', subtype: 'CHECKING_ACCOUNT', balance: 900 },
      { id: 'cartao', name: 'Itaú Black final 9876', kind: 'CREDIT', subtype: 'CREDIT_CARD', balance: 80 },
    ],
    transactions: [
      {
        id: 'tx-mercado',
        accountId: 'conta-corrente',
        date: '2026-11-04',
        description: 'COMPRA MERCADO BOM PRECO',
        amount: 145.9,
        direction: 'out',
        method: 'debito',
        category: 'Mercado',
        installment_no: null,
        installment_total: null,
      },
      {
        id: 'tx-posto',
        accountId: 'cartao',
        date: '2026-11-10',
        description: 'POSTO IPIRANGA',
        amount: 80,
        direction: 'out',
        method: 'credito',
        category: 'Combustível',
        installment_no: null,
        installment_total: null,
      },
    ],
  }
  let calls = 0
  await page.route('**/api/pluggy?**', (route) => {
    calls += 1
    return route.fulfill({ json: feed })
  })

  await menu(page, 'Movimentações')
  await page.getByRole('button', { name: 'Sincronizar banco' }).click()
  await expect(page.getByRole('status')).toContainText('0 movimentações novas, 2 conta(s) sem dono')

  await menu(page, 'Ajustes')
  await page.getByRole('group', { name: 'Dono de Conta Itaú final 1234' }).getByRole('button', { name: 'Bruno' }).click()
  await page.getByRole('group', { name: 'Dono de Itaú Black final 9876' }).getByRole('button', { name: 'Bruno' }).click()
  await page.getByLabel('Cartão de Itaú Black final 9876').selectOption({ label: 'Itaú' })

  await menu(page, 'Movimentações')
  await page.getByRole('button', { name: 'Sincronizar banco' }).click()
  await expect(page.getByRole('status')).toContainText('2 movimentações novas, 1 parecem repetidas')
  const list = page.locator('.movements')
  // a lista do mês tem várias páginas: busca as importadas
  const search = page.getByLabel('Buscar movimentações')
  await search.fill('posto')
  await expect(list.getByRole('button', { name: /POSTO IPIRANGA/ })).toContainText('Cartão Itaú')
  await search.fill('compra mercado')
  const notice = page.getByRole('group', { name: 'Resolver repetida: COMPRA MERCADO BOM PRECO' })
  await expect(notice).toContainText('Parece repetida. Mercado Bom Preço em 03/11.')

  // a segunda sincronização não repete o que já veio
  await page.getByRole('button', { name: 'Sincronizar banco' }).click()
  await expect(page.getByRole('status')).toContainText('0 movimentações novas')
  await search.fill('posto')
  await expect(list.getByRole('button', { name: /POSTO IPIRANGA/ })).toHaveCount(1)
  expect(calls).toBe(3)

  await search.fill('compra mercado')
  await list.getByRole('button', { name: /COMPRA MERCADO BOM PRECO/ }).click()
  await page.getByRole('button', { name: 'Não é repetida' }).click()
  await expect(list.getByRole('button', { name: /COMPRA MERCADO BOM PRECO/ })).toBeVisible()
  await expect(notice).toHaveCount(0)

  // a importada que foi excluída não volta na próxima sincronização
  await list.getByRole('button', { name: /COMPRA MERCADO BOM PRECO/ }).click()
  page.once('dialog', (dialog) => dialog.accept())
  await page.getByRole('button', { name: 'Excluir', exact: true }).click()
  await expect(list.getByRole('button', { name: /COMPRA MERCADO BOM PRECO/ })).toHaveCount(0)
  await page.getByRole('button', { name: 'Sincronizar banco' }).click()
  await expect(page.getByRole('status')).toContainText('0 movimentações novas')
  await expect(list.getByRole('button', { name: /COMPRA MERCADO BOM PRECO/ })).toHaveCount(0)
})

test('sincronizar banco: pagamento de conta da casa marca a conta como paga e não vira movimentação repetida', async ({ page }) => {
  await page.evaluate(() => {
    const scenario = {
      people: [
        { id: 'p1', emails: ['voce@exemplo.com'], name: 'Bruno' },
        { id: 'p2', emails: ['ana@exemplo.com'], name: 'Ana' },
      ],
      balances: [],
      voucherBalances: [],
      flexBalances: [],
      cards: [],
      cardInvoices: [],
      transactions: [],
      categories: [],
      shoppingLists: [],
      shoppingItems: [],
      wishlist: [],
      budgets: [],
      goals: [],
      goalContributions: [],
      ignoredBankTransactions: [],
      bankAccounts: [
        { id: 'conta-corrente', person: 'p1', card_id: null, name: 'Conta Itaú final 1234', kind: 'BANK', subtype: 'CHECKING_ACCOUNT' },
      ],
      houseBills: [{ id: 'aluguel-teste', name: 'Aluguel', due_day: 10, share: 0.5, sort: 0 }],
      houseAmounts: [{ bill_id: 'aluguel-teste', month: '2026-11', amount: 1537.4, paid: false }],
    }
    localStorage.setItem('gastos-casal-demo-v1', JSON.stringify(scenario))
  })
  const feed = {
    accounts: [{ id: 'conta-corrente', name: 'Conta Itaú final 1234', kind: 'BANK', subtype: 'CHECKING_ACCOUNT', balance: 900 }],
    transactions: [
      {
        id: 'tx-aluguel',
        accountId: 'conta-corrente',
        date: '2026-11-10',
        description: 'PIX ENVIADO ALUGUEL IMOBILIARIA',
        amount: 1537.4,
        direction: 'out',
        method: 'pix',
        category: 'Outros',
        installment_no: null,
        installment_total: null,
      },
      // mesmo valor, mas sem ser da casa: entra como movimentação normal
      {
        id: 'tx-loja',
        accountId: 'conta-corrente',
        date: '2026-11-11',
        description: 'COMPRA LOJA DE MOVEIS',
        amount: 1537.4,
        direction: 'out',
        method: 'debito',
        category: 'Compras',
        installment_no: null,
        installment_total: null,
      },
    ],
  }
  await page.route('**/api/pluggy?**', (route) => route.fulfill({ json: feed }))
  // já sincronizado: a primeira busca deste teste é a do botão
  await page.evaluate(() => localStorage.setItem('gastos-ultima-sincronizacao', String(Date.now())))
  await page.reload()

  await menu(page, 'Movimentações')
  await page.getByRole('button', { name: 'Sincronizar banco' }).click()
  await expect(page.getByRole('status')).toContainText('1 movimentação nova, 1 conta da casa quitada')

  const stored = () =>
    page.evaluate(() => {
      const saved = JSON.parse(localStorage.getItem('gastos-casal-demo-v1') ?? '{}') as {
        transactions: { external_id?: string }[]
        houseAmounts: { bill_id: string; paid: boolean }[]
      }
      return {
        imported: saved.transactions.filter((t) => t.external_id).map((t) => t.external_id),
        rentPaid: saved.houseAmounts.find((h) => h.bill_id === 'aluguel-teste')?.paid,
      }
    })
  expect(await stored()).toEqual({ imported: ['tx-loja'], rentPaid: true })

  // a busca seguinte relê o mesmo trecho: o aluguel continua fora das movimentações
  await page.getByRole('button', { name: 'Sincronizar banco' }).click()
  await expect(page.getByRole('status')).toHaveText(/^0 movimentações novas\.$/)
  expect(await stored()).toEqual({ imported: ['tx-loja'], rentPaid: true })
})

test('sincronizar banco: busca sozinho ao abrir o app e só de novo depois de 12 horas', async ({ page }) => {
  let calls = 0
  const feed = {
    accounts: [{ id: 'conta-corrente', name: 'Conta Teste final 1111', kind: 'BANK', subtype: 'CHECKING_ACCOUNT', balance: 900 }],
    transactions: [],
    missingItems: 0,
  }
  await page.route('**/api/pluggy?**', (route) => {
    calls++
    return route.fulfill({ json: feed })
  })
  await menu(page, 'Movimentações')
  await page.getByRole('button', { name: 'Sincronizar banco' }).click()
  await menu(page, 'Ajustes')
  await page.getByRole('group', { name: 'Dono de Conta Teste final 1111' }).getByRole('button', { name: 'Bruno' }).click()

  // dentro do intervalo não busca de novo
  await page.reload()
  await expect(page.getByRole('group', { name: 'Dono de Conta Teste final 1111' })).toBeVisible()
  expect(calls).toBe(1)

  await page.evaluate(() => localStorage.setItem('gastos-ultima-sincronizacao', String(Date.now() - 13 * 60 * 60_000)))
  await page.reload()
  await expect.poll(() => calls).toBe(2)
})

test('sincronizar banco: avisa quando um id de item não existe na aplicação da Pluggy', async ({ page }) => {
  await page.route('**/api/pluggy?**', (route) => route.fulfill({ json: { accounts: [], transactions: [], missingItems: 2 } }))
  await menu(page, 'Movimentações')
  await page.getByRole('button', { name: 'Sincronizar banco' }).click()
  await expect(page.getByRole('status')).toContainText('2 banco(s) não encontrado(s) na Pluggy: confira os PLUGGY_ITEM_IDS')
})

test('movimentações: 10 por página, sem os cards de categoria e maiores gastos', async ({ page, isMobile }) => {
  const categories = ['Mercado', 'Lazer', 'Casa', 'Compras', 'Saúde', 'Pets', 'Educação', 'Alimentação']
  const feed = {
    accounts: [{ id: 'conta-corrente', name: 'Conta Teste final 1111', kind: 'BANK', subtype: 'CHECKING_ACCOUNT', balance: 900 }],
    transactions: Array.from({ length: 25 }, (_, n) => ({
      id: `tx-${n}`,
      accountId: 'conta-corrente',
      date: '2026-11-04',
      description: `COMPRA TESTE ${n + 1}`,
      amount: 10 + n,
      direction: 'out',
      method: 'debito',
      category: categories[n % categories.length],
      installment_no: null,
      installment_total: null,
    })),
  }
  await page.route('**/api/pluggy?**', (route) => route.fulfill({ json: feed }))

  await menu(page, 'Movimentações')
  await page.getByRole('button', { name: 'Sincronizar banco' }).click()
  await menu(page, 'Ajustes')
  await page.getByRole('group', { name: 'Dono de Conta Teste final 1111' }).getByRole('button', { name: 'Bruno' }).click()
  await menu(page, 'Movimentações')
  await page.getByRole('button', { name: 'Sincronizar banco' }).click()

  const rows = page.locator('.movement-row')
  await expect(rows).toHaveCount(10)
  if (isMobile) {
    // no celular as próximas entram embaixo das que já estão na tela
    const first = await rows.first().innerText()
    await expect(page.getByText(/Mostrando 10 de \d+/)).toBeVisible()
    await page.getByRole('button', { name: 'Mostrar mais' }).click()
    await expect(rows).toHaveCount(20)
    expect(await rows.first().innerText()).toBe(first)
  } else {
    await expect(page.getByText(/Página 1 de \d+/)).toBeVisible()
    await expect(page.getByRole('button', { name: 'Anterior', exact: true })).toBeDisabled()

    await page.getByRole('button', { name: 'Próxima' }).click()
    await expect(page.getByText(/Página 2 de \d+/)).toBeVisible()
    expect(await rows.count()).toBeLessThanOrEqual(10)
    await page.getByRole('button', { name: 'Anterior', exact: true }).click()
    await expect(page.getByText(/Página 1 de \d+/)).toBeVisible()
  }

  await expect(page.getByRole('heading', { name: 'Por categoria' })).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Maiores gastos' })).toHaveCount(0)
})

test('aba Casa lista as compras da categoria Casa, soma no total e abre a movimentação', async ({ page }) => {
  await menu(page, 'Movimentações')
  await page.getByRole('button', { name: 'Adicionar movimentação' }).click()
  await page.getByLabel('Descrição').fill('Cortina da sala')
  await page.getByLabel('Valor (R$)').fill('120,00')
  await page.getByLabel('Forma de pagamento').selectOption('pix')
  await page.getByLabel('Categoria', { exact: true }).selectOption('Casa')
  await page.getByRole('button', { name: 'Salvar' }).click()

  await menu(page, 'Casa')
  const purchases = page.locator('section', { has: page.getByRole('heading', { name: 'Compras para a casa' }) })
  const purchase = purchases.getByRole('button', { name: /Cortina da sala/ })
  await expect(purchase).toContainText('120,00')
  await expect(page.getByText(/Compras R\$ [\d.,]+/)).toBeVisible()

  await purchase.click()
  await expect(page.getByLabel('Descrição')).toHaveValue('Cortina da sala')
})

test('api do banco recusa quando a Pluggy não está configurada', async ({ request }) => {
  const response = await request.get('/api/pluggy?from=2026-11-01', { headers: { Authorization: 'Bearer dev-local' } })
  expect(response.status()).toBe(503)
})

test('assistente vazio cumprimenta e a sugestão de conta vencida marca como paga', async ({ page }) => {
  await page.route('**/api/chat', (route) => route.fulfill({ json: { models: ['nvidia/modelo-teste'] } }))
  await page.clock.setFixedTime(new Date('2026-11-14T22:00:00'))
  await page.reload()
  await menu(page, 'Assistente')
  await expect(page.getByRole('heading', { name: 'Oi, Bruno. O que vamos ver hoje?' })).toBeVisible()

  const late = page.locator('.assistant-suggestion.late')
  await expect(late).toContainText('Vencida há 1 dia:')
  await expect(late).toContainText('Fone de ouvido (5x)')
  page.once('dialog', (dialog) => dialog.accept())
  await late.click()
  await expect(late).toHaveCount(0)
})

test('cartões resumem as faturas e, com a do mês paga, destacam a próxima', async ({ page }) => {
  await menu(page, 'Cartões')
  const summary = page.getByLabel('Resumo dos cartões')
  await expect(summary).toContainText('Faturas de novembro')
  await expect(summary).toContainText('R$ 1.810,30')
  await expect(summary).toContainText('Tudo pago')
  await expect(summary).toContainText('A pagar em dezembro')

  const itaú = page.locator('.card-panel', { hasText: 'Itaú' })
  await expect(itaú.locator('.invoice-paid')).toContainText('Novembro paga')
  await expect(itaú.locator('.invoice-now')).toContainText('Próxima: dezembro')
  await expect(itaú.getByLabel('Valor da fatura de novembro (R$)')).toHaveValue('1.050,30')
  await expect(itaú.getByRole('button', { name: 'Desmarcar paga' })).toBeVisible()

  await page.getByRole('button', { name: 'Próximo mês' }).click()
  await expect(itaú.locator('.invoice-now')).toContainText('Fatura de dezembro')
  await expect(itaú.locator('.invoice-paid')).toHaveCount(0)
  await itaú.getByRole('button', { name: 'Marcar paga' }).click()
  await expect(itaú.locator('.invoice-paid')).toContainText('Dezembro paga')
  await expect(itaú.locator('.invoice-now')).toContainText('Próxima: janeiro')
  await itaú.getByRole('button', { name: 'Desmarcar paga' }).click()
  await expect(itaú.locator('.invoice-now')).toContainText('Fatura de dezembro')
})

test('cartões: ver movimentações abre um modal com as compras da fatura, sem sair da aba', async ({ page }) => {
  await menu(page, 'Interesses')
  await page.locator('.interest-card', { hasText: 'Aspirador de pó robô' }).getByRole('button', { name: 'Comprar' }).click()
  await page.getByRole('dialog', { name: 'Aspirador de pó robô' }).getByRole('button', { name: 'Lançar compra · R$ 899,90' }).click()

  await menu(page, 'Cartões')
  const itaú = page.locator('.card-panel', { hasText: 'Itaú' })
  await itaú.getByRole('button', { name: 'Ver movimentações' }).click()
  const dialog = page.getByRole('dialog', { name: 'Itaú · fatura de novembro' })
  await expect(dialog.locator('.card-purchases li', { hasText: 'Aspirador de pó robô' })).toContainText('899,90')
  await expect(dialog).toContainText('Mais R$ 1.050,30 digitados direto na fatura')
  await dialog.getByRole('button', { name: 'Fechar' }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page.getByLabel('Resumo dos cartões')).toBeVisible()
})

test('cartões: num mês que já passou a fatura paga continua na tela e editável', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-12T22:00:00'))
  await page.reload()
  await menu(page, 'Cartões')
  const itaú = page.locator('.card-panel', { hasText: 'Itaú' })
  await expect(itaú.locator('.invoice-now')).toContainText('Fatura de dezembro')

  await page.getByRole('button', { name: 'Mês anterior' }).click()
  await expect(itaú.locator('.invoice-paid')).toContainText('Novembro paga')
  await expect(itaú.locator('.invoice-now')).toContainText('Próxima: dezembro')
  await expect(itaú.getByLabel('Valor da fatura de novembro (R$)')).toHaveValue('1.050,30')
  await expect(itaú.getByRole('button', { name: 'Desmarcar paga' })).toBeVisible()
})

test('na visão geral as setas trocam o cartão e as próximas faturas acompanham', async ({ page }) => {
  const cards = page.locator('.ov-col', { hasText: 'Gerenciar' })
  await openUpcoming(page)
  await expect(cards.getByRole('button', { name: 'Cartão anterior' })).toBeDisabled()
  await expect(cards.locator('h3')).toHaveText('Próximas faturas · Itaú')

  await cards.getByRole('button', { name: 'Próximo cartão' }).click()
  await expect(cards.locator('h3')).toHaveText('Próximas faturas · Renner')
  await expect(cards.getByRole('button', { name: 'Cartão Renner' })).toHaveAttribute('aria-pressed', 'true')
  await expect(cards.getByRole('button', { name: 'Cartão anterior' })).toBeEnabled()
})

test('interesses: no dividir cada um pode dar um valor e o outro completa o total', async ({ page }) => {
  await menu(page, 'Interesses')
  await page.locator('.interest-card', { hasText: 'Aspirador de pó robô' }).getByRole('button', { name: 'Comprar' }).click()
  const dialog = page.getByRole('dialog', { name: 'Aspirador de pó robô' })
  await dialog.getByRole('button', { name: 'Dividir' }).click()
  await dialog.getByLabel('Bruno dá').fill('500')
  await expect(dialog.getByLabel('Ana dá')).toHaveValue('399,90')
  await dialog.getByRole('radio', { name: /Cada um no Pix/ }).click()
  await dialog.getByRole('button', { name: /Lançar/ }).click()

  await pickCouple(page)
  await menu(page, 'Movimentações')
  const rows = page.locator('.movement-row', { hasText: 'Aspirador de pó robô' })
  await expect(rows).toHaveCount(2)
  await expect(rows.filter({ hasText: '500,00' })).toHaveCount(1)
  await expect(rows.filter({ hasText: '399,90' })).toHaveCount(1)
})

test('visão geral: despesas do mês mostram as faturas e a faixa de atenção só aparece com conta vencida', async ({ page }) => {
  const expenses = page.locator('.ov-expenses')
  await expect(expenses).toContainText('Faturas de cartão')
  await expect(expenses).toContainText('Gastos de Bruno em')
  await expect(page.locator('.ov-attention')).toHaveCount(0)
})

test('divisão da casa soma contas fixas e compras da categoria Casa e o acerto deixa em 50/50', async ({ page, isMobile }) => {
  await page.getByRole('button', { name: 'Próximo mês' }).click()
  const house = page.locator('.ov-house')
  // no celular o detalhe fica na aba Casa
  if (!isMobile) await expect(house).toContainText('Contas fixas')
  const settle = house.getByRole('button', { name: 'Marcar acertado' })
  if (await settle.isVisible()) {
    await settle.click()
    await expect(house).toContainText('Dividido em 50/50')
  }
  await expect(house).not.toContainText('Maiores contas')
})

test('parcelamentos mostram quanto sai por mês e quando acabam', async ({ page }) => {
  await menu(page, 'Interesses')
  await page.locator('.interest-card', { hasText: 'Aspirador de pó robô' }).getByRole('button', { name: 'Comprar' }).click()
  const dialog = page.getByRole('dialog', { name: 'Aspirador de pó robô' })
  await dialog.getByLabel('Parcelas').selectOption('3')
  await dialog.getByRole('button', { name: /Lançar/ }).click()

  await menu(page, 'Visão geral')
  const plans = page.locator('.ov-installments')
  await openUpcoming(page)
  await expect(plans).toContainText('Aspirador de pó robô')
  await expect(plans).toContainText('1/3')
  await expect(plans).toContainText('Ainda faltam R$ 599,92')
  await expect(plans).toContainText('Em fevereiro as parcelas acabam')
})

test('divisão da casa ignora entradas da categoria Casa que não são acerto (ex.: reserva vinda de outro banco)', async ({ page }) => {
  await page.getByRole('button', { name: 'Próximo mês' }).click()
  const house = page.locator('.ov-house')
  const before = await house.locator('.big').innerText()

  await menu(page, 'Movimentações')
  await page.getByRole('button', { name: 'Adicionar movimentação' }).click()
  await page.getByRole('button', { name: 'Entrada' }).click()
  await page.getByLabel('Descrição').fill('Aluguel - Dezembro')
  await page.getByLabel('Valor (R$)').fill('750,00')
  await page.getByLabel('Forma de pagamento').selectOption('pix')
  await page.getByLabel('Categoria', { exact: true }).selectOption('Casa')
  await page.getByRole('button', { name: 'Salvar' }).click()

  await menu(page, 'Visão geral')
  await expect(house.locator('.big')).toHaveText(before)
})

test('atualizar saldos: o modal do resumo grava só o que foi preenchido e exige pelo menos um valor', async ({ page, isMobile }) => {
  const summary = page.locator('.ov-summary')
  const mini = (label: string) => summary.locator('.ov-mini', { hasText: label })
  const open = () => page.locator('.ov-summary').getByRole('button', { name: 'Atualizar saldos' }).click()
  const dialog = page.getByRole('dialog', { name: 'Atualizar saldos' })

  await open()
  // foco começa no primeiro campo e o Tab não sai do modal
  await expect(dialog.getByLabel('Saldo da conta')).toBeFocused()
  await dialog.getByRole('button', { name: 'Atualizar' }).focus()
  await page.keyboard.press('Tab')
  await expect(dialog.getByLabel('Saldo da conta')).toBeFocused()
  await dialog.getByRole('button', { name: 'Atualizar' }).click()
  await expect(dialog.getByRole('alert')).toHaveText('Preencha pelo menos um saldo.')

  await dialog.getByLabel('Saldo do VR').fill('12,26')
  await dialog.getByLabel('Saldo Flexível').fill('40')
  await dialog.getByRole('button', { name: 'Atualizar' }).click()
  await expect(dialog).toHaveCount(0)
  if (isMobile) {
    await expect(summary).toContainText('VR R$ 12,26 · Flexível R$ 40,00')
  } else {
    await expect(mini('Saldo do VR')).toContainText('R$ 12,26')
    await expect(mini('Saldo Flexível')).toContainText('R$ 40,00')
  }
  // a conta não foi preenchida: continua com o saldo que já tinha
  await expect(mini('Saldo da conta')).toContainText('R$ 545,50')

  await open()
  await dialog.getByLabel('Saldo da conta').fill('abc')
  await dialog.getByRole('button', { name: 'Atualizar' }).click()
  await expect(dialog.getByRole('alert')).toHaveText('Valor inválido em Saldo da conta.')
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(page.locator('.ov-summary').getByRole('button', { name: 'Atualizar saldos' })).toBeFocused()
})

test('assistente propõe atualizar o saldo do VR e só grava depois de confirmar', async ({ page }) => {
  const call = { index: 0, function: { name: 'atualizar_saldo', arguments: JSON.stringify({ target: 'vr', amount: 12.26 }) } }
  await page.route('**/api/chat', async (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ json: { models: ['nvidia/modelo-teste'] } })
    return route.fulfill({
      contentType: 'text/event-stream',
      body: `data: ${JSON.stringify({ choices: [{ delta: { tool_calls: [call] } }] })}\n\ndata: [DONE]\n\n`,
    })
  })

  await menu(page, 'Assistente')
  await page.getByLabel('Sua pergunta').fill('meu saldo do VR é 6,83 flexível mais 5,43 de refeição')
  await page.getByRole('button', { name: 'Enviar' }).click()

  const card = page.getByRole('group', { name: 'Saldo proposto' })
  await expect(card).toContainText('VR')
  await expect(card).toContainText('R$ 12,26')
  await card.getByRole('button', { name: 'Confirmar' }).click()
  await expect(card).toContainText('Saldo atualizado.')

  await menu(page, 'Visão geral')
  await expect(page.locator('.ov-summary')).toContainText(/VR\s*R\$ 12,26/)
})

test('visão geral: maiores gastos mostram os 4 maiores e o item abre movimentações', async ({ page }) => {
  // a posição ao lado da divisão da casa fica no teste de ordem dos cards
  const top = page.locator('section', { has: page.getByRole('heading', { name: 'Maiores gastos' }) })
  await expect(top.locator('.top-spend')).toHaveCount(4)
  await expect(top.locator('.top-spends-foot')).toContainText('Esses 4 somam 55% do gasto do mês')

  await top.locator('.top-spend').first().click()
  await expect(page.getByText('Gasto em novembro')).toBeVisible()
  await expect(page.locator('.movements-summary .ov-head')).toContainText('Bruno')
})
