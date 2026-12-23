import { expect, type Locator, type Page } from '@playwright/test'
import type { Data, Transaction } from '../../frontend/src/domain/types'

const DEMO_KEY = 'gastos-casal-demo-v1'

/** No celular o menu fica numa gaveta, que abre antes do clique. */
export async function openTab(page: Page, name: string) {
  const open = page.getByRole('button', { name: 'Abrir menu' })
  if ((await open.isVisible()) && (await open.getAttribute('aria-expanded')) !== 'true') await open.click()
  await page.getByRole('button', { name, exact: true }).click()
}

/** No computador o Casal fica na barra de cima; no celular, no botão de quem são os números. */
export async function pickCouple(page: Page) {
  const phoneMenu = page.getByRole('button', { name: /^De quem:/ })
  if (await phoneMenu.isVisible()) await phoneMenu.click()
  await page.getByRole('button', { name: 'Casal', exact: true }).locator('visible=true').click()
}

/** Clica no botão só quando ele existe na tela: no celular alguns blocos começam fechados. */
async function clickIfShown(button: Locator) {
  if (await button.isVisible()) await button.click()
}

/** No celular, sobra, parcelas, assinaturas e cartões da Visão geral ficam na segunda aba. */
export const openUpcoming = (page: Page) => clickIfShown(page.getByRole('button', { name: 'Próximos meses', exact: true }))

/** No celular a lista de contas a pagar abre em Ver contas. */
export const openBills = (page: Page) => clickIfShown(page.getByRole('button', { name: 'Ver contas', exact: true }))

/** No celular pago, gasto fixo, repetir e outra conta ficam recolhidos na folha. */
export const openMoreOptions = (page: Page) => clickIfShown(page.locator('.sheet-more > summary'))

/** No celular o formulário de Interesses abre em Colar link. */
export const openInterestForm = (page: Page) => clickIfShown(page.getByRole('button', { name: 'Colar link', exact: true }))

export const tx = (fields: Partial<Transaction> & Pick<Transaction, 'date' | 'amount' | 'category' | 'description'>): Transaction => ({
  id: crypto.randomUUID(),
  person: 'p1',
  direction: 'out',
  method: 'pix',
  card_id: null,
  installment_no: null,
  installment_total: null,
  created_at: `${fields.date}T12:00:00Z`,
  paid: true,
  series_id: null,
  is_fixed: false,
  ...fields,
})

/** Troca os dados do modo local por um cenário montado à mão e recarrega. */
export async function loadScenario(page: Page, scenario: Partial<Data>) {
  const data: Data = {
    people: [
      { id: 'p1', emails: ['voce@exemplo.com'], name: 'Bruno' },
      { id: 'p2', emails: ['ana@exemplo.com'], name: 'Ana' },
    ],
    balances: [],
    voucherBalances: [],
    flexBalances: [],
    cards: [],
    cardInvoices: [],
    houseBills: [],
    houseAmounts: [],
    transactions: [],
    categories: [],
    shoppingLists: [],
    shoppingItems: [],
    wishlist: [],
    bankAccounts: [],
    budgets: [],
    goals: [],
    goalContributions: [],
    ignoredBankTransactions: [],
    ...scenario,
  }
  await page.evaluate(([key, value]) => localStorage.setItem(key, value), [DEMO_KEY, JSON.stringify(data)])
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Olá, Bruno!' })).toBeVisible()
}
