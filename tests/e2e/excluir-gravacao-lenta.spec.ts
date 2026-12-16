import { expect, test } from '@playwright/test'

// Modo com backend: a sessão de login vem pronta e o /api/data é simulado, com a gravação demorando de propósito.
test.use({ baseURL: 'http://localhost:5191' })

const EMAIL = 'teste@exemplo.com'
const today = new Date().toLocaleDateString('sv-SE')

function transaction(id: string, description: string) {
  return {
    id,
    person: 'p1',
    date: today,
    description,
    amount: 50,
    direction: 'out',
    method: 'pix',
    card_id: null,
    category: 'Outros',
    installment_no: null,
    installment_total: null,
    created_at: `${today}T10:00:00Z`,
    paid: true,
    series_id: null,
    is_fixed: false,
  }
}

const emptyData = {
  people: [{ id: 'p1', emails: [EMAIL], name: 'Bruno' }],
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
}

const session = {
  access_token: 'token-de-teste',
  refresh_token: 'refresh-de-teste',
  token_type: 'bearer',
  expires_in: 3600,
  expires_at: Math.floor(Date.now() / 1000) + 24 * 3600,
  user: {
    id: '00000000-0000-4000-8000-000000000001',
    aud: 'authenticated',
    role: 'authenticated',
    email: EMAIL,
    app_metadata: {},
    user_metadata: {},
  },
}

test('registro excluído não volta quando a tela recarrega antes de a gravação terminar', async ({ page, isMobile }) => {
  test.skip(isMobile, 'a disputa entre leitura e gravação não depende do aparelho')

  let stored = { ...emptyData, transactions: [transaction('5b0f6a0e-8f3c-4a43-9d4b-2f7a3c1e9b11', 'Padaria do teste')] }
  let reads = 0
  await page.route('**://exemplo.supabase.co/**', (route) => route.abort())
  await page.route('**/api/data', async (route) => {
    if (route.request().method() === 'GET') {
      reads++
      return route.fulfill({ json: stored })
    }
    // a gravação demora: a leitura disparada pelo foco chega antes dela
    const { ops } = route.request().postDataJSON() as { ops: { type: string; ids?: string[] }[] }
    await new Promise((resolve) => setTimeout(resolve, 1500))
    for (const op of ops) {
      if (op.type === 'deleteTransactions') stored = { ...stored, transactions: stored.transactions.filter((t) => !op.ids?.includes(t.id)) }
    }
    return route.fulfill({ status: 204 })
  })
  await page.route('**/api/{chat,conversations,couple}**', (route) => route.fulfill({ json: [] }))
  await page.addInitScript((value) => localStorage.setItem('sb-exemplo-auth-token', value), JSON.stringify(session))

  await page.goto('/movimentacoes')
  const row = page.getByRole('button', { name: /Padaria do teste/ })
  await expect(row).toBeVisible()
  // a recarga ao voltar para a janela só roda 2 s depois da anterior
  await page.waitForTimeout(2100)

  await row.click()
  page.once('dialog', (dialog) => dialog.accept())
  await page.getByRole('button', { name: 'Excluir', exact: true }).click()
  await expect(row).toHaveCount(0)

  const readsBefore = reads
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await expect.poll(() => reads).toBeGreaterThan(readsBefore)
  // a leitura chegou com o registro antigo; ele não pode reaparecer
  await page.waitForTimeout(500)
  await expect(row).toHaveCount(0)
  await page.waitForTimeout(1500)
  await expect(row).toHaveCount(0)
})
