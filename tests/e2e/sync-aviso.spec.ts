import { expect, test, type Page } from '@playwright/test'

/** Conta prevista do mês (ex.: curso pago por Pix), pendente ou já paga. */
const planned = (paid: boolean) => ({
  id: 'curso-nov',
  person: 'p1',
  date: '2026-11-15',
  description: 'Curso online (12x)',
  amount: 39.9,
  direction: 'out',
  method: 'debito',
  category: 'Educação',
  card_id: null,
  installment_no: null,
  installment_total: null,
  created_at: '2000-01-01T00:00:00Z',
  paid,
  series_id: 'curso',
  is_fixed: true,
})

const feed = {
  accounts: [{ id: 'conta', name: 'Conta', kind: 'BANK', subtype: 'CHECKING_ACCOUNT', balance: 100 }],
  transactions: [
    {
      id: 'novo',
      accountId: 'conta',
      date: '2026-11-13',
      description: 'LOJA ONLINE',
      amount: 39.9,
      direction: 'out',
      method: 'pix',
      category: 'Outros',
      installment_no: null,
      installment_total: null,
    },
  ],
}

/** Roda planBankImport no navegador, onde o Vite resolve o módulo. */
async function plan(page: Page, transactions: unknown[]) {
  const data = {
    bankAccounts: [{ id: 'conta', person: 'p1', card_id: null, name: 'Conta', kind: 'BANK', subtype: 'CHECKING_ACCOUNT' }],
    transactions,
    cards: [],
    cardInvoices: [],
    houseBills: [],
    houseAmounts: [],
    ignoredBankTransactions: [],
  }
  return page.evaluate(
    async ({ data, feed }) => {
      const { planBankImport } = await import('/src/domain/bankImport.ts')
      const result = planBankImport(data as never, feed as never)
      return {
        created: result.transactions.map((t) => t.duplicate_hint ?? null),
        settled: result.settled.map((t) => ({
          id: t.id,
          paid: t.paid,
          external_id: t.external_id,
          date: t.date,
          description: t.description,
        })),
      }
    },
    { data, feed },
  )
}

test('sync: pagamento do banco quita a conta pendente do mês em vez de criar outra', async ({ page }) => {
  await page.goto('/')
  const result = await plan(page, [planned(false)])
  expect(result.created).toEqual([])
  expect(result.settled).toEqual([
    { id: 'curso-nov', paid: true, external_id: 'novo', date: '2026-11-13', description: 'Curso online (12x)' },
  ])
})

test('sync: conta já paga à mão com o mesmo valor marca a importada como repetida', async ({ page }) => {
  await page.goto('/')
  const result = await plan(page, [{ ...planned(true), date: '2026-11-12' }])
  expect(result.settled).toEqual([])
  expect(result.created).toEqual(['Curso online (12x) em 12/11'])
})
