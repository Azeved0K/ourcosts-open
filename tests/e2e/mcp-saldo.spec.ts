import { expect, test } from '@playwright/test'
import { balanceRow } from '../../backend/mcp/balanceRow.mjs'

test('saldo pelo MCP: conta é o padrão e o VR leva o tipo voucher', () => {
  expect(balanceRow('p1', 130.03)).toEqual({ person: 'p1', amount: 130.03 })
  expect(balanceRow('p1', 130.03, 'conta')).toEqual({ person: 'p1', amount: 130.03 })
  expect(balanceRow('p1', 12.256, 'vr')).toEqual({ person: 'p1', amount: 12.26, kind: 'voucher' })
  expect(balanceRow('p1', 40, 'flexivel')).toEqual({ person: 'p1', amount: 40, kind: 'flex' })
})
