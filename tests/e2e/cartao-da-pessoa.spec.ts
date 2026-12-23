import { expect, test, type Page } from '@playwright/test'
import type { Card } from '../../frontend/src/domain/types'
import { loadScenario, openTab, pickCouple } from './apoio'

const card = (id: string, person: string, sort: number): Card => ({
  id,
  person,
  name: id,
  style: 'purple',
  closing_day: 5,
  due_day: 15,
  credit_limit: null,
  sort,
})

async function openCreditForm(page: Page, cards: Card[]) {
  await page.clock.setFixedTime(new Date('2026-11-12T22:00:00'))
  await page.goto('/')
  await loadScenario(page, { cards })
  await openTab(page, 'Movimentações')
  await page.getByRole('button', { name: 'Adicionar movimentação' }).click()
  const form = page.getByRole('dialog')
  await form.getByLabel('Forma de pagamento').selectOption('credito')
  return form
}

test('trocar De quem no crédito passa para o primeiro cartão da pessoa escolhida', async ({ page }) => {
  const form = await openCreditForm(page, [card('azul', 'p1', 0), card('verde', 'p1', 1), card('laranja', 'p2', 2)])
  await form.getByLabel('Cartão').selectOption('verde')
  await form.getByLabel('De quem').selectOption('p2')
  await expect(form.getByLabel('Cartão')).toHaveValue('laranja')

  await form.getByLabel('Descrição').fill('Passagem')
  await form.getByLabel('Valor (R$)').fill('300')
  await form.getByRole('button', { name: 'Salvar' }).click()
  await expect(form).toHaveCount(0)
  // confere o que foi gravado, porque o campo pode mostrar um cartão e salvar outro
  await pickCouple(page)
  await expect(page.locator('.movement-row', { hasText: 'Passagem' })).toContainText('Cartão laranja')
})

test('trocar De quem no crédito para quem não tem cartão deixa a compra sem cartão', async ({ page }) => {
  const form = await openCreditForm(page, [card('azul', 'p1', 0)])
  await expect(form.getByLabel('Cartão')).toHaveValue('azul')
  await form.getByLabel('De quem').selectOption('p2')
  await expect(form.getByLabel('Cartão')).toHaveValue('')

  await form.getByLabel('Descrição').fill('Passagem')
  await form.getByLabel('Valor (R$)').fill('300')
  await form.getByRole('button', { name: 'Salvar' }).click()
  await expect(form).toHaveCount(0)
  await pickCouple(page)
  const row = page.locator('.movement-row', { hasText: 'Passagem' })
  await expect(row).toBeVisible()
  await expect(row).not.toContainText('Cartão azul')
})
