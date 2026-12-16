import { expect, test } from '@playwright/test'
import { findHouseBill, houseAmountRow } from '../../backend/mcp/houseBill.mjs'

const bills = [
  { id: 'aluguel', name: 'Aluguel' },
  { id: 'luz', name: 'Luz' },
  { id: 'internet', name: 'Internet Vivo' },
  { id: 'internet2', name: 'Internet Claro' },
]

test('conta da casa pelo MCP: acha pelo nome sem acento nem caixa e avisa quando é ambíguo', () => {
  expect(findHouseBill(bills, 'ALUGUEL')).toEqual({ bill: bills[0] })
  expect(findHouseBill(bills, 'vivo')).toEqual({ bill: bills[2] })
  expect(findHouseBill(bills, 'internet').error).toContain('Mais de uma conta da casa')
  expect(findHouseBill(bills, 'água').error).toContain('não encontrada')
})

test('conta da casa pelo MCP: muda o valor mantendo o pago e exige valor quando o mês está vazio', () => {
  const previous = { amount: 750, paid: true }
  expect(houseAmountRow('aluguel', '2026-12', { valor: 396.72 }, previous)).toEqual({
    row: { bill_id: 'aluguel', month: '2026-12', amount: 396.72, paid: true },
  })
  expect(houseAmountRow('aluguel', '2026-12', { paga: false }, previous)).toEqual({
    row: { bill_id: 'aluguel', month: '2026-12', amount: 750, paid: false },
  })
  expect(houseAmountRow('aluguel', '2026-12', { paga: true }, null).error).toContain('informe o valor')
  expect(houseAmountRow('aluguel', '2026-12', {}, previous).error).toContain('Informe o valor ou se a conta foi paga')
})
