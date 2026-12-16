import { expect, test } from '@playwright/test'

test('sync: parcela futura do cartão não empurra o início da busca para o futuro', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const { feedUrl } = await import('/src/domain/bankImport.ts')
    const { addDays, todayString } = await import('/src/domain/week.ts')
    const today = todayString()
    const imported = (id: string, date: string) => ({
      id,
      person: 'p1',
      date,
      description: 'Compra parcelada',
      amount: 50,
      direction: 'out',
      method: 'credito',
      card_id: 'cartao',
      installment_no: 3,
      installment_total: 3,
      created_at: '2000-01-01T00:00:00Z',
      external_id: `ext-${id}`,
      paid: true,
      series_id: null,
      is_fixed: false,
    })
    const data = {
      bankAccounts: [],
      transactions: [imported('antiga', addDays(today, -20)), imported('parcela', addDays(today, 60))],
    }
    const from = new URL(feedUrl(data as never), 'http://localhost').searchParams.get('from')
    return { from, expected: addDays(today, -30) }
  })
  expect(result.from).toBe(result.expected)
})
