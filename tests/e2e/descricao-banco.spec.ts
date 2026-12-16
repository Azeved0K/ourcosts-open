import { expect, test } from '@playwright/test'
import { cleanBankDescription } from '../../backend/src/domain/bank/description'

test('descrição do banco: tira "PIX ENVIADO" e "COM SALDO" e deixa só o nome', () => {
  expect(cleanBankDescription('PIX ENVIADO SUPER MULLER COM SALDO')).toBe('SUPER MULLER')
  expect(cleanBankDescription('PIX ENVIADO POSTO CENTRAL COM CARTAO')).toBe('POSTO CENTRAL')
  expect(cleanBankDescription('PIX ENVIADO FULANO DE TAL 00000000000 COM SALDO')).toBe('FULANO DE TAL')
  expect(cleanBankDescription('RECEBIMENTO PIX|00000000000 BELTRANA DA SILVA')).toBe('BELTRANA DA SILVA')
})

test('descrição do banco: o que não é Pix, ou não tem nome, fica como veio', () => {
  expect(cleanBankDescription('Pagamento de boleto')).toBe('Pagamento de boleto')
  expect(cleanBankDescription('PIX recebido')).toBe('PIX recebido')
  expect(cleanBankDescription('  DEB.AUT.PREST:1001581001 0  ')).toBe('DEB.AUT.PREST:1001581001 0')
})
