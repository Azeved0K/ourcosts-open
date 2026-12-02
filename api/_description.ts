// Tira do texto do banco o que a movimentação já mostra em outro campo.

/** "PIX ENVIADO LOJA COM SALDO" vira "LOJA": a forma de pagamento já aparece na movimentação. */
export function cleanBankDescription(raw: string): string {
  const original = raw.trim()
  const prefix = /^(pix\s+(enviado|recebido)|recebimento\s+pix)\s*[|:]?\s*(\d{11}\s+)?/i
  if (!prefix.test(original)) return original
  const cleaned = original
    .replace(prefix, '')
    .replace(/\s+com\s+(saldo|cart[aã]o)\s*$/i, '')
    .replace(/\s+\d{11}\b/g, '') // CPF colado no nome
    .trim()
  // "PIX recebido" sem nome fica como veio
  return cleaned || original
}
