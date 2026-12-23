import type { Transaction } from '../../domain/types'

export interface RepeatActions {
  remove: (id: string) => void
  keep: (id: string) => void
  /** a movimentação é o pagamento da conta da casa */
  mergeIntoHouse: (id: string, billId: string) => void
}

/** Aviso embaixo da movimentação que parece repetida: de outra movimentação, ou de uma conta da casa quando vem `houseBill`. */
export default function RepeatNotice({
  transaction,
  houseBill,
  actions,
}: {
  transaction: Transaction
  houseBill?: { id: string; name: string }
  actions: RepeatActions
}) {
  function resolve() {
    if (!houseBill) return confirm(`Excluir "${transaction.description}"?`) && actions.remove(transaction.id)
    const question = `"${transaction.description}" é o pagamento de ${houseBill.name}? A movimentação sai da lista e o valor fica só na aba Casa.`
    return confirm(question) && actions.mergeIntoHouse(transaction.id, houseBill.id)
  }

  return (
    <div className="repeat-notice" role="group" aria-label={`Resolver repetida: ${transaction.description}`}>
      <p>
        {houseBill ? (
          <>
            <b>Parece a conta da casa.</b> {houseBill.name}, em Casa.
          </>
        ) : (
          <>
            <b>Parece repetida.</b> {transaction.duplicate_hint}.
          </>
        )}
      </p>
      <div>
        <button className="btn primary" onClick={resolve}>
          {houseBill ? 'É a mesma' : 'Excluir esta'}
        </button>
        <button className="btn" onClick={() => actions.keep(transaction.id)}>
          São diferentes
        </button>
      </div>
    </div>
  )
}
