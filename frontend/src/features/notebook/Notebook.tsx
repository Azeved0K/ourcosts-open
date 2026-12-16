import { useState, type FormEvent, type KeyboardEvent } from 'react'
import Icon from '../../shared/icons'
import { allCategories, fmt, money, parseMoney } from '../../domain/lib'
import MoreMenu from '../../shared/MoreMenu'
import type { Data, ShoppingItem, ShoppingList } from '../../domain/types'

export interface NotebookActions {
  saveList: (list: ShoppingList) => void
  deleteList: (id: string) => void
  saveItems: (items: ShoppingItem[]) => void
  deleteItems: (ids: string[]) => void
  /** Abre a movimentação com o total pago; ao salvar, os itens pegos saem da lista. */
  launch: (list: ShoppingList, items: ShoppingItem[]) => void
  refresh: () => Promise<void>
}

/** Campo de valor pago: grava ao sair do campo ou com Enter. */
function PriceInput({ item, onSave }: { item: ShoppingItem; onSave: (price: number | null) => void }) {
  const [text, setText] = useState(item.price == null ? '' : fmt(item.price))

  function commit() {
    const price = parseMoney(text)
    setText(price == null ? '' : fmt(price))
    if (price !== item.price) onSave(price)
  }

  function onKey(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter') e.currentTarget.blur()
  }

  return (
    <input
      className="notebook-price"
      inputMode="decimal"
      placeholder="R$ 0,00"
      aria-label={`Valor pago por ${item.name}`}
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={onKey}
    />
  )
}

/** Aba Caderninho: listas de compras (mercado, o que falta em casa...) com o que foi pego e quanto custou. */
export function NotebookPage({ data, me, actions }: { data: Data; me: string; actions: NotebookActions }) {
  const lists = [...data.shoppingLists].sort((a, b) => a.sort - b.sort)
  const [activeId, setActiveId] = useState<string | null>(lists[0]?.id ?? null)
  const [itemName, setItemName] = useState('')
  const [newList, setNewList] = useState<string | null>(null)
  const [isRefreshing, setIsRefreshing] = useState(false)

  const active = lists.find((l) => l.id === activeId) ?? lists[0]
  const itemsOf = (listId: string) => data.shoppingItems.filter((i) => i.list_id === listId)
  const items = active ? itemsOf(active.id) : []
  const pending = items.filter((i) => !i.done)
  const done = items.filter((i) => i.done)
  const paid = done.reduce((t, i) => t + (i.price ?? 0), 0)
  const person = (id: string) => data.people.find((p) => p.id === id)

  async function refresh() {
    setIsRefreshing(true)
    await actions.refresh()
    setIsRefreshing(false)
  }

  function addItem(e: FormEvent) {
    e.preventDefault()
    const name = itemName.trim().slice(0, 80)
    if (!name || !active) return
    actions.saveItems([
      { id: crypto.randomUUID(), list_id: active.id, name, done: false, price: null, person: me, created_at: new Date().toISOString() },
    ])
    setItemName('')
  }

  function addList(e: FormEvent) {
    e.preventDefault()
    const name = (newList ?? '').trim().slice(0, 40)
    if (!name) return
    const list: ShoppingList = { id: crypto.randomUUID(), name, sort: Math.max(-1, ...lists.map((l) => l.sort)) + 1 }
    actions.saveList(list)
    setActiveId(list.id)
    setNewList(null)
  }

  function deleteList(list: ShoppingList) {
    const count = itemsOf(list.id).length
    const text = count > 0 ? `Excluir a lista "${list.name}" e os ${count} itens dela?` : `Excluir a lista "${list.name}"?`
    if (!confirm(text)) return
    actions.deleteList(list.id)
    setActiveId(lists.find((l) => l.id !== list.id)?.id ?? null)
  }

  const launchCategory = active && allCategories(data).includes(active.name) ? active.name : 'Mercado'

  const row = (item: ShoppingItem) => (
    <li key={item.id} className={item.done ? 'done' : ''}>
      <label>
        <input type="checkbox" checked={item.done} onChange={() => actions.saveItems([{ ...item, done: !item.done }])} />
        <span className="name">{item.name}</span>
      </label>
      <span className="notebook-row-end">
        {item.done && <PriceInput key={item.price ?? 'vazio'} item={item} onSave={(price) => actions.saveItems([{ ...item, price }])} />}
        {data.people.length > 1 && !item.done && (
          <span className={`avatar ${item.person}`} title={`Anotado por ${person(item.person)?.name ?? 'alguém'}`}>
            {person(item.person)?.name[0]}
          </span>
        )}
        <button className="icon-btn ghost" aria-label={`Apagar ${item.name}`} onClick={() => actions.deleteItems([item.id])}>
          <Icon name="x" size={14} />
        </button>
      </span>
    </li>
  )

  return (
    <div className="house-page notebook roomy">
      <section className="card notebook-card">
        <h2 className="sr-only">Caderninho</h2>
        <div className="notebook-top">
          <div className="notebook-tabs" role="tablist" aria-label="Listas">
            {lists.map((l) => {
              const left = itemsOf(l.id).filter((i) => !i.done).length
              return (
                <button key={l.id} role="tab" aria-selected={l.id === active?.id} onClick={() => setActiveId(l.id)}>
                  {l.name}
                  {left > 0 && <span className="notebook-count">{left}</span>}
                </button>
              )
            })}
            {newList == null && (
              <button className="notebook-new" onClick={() => setNewList('')}>
                <Icon name="plus" size={14} /> Nova lista
              </button>
            )}
          </div>
          {active && (
            <MoreMenu
              label={`Mais ações da lista ${active.name}`}
              items={[
                { label: isRefreshing ? 'Atualizando...' : 'Atualizar lista', onSelect: refresh },
                ...(done.length > 0
                  ? [
                      {
                        label: 'Limpar pegos',
                        onSelect: () =>
                          confirm(`Tirar os ${done.length} itens já pegos da lista?`) && actions.deleteItems(done.map((i) => i.id)),
                      },
                    ]
                  : []),
                { label: 'Excluir lista', onSelect: () => deleteList(active), isDanger: true },
              ]}
            />
          )}
        </div>
        {newList != null && (
          <form className="notebook-add" onSubmit={addList}>
            <input
              autoFocus
              aria-label="Nome da lista"
              placeholder="Nome da lista, ex.: Farmácia"
              maxLength={40}
              value={newList}
              onChange={(e) => setNewList(e.target.value)}
            />
            <button className="btn primary">Criar</button>
            <button type="button" className="btn ghost" onClick={() => setNewList(null)}>
              Cancelar
            </button>
          </form>
        )}

        {active ? (
          <div className="notebook-panel" role="tabpanel" aria-label={active.name}>
            <form className="notebook-add" onSubmit={addItem}>
              <input
                aria-label="Novo item"
                placeholder="Anotar item, ex.: 2 L de leite"
                maxLength={80}
                value={itemName}
                onChange={(e) => setItemName(e.target.value)}
              />
              <button className="btn primary">Anotar</button>
            </form>

            <ul className="list checklist notebook-list">
              {pending.map(row)}
              {items.length === 0 && <li className="muted">Nada anotado nesta lista.</li>}
              {items.length > 0 && pending.length === 0 && <li className="muted">Tudo pego.</li>}
            </ul>

            {done.length > 0 && (
              <>
                <div className="notebook-done-head">
                  <h3>Já peguei ({done.length})</h3>
                  {paid > 0 && (
                    <span className="muted small">
                      Total pago <strong>{money(paid)}</strong>
                    </span>
                  )}
                </div>
                <ul className="list checklist notebook-list">{done.map(row)}</ul>

                <div className="notebook-foot">
                  <div>
                    <strong>
                      {done.length} {done.length === 1 ? 'item pego' : 'itens pegos'}
                    </strong>
                    <p className="muted small">
                      Lança uma movimentação em {launchCategory} com o total {paid > 0 ? 'pago' : 'do cupom'}.
                    </p>
                  </div>
                  <button className="btn primary" onClick={() => actions.launch(active, done)}>
                    {paid > 0 ? `Finalizar compra · ${money(paid)}` : 'Finalizar compra'}
                  </button>
                </div>
              </>
            )}
          </div>
        ) : (
          <div className="empty">
            <h2>Nenhuma lista ainda</h2>
            <p className="muted">Crie uma lista, por exemplo "Mercado", para começar a anotar.</p>
          </div>
        )}
      </section>
    </div>
  )
}
