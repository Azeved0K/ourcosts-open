// Regra do domínio. Compra no Pix paga com cartão de crédito chega do banco como duas linhas do mesmo valor: a recarga (+) e o Pix (-).

interface TopUpCandidate {
  id: string
  date: string
  description: string
  amount: number // negativo = saída
}

const CARD_TOP_UP = /recarga em carteira via cart[aã]o de cr[eé]dito/i
const PIX_ON_CARD = /\bcom\s+cart[aã]o\s*$/i
const DAY_MS = 86_400_000

const cents = (value: number) => Math.round(Math.abs(value) * 100)
const daysApart = (a: string, b: string) => Math.abs(Date.parse(a.slice(0, 10)) - Date.parse(b.slice(0, 10))) / DAY_MS

/** Tira a recarga e devolve os ids dos Pix pagos no cartão, que passam a ser compra no crédito. */
export function pairCardTopUps<T extends TopUpCandidate>(list: T[]): { transactions: T[]; onCard: Set<string> } {
  const onCard = new Set<string>()
  const dropped = new Set<string>()
  for (const topUp of list.filter((t) => t.amount > 0 && CARD_TOP_UP.test(t.description))) {
    const pix = list.find(
      (t) =>
        t.amount < 0 &&
        !onCard.has(t.id) &&
        PIX_ON_CARD.test(t.description.trim()) &&
        cents(t.amount) === cents(topUp.amount) &&
        daysApart(t.date, topUp.date) <= 1,
    )
    if (!pix) continue
    onCard.add(pix.id)
    dropped.add(topUp.id)
  }
  return { transactions: list.filter((t) => !dropped.has(t.id)), onCard }
}
