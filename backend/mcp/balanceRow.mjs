// Linha da tabela balances: saldo da conta (padrão), do VR ou do Flexível.
export function balanceRow(person, valor, tipo) {
  const row = { person, amount: Math.round(valor * 100) / 100 }
  if (tipo === 'vr') return { ...row, kind: 'voucher' }
  return tipo === 'flexivel' ? { ...row, kind: 'flex' } : row
}
