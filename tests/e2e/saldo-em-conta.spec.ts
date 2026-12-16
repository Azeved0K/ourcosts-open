import { expect, test, type Page } from '@playwright/test'

/** Roda movementsSince no navegador, onde o Vite resolve o módulo; saldo informado de R$ 100 hoje. */
async function movedSince(page: Page, rows: { dayOffset: number; amount: number; createdAfterBalance: boolean; outside?: boolean }[]) {
  return page.evaluate(async (list) => {
    const { movementsSince } = await import('/src/domain/lib.ts')
    const dayOf = (offset: number) => {
      const d = new Date()
      d.setDate(d.getDate() + offset)
      return d.toLocaleDateString('sv-SE')
    }
    const balance = { id: 'b', person: 'p1', amount: 100, created_at: new Date(Date.now() - 60_000).toISOString() }
    const transactions = list.map((r, n) => ({
      id: `t${n}`,
      person: 'p1',
      date: dayOf(r.dayOffset),
      description: 'x',
      amount: r.amount,
      direction: 'out',
      method: 'pix',
      category: 'Outros',
      outside_account: r.outside ?? false,
      created_at: new Date(Date.now() + (r.createdAfterBalance ? 0 : -120_000)).toISOString(),
    }))
    return movementsSince({ transactions } as never, 'p1', balance as never)
  }, rows)
}

test('saldo em conta: conta com data futura não mexe no saldo de hoje', async ({ page }) => {
  await page.goto('/')
  expect(await movedSince(page, [{ dayOffset: 0, amount: 30, createdAfterBalance: true }])).toBe(-30)
  expect(
    await movedSince(page, [
      { dayOffset: 0, amount: 30, createdAfterBalance: true },
      { dayOffset: 5, amount: 750, createdAfterBalance: true },
    ]),
  ).toBe(-30)
})

test('saldo em conta: lançamento criado antes do saldo não é contado de novo', async ({ page }) => {
  await page.goto('/')
  expect(await movedSince(page, [{ dayOffset: 0, amount: 30, createdAfterBalance: false }])).toBe(0)
})

test('saldo em conta: movimentação de outro banco não mexe no saldo', async ({ page }) => {
  await page.goto('/')
  expect(await movedSince(page, [{ dayOffset: 0, amount: 750, createdAfterBalance: true, outside: true }])).toBe(0)
})

test('saldo em conta: o salário cai até o 5º dia útil de cada mês', async ({ page }) => {
  await page.goto('/')
  const fifthBusinessDays = await page.evaluate(async () => {
    const { fifthBusinessDay } = await import('/src/domain/lib.ts')
    return ['2026-11', '2026-12', '2027-01'].map(fifthBusinessDay)
  })
  // nov/2026 começa no domingo, dez/2026 na terça e jan/2027 na sexta
  expect(fifthBusinessDays).toEqual([6, 7, 7])
})

test.describe('à noite no horário de Brasília', () => {
  test.use({ timezoneId: 'America/Sao_Paulo' })

  test('saldo em conta: gasto de hoje depois das 21h entra no saldo de agora', async ({ page }) => {
    // 22h30 em Brasília já é dia 2 em UTC; o saldo foi informado às 22h e o gasto é do dia 1
    await page.clock.setFixedTime(new Date('2026-12-02T01:30:00Z'))
    await page.goto('/')
    const moved = await page.evaluate(async () => {
      const { movementsSince } = await import('/src/domain/lib.ts')
      const balance = { id: 'b', person: 'p1', amount: 100, created_at: '2026-12-02T01:00:00.000Z' }
      const spent = {
        id: 't',
        person: 'p1',
        date: '2026-12-01',
        description: 'Mercado',
        amount: 30,
        direction: 'out',
        method: 'pix',
        category: 'Mercado',
        paid: true,
        created_at: '2026-12-02T01:20:00.000Z',
      }
      return movementsSince({ transactions: [spent] } as never, 'p1', balance as never)
    })
    expect(moved).toBe(-30)
  })
})
