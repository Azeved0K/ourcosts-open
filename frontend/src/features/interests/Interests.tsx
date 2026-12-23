import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react'
import BuyModal from '../movements/BuyModal'
import MoreMenu, { type MoreMenuItem } from '../../shared/MoreMenu'
import { PHONE_QUERY, useMediaQuery } from '../../shared/useMediaQuery'
import Icon from '../../shared/icons'
import { sameGoalName } from '../goals/Goals'
import { fmt, money, parseMoney, withCardCharges } from '../../domain/lib'
import type { Data, Store, Transaction, WishItem } from '../../domain/types'

const MAX_NAME_CHARS = 80

export interface InterestActions {
  save: (item: WishItem) => void
  remove: (id: string) => void
  buy: (item: WishItem, list: Transaction[]) => void
  /** cria uma meta com o nome e o preço do interesse e abre a aba Metas */
  toGoal: (item: WishItem) => void
}

/** Só links http(s): bloqueia javascript: e afins. Sem esquema, assume https. */
export function normalizeUrl(text: string): string | null {
  const trimmed = text.trim()
  if (!trimmed) return null
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(trimmed) ? trimmed : `https://${trimmed}`)
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null
  } catch {
    return null
  }
}

function storeFromUrl(url: string): Store {
  const host = (() => {
    try {
      return new URL(url).hostname
    } catch {
      return ''
    }
  })()
  if (/shopee/i.test(host)) return 'Shopee'
  if (/mercadoli(vre|bre)/i.test(host)) return 'Mercado Livre'
  if (/tiktok/i.test(host)) return 'TikTok Shop'
  return 'Outro'
}

/** Nome do produto tirado do endereço (Mercado Livre e Shopee põem o nome no caminho); null quando não dá. */
export function nameFromUrl(url: string): string | null {
  let path = ''
  try {
    path = decodeURIComponent(new URL(url).pathname)
  } catch {
    return null
  }
  const slug = path
    .split('/')
    .map((part) =>
      part
        .replace(/^MLB-?\d+-?/i, '')
        .replace(/-_JM$/i, '')
        .replace(/-i\.\d+\.\d+$/i, ''),
    )
    .find((part) => (part.match(/[A-Za-zÀ-ÿ]{2,}/g) ?? []).length >= 2 && /[-_]/.test(part))
  if (!slug) return null
  const words = slug.replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim()
  return (words.charAt(0).toUpperCase() + words.slice(1)).slice(0, MAX_NAME_CHARS)
}

interface FormState {
  url: string
  name: string
  price: string
}

const EMPTY_FORM: FormState = { url: '', name: '', price: '' }

/** Preço grande, com o R$ menor; sem valor mostra um aviso discreto. */
function Price({ value }: { value: number | null }) {
  if (value == null) return <span className="interest-price muted">Sem valor</span>
  return (
    <span className="interest-price">
      <span className="cur">R$</span> {fmt(value)}
    </span>
  )
}

interface InterestRowProps {
  item: WishItem
  url: string | null
  owner: string
  /** já existe uma meta com o nome dele */
  isGoal: boolean
  onBuy: () => void
  onToGoal: () => void
  onEdit: () => void
  onRemove: () => void
}

/** Interesse no celular: nome (que é o link da loja), preço e Comprar; o resto fica nos três pontos. */
function InterestRow({ item, url, owner, isGoal, onBuy, onToGoal, onEdit, onRemove }: InterestRowProps) {
  const canBeGoal = item.price != null && item.price > 0 && !isGoal
  const menuItems: MoreMenuItem[] = [
    ...(canBeGoal ? [{ label: 'Virar meta', onSelect: onToGoal }] : []),
    { label: 'Editar', onSelect: onEdit },
    { label: 'Excluir', onSelect: onRemove, isDanger: true },
  ]
  const details = [item.store !== 'Outro' && item.store, `Anotado por ${owner}`, isGoal && 'Já virou meta'].filter(Boolean).join(' · ')

  return (
    <li className="interest-card interest-row">
      <div className="interest-top">
        <div>
          {url ? (
            <a className="interest-name" href={url} target="_blank" rel="noopener noreferrer">
              {item.name}
            </a>
          ) : (
            <strong className="interest-name">{item.name}</strong>
          )}
          <small className="muted">{details}</small>
        </div>
        <MoreMenu label={`Mais ações de ${item.name}`} items={menuItems} />
      </div>
      <div className="interest-top">
        <Price value={item.price} />
        <button className="btn interest-buy" onClick={onBuy}>
          Comprar
        </button>
      </div>
    </li>
  )
}

/** Aba Interesses: produtos que o casal quer comprar; "Comprar" abre a escolha de quem paga e como. */
export function InterestsPage({ data, me, actions, addRequest }: { data: Data; me: string; actions: InterestActions; addRequest: number }) {
  const [form, setForm] = useState<FormState>(EMPTY_FORM)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [buying, setBuying] = useState<WishItem | null>(null)
  const isPhone = useMediaQuery(PHONE_QUERY)
  // no celular o formulário só aparece quando pedido
  const [isFormOpen, setIsFormOpen] = useState(false)
  // cada pedido é um objeto novo, para o efeito rolar até o formulário depois que ele está na tela
  const [formRequest, setFormRequest] = useState<{ focusesLink: boolean } | null>(null)

  const linkInput = useRef<HTMLInputElement>(null)
  const lastRequest = useRef(addRequest)

  /** Começa um interesse novo: limpa o formulário e foca no link. */
  function startNew() {
    setEditingId(null)
    setForm(EMPTY_FORM)
    setError(null)
    setIsFormOpen(true)
    setFormRequest({ focusesLink: true })
  }

  // o Adicionar da barra; antes de pintar, porque o iPhone só abre o teclado com o foco ainda dentro do toque
  useLayoutEffect(() => {
    if (addRequest === lastRequest.current) return
    lastRequest.current = addRequest
    startNew()
  }, [addRequest])

  useEffect(() => {
    if (!formRequest) return
    linkInput.current?.scrollIntoView({ block: 'center' })
    if (formRequest.focusesLink) linkInput.current?.focus()
  }, [formRequest])

  const wanted = data.wishlist.filter((w) => !w.bought)
  const bought = data.wishlist.filter((w) => w.bought)
  const total = wanted.reduce((sum, w) => sum + (w.price ?? 0), 0)
  const personName = (id: string) => data.people.find((p) => p.id === id)?.name ?? 'alguém'

  function edit(item: WishItem) {
    setEditingId(item.id)
    setForm({ url: item.url ?? '', name: item.name, price: item.price == null ? '' : fmt(item.price) })
    setError(null)
    setIsFormOpen(true)
    setFormRequest({ focusesLink: false })
  }

  function reset() {
    setEditingId(null)
    setForm(EMPTY_FORM)
    setError(null)
    setIsFormOpen(false)
  }

  /** Ao colar ou sair do link, preenche o nome se ainda estiver vazio. */
  function fillName(text: string) {
    const url = normalizeUrl(text)
    const name = url ? nameFromUrl(url) : null
    setForm((f) => (name && !f.name.trim() ? { ...f, url: text, name } : { ...f, url: text }))
  }

  function submit(e: FormEvent) {
    e.preventDefault()
    const url = normalizeUrl(form.url)
    if (form.url.trim() && !url) return setError('Link inválido. Use um endereço que comece com http ou https.')
    const name = (form.name.trim() || (url ? (nameFromUrl(url) ?? '') : '')).slice(0, MAX_NAME_CHARS)
    if (!name) return setError('Diga o que você quer comprar. Ex.: Aspirador de pó')
    const price = form.price.trim() ? parseMoney(form.price) : null
    if (form.price.trim() && (price == null || price < 0)) return setError('Preço inválido. Exemplo: 899,90')

    const existing = data.wishlist.find((w) => w.id === editingId)
    actions.save({
      id: existing?.id ?? crypto.randomUUID(),
      name,
      url,
      store: url ? storeFromUrl(url) : (existing?.store ?? 'Outro'),
      price,
      person: existing?.person ?? me,
      bought: existing?.bought ?? false,
      transaction_id: existing?.transaction_id ?? null,
      created_at: existing?.created_at ?? new Date().toISOString(),
    })
    reset()
  }

  function remove(item: WishItem) {
    if (!confirm(`Excluir "${item.name}" dos interesses?`)) return
    actions.remove(item.id)
    if (editingId === item.id) reset()
  }

  const heading = (
    <div className="card-title">
      <h2>Interesses</h2>
      <small className="muted">
        {wanted.length} {wanted.length === 1 ? 'interesse' : 'interesses'} · {money(total)}
      </small>
    </div>
  )

  return (
    <div className="house-page interests roomy">
      {isPhone && (
        <div className="page-head">
          {heading}
          {!isFormOpen && (
            <button className="btn primary" onClick={startNew}>
              <Icon name="plus" /> Colar link
            </button>
          )}
        </div>
      )}
      {(!isPhone || isFormOpen) && (
        <section className="card interest-add">
          {!isPhone && <div className="interest-head">{heading}</div>}
          <p className="ov-label">Cole o link: o nome é preenchido sozinho quando der, e você pode corrigir. O preço é sempre digitado.</p>

          <form className="interest-form" onSubmit={submit}>
            <label className="interest-field link">
              Link do produto
              <input
                ref={linkInput}
                inputMode="url"
                value={form.url}
                placeholder="https://..."
                onChange={(e) => setForm({ ...form, url: e.target.value })}
                onPaste={(e) => {
                  e.preventDefault()
                  fillName(e.clipboardData.getData('text'))
                }}
                onBlur={(e) => fillName(e.target.value)}
              />
            </label>
            <label className="interest-field">
              Nome
              <input
                value={form.name}
                maxLength={MAX_NAME_CHARS}
                placeholder="Preenchido pelo link"
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </label>
            <label className="interest-field price">
              Preço
              <input
                inputMode="decimal"
                value={form.price}
                placeholder="R$ 0,00"
                onChange={(e) => setForm({ ...form, price: e.target.value })}
              />
            </label>
            <div className="interest-form-actions">
              <button type="submit" className="btn primary">
                {editingId ? 'Salvar' : 'Adicionar'}
              </button>
              {(editingId || isPhone) && (
                <button type="button" className="btn ghost" onClick={reset}>
                  Cancelar
                </button>
              )}
            </div>
          </form>
          {error && (
            <div className="banner error" role="alert">
              {error}
            </div>
          )}
        </section>
      )}

      {wanted.length === 0 ? (
        <section className="card">
          <p className="muted">
            Nenhum interesse ainda. {isPhone ? 'Toque em Colar link para anotar o primeiro.' : 'Cole o link do primeiro acima.'}
          </p>
        </section>
      ) : (
        <ul className="interest-grid">
          {wanted.map((item) => {
            const url = item.url ? normalizeUrl(item.url) : null
            if (isPhone) {
              return (
                <InterestRow
                  key={item.id}
                  item={item}
                  url={url}
                  owner={personName(item.person)}
                  isGoal={data.goals.some((g) => sameGoalName(g.name, item.name))}
                  onBuy={() => setBuying(item)}
                  onToGoal={() => actions.toGoal(item)}
                  onEdit={() => edit(item)}
                  onRemove={() => remove(item)}
                />
              )
            }
            return (
              <li key={item.id} className="interest-card">
                <div className="interest-photo" aria-hidden="true">
                  <Icon name="heart" size={22} />
                  <span>{item.store === 'Outro' ? 'Produto' : item.store}</span>
                </div>
                <div className="interest-top">
                  <span className="interest-store">{item.store}</span>
                  <MoreMenu
                    label={`Mais ações de ${item.name}`}
                    items={[
                      { label: 'Editar', onSelect: () => edit(item) },
                      { label: 'Excluir', onSelect: () => remove(item), isDanger: true },
                    ]}
                  />
                </div>
                {url ? (
                  <a className="interest-name" href={url} target="_blank" rel="noopener noreferrer">
                    {item.name}
                  </a>
                ) : (
                  <strong className="interest-name">{item.name}</strong>
                )}
                <div>
                  <Price value={item.price} />
                  <small className="interest-by">Anotado por {personName(item.person)}</small>
                </div>
                <div className="interest-actions-col">
                  <button className="btn interest-buy" onClick={() => setBuying(item)}>
                    Comprar
                  </button>
                  {item.price != null &&
                    item.price > 0 &&
                    (data.goals.some((g) => sameGoalName(g.name, item.name)) ? (
                      <button className="btn interest-view" disabled aria-label={`${item.name} já virou meta`}>
                        <Icon name="target" /> Já virou meta
                      </button>
                    ) : (
                      <button className="btn interest-view" aria-label={`Virar meta: ${item.name}`} onClick={() => actions.toGoal(item)}>
                        <Icon name="target" /> Virar meta
                      </button>
                    ))}
                  {url && (
                    <a
                      className="btn interest-view"
                      href={url}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`Ver ${item.name} na loja`}
                    >
                      <Icon name="eye" /> Ver
                    </a>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      )}

      {bought.length > 0 && (
        <section className="card">
          <h2>Comprados</h2>
          <ul className="interest-list">
            {bought.map((item) => (
              <li key={item.id} className="interest-card bought">
                <div className="interest-main">
                  <span className="interest-store">{item.store}</span>
                  <strong>{item.name}</strong>
                  {item.price != null && <Price value={item.price} />}
                  <small className="muted">Comprado e lançado em Movimentações</small>
                </div>
                <div className="interest-actions">
                  <button className="icon-btn ghost" aria-label={`Excluir ${item.name}`} onClick={() => remove(item)}>
                    <Icon name="x" size={14} />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {buying && (
        <BuyModal
          item={buying}
          data={withCardCharges(data)}
          people={data.people}
          me={me}
          onConfirm={(list) => {
            actions.buy(buying, list)
            setBuying(null)
          }}
          onClose={() => setBuying(null)}
        />
      )}
    </div>
  )
}
