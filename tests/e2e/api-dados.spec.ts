import { expect, test } from '@playwright/test'

// No modo de teste não há banco: a API valida acesso e dados e só então responderia 503 por falta do Supabase.
const auth = { Authorization: 'Bearer dev-local' }
const validTransaction = {
  id: '5b0f6a0e-8f3c-4a43-9d4b-2f7a3c1e9b10',
  person: 'p1',
  date: '2026-12-15',
  description: 'Mercado',
  amount: 120.5,
  direction: 'out',
  method: 'pix',
  card_id: null,
  category: 'Mercado',
  installment_no: null,
  installment_total: null,
  created_at: '2026-12-15T10:00:00Z',
  paid: true,
  series_id: null,
  is_fixed: false,
}

test.describe('API de dados', () => {
  test.skip(({ isMobile }) => isMobile, 'a API não depende do aparelho')

  test('sem token responde 401 com os headers de segurança', async ({ request }) => {
    const response = await request.get('/api/data')
    expect(response.status()).toBe(401)
    const headers = response.headers()
    expect(headers['x-content-type-options']).toBe('nosniff')
    expect(headers['x-frame-options']).toBe('DENY')
    expect(headers['content-security-policy']).toContain("default-src 'none'")
    expect(headers['cache-control']).toBe('no-store')
    expect((await request.post('/api/couple', { data: { myName: 'Ana' } })).status()).toBe(401)
    expect((await request.get('/api/conversations', { headers: { Authorization: 'Basic abc' } })).status()).toBe(401)
  })

  test('mudança inválida responde 400 com o campo, sem ecoar o valor', async ({ request }) => {
    const bad = { ops: [{ type: 'upsertTransactions', transactions: [{ ...validTransaction, amount: -999.99 }] }] }
    const response = await request.post('/api/data', { headers: auth, data: bad })
    expect(response.status()).toBe(400)
    const body = await response.text()
    expect(body).toContain('ops.0.transactions.0.amount')
    expect(body).not.toContain('999.99')
  })

  test('recusa operação desconhecida, pessoa fora do casal e corpo que não é JSON', async ({ request }) => {
    const unknownOp = { ops: [{ type: 'dropTable', table: 'transactions' }] }
    expect((await request.post('/api/data', { headers: auth, data: unknownOp })).status()).toBe(400)
    const stranger = { ops: [{ type: 'upsertTransactions', transactions: [{ ...validTransaction, person: 'p3' }] }] }
    expect((await request.post('/api/data', { headers: auth, data: stranger })).status()).toBe(400)
    const firstPerson = { ops: [{ type: 'addPerson', person: { id: 'p1', emails: [], name: 'Outra' } }] }
    expect((await request.post('/api/data', { headers: auth, data: firstPerson })).status()).toBe(400)
    const notJson = await request.post('/api/data', { headers: { ...auth, 'Content-Type': 'application/json' }, data: '{quebrado' })
    expect(notJson.status()).toBe(400)
    expect((await request.post('/api/data', { headers: auth, data: { ops: [] } })).status()).toBe(400)
  })

  test('mudança válida passa da validação e esbarra só na falta do banco', async ({ request }) => {
    const ok = { ops: [{ type: 'upsertTransactions', transactions: [validTransaction] }] }
    const response = await request.post('/api/data', { headers: auth, data: ok })
    expect(response.status()).toBe(503)
    expect(await response.json()).toEqual({ error: { message: 'O banco de dados ainda não foi configurado.' } })
  })

  test('conversas e cadastro validam a entrada', async ({ request }) => {
    expect((await request.delete('/api/conversations?id=nao-e-uuid', { headers: auth })).status()).toBe(400)
    expect((await request.get('/api/conversations?id=1%27%20or%201=1', { headers: auth })).status()).toBe(400)
    const longName = { myName: 'x'.repeat(41) }
    expect((await request.post('/api/couple', { headers: auth, data: longName })).status()).toBe(400)
    expect((await request.post('/api/couple', { headers: auth, data: { myName: 'Ana' } })).status()).toBe(503)
  })
})
