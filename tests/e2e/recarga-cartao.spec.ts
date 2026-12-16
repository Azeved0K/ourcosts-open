import { expect, test } from '@playwright/test'
import { pairCardTopUps } from '../../backend/src/domain/bank/cardTopUp'

const topUp = (id: string, date: string, amount: number) => ({ id, date, description: 'Recarga em carteira via Cartão de Crédito', amount })
const pix = (id: string, date: string, amount: number, tail: string) => ({ id, date, description: `PIX ENVIADO LOJA ${tail}`, amount })

test('recarga com cartão: a recarga some e o Pix pago no cartão vira crédito', () => {
  const list = [
    topUp('r1', '2026-11-03T10:00:00Z', 80),
    pix('p1', '2026-11-03T10:01:00Z', -80, 'COM CARTAO'),
    pix('p2', '2026-11-03', -15, 'COM SALDO'),
  ]
  const { transactions, onCard } = pairCardTopUps(list)
  expect(transactions.map((t) => t.id)).toEqual(['p1', 'p2'])
  expect([...onCard]).toEqual(['p1'])
})

test('recarga com cartão: sem Pix do mesmo valor no mesmo dia a recarga fica', () => {
  const list = [topUp('r1', '2026-09-20', 200), pix('p1', '2026-09-20', -80, 'COM CARTAO'), pix('p2', '2026-09-25', -200, 'COM CARTAO')]
  const { transactions, onCard } = pairCardTopUps(list)
  expect(transactions.map((t) => t.id)).toEqual(['r1', 'p1', 'p2'])
  expect(onCard.size).toBe(0)
})

test('recarga com cartão: cada Pix serve para uma recarga só', () => {
  const list = [topUp('r1', '2026-10-19', 35), topUp('r2', '2026-10-19', 35), pix('p1', '2026-10-19', -35, 'COM CARTAO')]
  const { transactions, onCard } = pairCardTopUps(list)
  expect(transactions.map((t) => t.id)).toEqual(['r2', 'p1'])
  expect([...onCard]).toEqual(['p1'])
})
