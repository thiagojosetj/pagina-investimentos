import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import {
  createAsset,
  readPositions,
  recordPurchase,
  recordSale,
  WalletApiError,
} from './api'
import { emptyHoldingsDraft, purchaseRequest } from './contracts'
import type {
  HoldingsDraft,
  PortfolioPosition,
  PortfolioTarget,
} from './contracts'

interface Props {
  portfolioId: string
  portfolioVersion: number
  targets: PortfolioTarget[]
  draft: HoldingsDraft
  pending: boolean
  updateDraft: (update: (current: HoldingsDraft) => HoldingsDraft) => void
  onSessionExpired: (error: WalletApiError) => void
  onPortfolioUnavailable: (portfolioId: string, error: WalletApiError) => void
  verifyPortfolioAccess: (
    portfolioId: string,
    error: WalletApiError,
  ) => Promise<boolean>
}

interface Positions {
  portfolioId: string
  classSnapshotVersion: number
  items: PortfolioPosition[]
  loading: boolean
  error?: WalletApiError
}

type Feedback = { error: string } | { notice: string } | null

function asWalletError(failure: unknown) {
  return failure instanceof WalletApiError
    ? failure
    : new WalletApiError(
        0,
        'Não foi possível concluir a operação. Tente novamente.',
      )
}

function decimalLabel(value: string) {
  return value.replace('.', ',')
}

function assetLabel(asset: PortfolioPosition) {
  return asset.code ? `${asset.name} · ${asset.code}` : asset.name
}

function HoldingFeedback({ feedback }: { feedback: Feedback }) {
  if (!feedback) return null
  return 'error' in feedback ? (
    <p role="alert" className="wallet-error">
      {feedback.error}
    </p>
  ) : (
    <p role="status" className="wallet-notice">
      {feedback.notice}
    </p>
  )
}

export function PortfolioHoldings({
  portfolioId,
  portfolioVersion,
  targets,
  draft,
  pending,
  updateDraft,
  onSessionExpired,
  onPortfolioUnavailable,
  verifyPortfolioAccess,
}: Props) {
  const [loaded, setLoaded] = useState<Positions | null>(null)
  const [pendingMutation, setPendingMutation] = useState<
    'asset' | 'purchase' | null
  >(null)
  const [assetFeedback, setAssetFeedback] = useState<Feedback>(null)
  const [purchaseFeedback, setPurchaseFeedback] = useState<Feedback>(null)
  const reading = useRef<AbortController | null>(null)
  const mutation = useRef<AbortController | null>(null)
  const latestClassSnapshotVersion = useRef(portfolioVersion)

  useLayoutEffect(() => {
    latestClassSnapshotVersion.current = portfolioVersion
  }, [portfolioVersion])

  const current = loaded?.portfolioId === portfolioId ? loaded : null
  const positions = current?.items ?? []
  const loading = current?.loading ?? true
  const classNames = new Map(targets.map(({ id, name }) => [id, name]))
  const labelCounts = new Map<string, number>()
  const positionDetails = positions.map((position) => {
    const name = assetLabel(position)
    // A saved class snapshot can only override a GET that began before it.
    const localName =
      current && current.classSnapshotVersion < portfolioVersion
        ? classNames.get(position.allocationClassId)
        : undefined
    const className = localName ?? position.allocationClassName
    const optionLabel = `${name} · ${className}`
    const collisionKey = optionLabel.replace(/\s+/g, ' ').trim()
    labelCounts.set(collisionKey, (labelCounts.get(collisionKey) ?? 0) + 1)
    return { position, name, className, optionLabel, collisionKey }
  })

  function reference(collisionKey: string, assetId: string) {
    return (labelCounts.get(collisionKey) ?? 0) > 1
      ? `Referência ${assetId}`
      : null
  }

  function loadPositions() {
    const classSnapshotVersion = latestClassSnapshotVersion.current
    reading.current?.abort()
    const controller = new AbortController()
    reading.current = controller
    void readPositions(portfolioId, controller.signal).then(
      (items) => {
        if (!controller.signal.aborted)
          setLoaded({
            portfolioId,
            classSnapshotVersion,
            items,
            loading: false,
          })
      },
      (failure: unknown) => {
        if (controller.signal.aborted) return
        const error = asWalletError(failure)
        if (error.status === 401) {
          onSessionExpired(error)
          return
        }
        if (error.status === 404) {
          mutation.current?.abort()
          onPortfolioUnavailable(portfolioId, error)
          return
        }
        setLoaded((previous) => ({
          portfolioId,
          classSnapshotVersion:
            previous?.portfolioId === portfolioId
              ? previous.classSnapshotVersion
              : classSnapshotVersion,
          items: previous?.portfolioId === portfolioId ? previous.items : [],
          loading: false,
          error,
        }))
      },
    )
  }

  function reloadPositions() {
    setLoaded((previous) => ({
      portfolioId,
      classSnapshotVersion:
        previous?.portfolioId === portfolioId
          ? previous.classSnapshotVersion
          : portfolioVersion,
      items: previous?.portfolioId === portfolioId ? previous.items : [],
      loading: true,
    }))
    loadPositions()
  }

  const loadSelectedPortfolio = useEffectEvent(loadPositions)
  useEffect(() => {
    loadSelectedPortfolio()
  }, [portfolioId])

  useLayoutEffect(
    () => () => {
      reading.current?.abort()
      mutation.current?.abort()
      mutation.current = null
    },
    [portfolioId],
  )

  async function submit(
    kind: 'asset' | 'purchase',
    action: (signal: AbortSignal) => Promise<string>,
  ) {
    if (pending || mutation.current) return
    const controller = new AbortController()
    mutation.current = controller
    const setFeedback =
      kind === 'asset' ? setAssetFeedback : setPurchaseFeedback
    setPendingMutation(kind)
    setFeedback(null)
    try {
      const notice = await action(controller.signal)
      if (controller.signal.aborted) return
      setFeedback({ notice })
      reloadPositions()
    } catch (failure) {
      if (controller.signal.aborted) return
      const error = asWalletError(failure)
      if (kind === 'asset') {
        if (error.status === 0 || error.status >= 500) {
          reloadPositions()
          return
        }
        updateDraft((previous) => ({
          ...previous,
          asset: { ...previous.asset, outcomeUncertain: false },
        }))
      }
      if (
        kind === 'purchase' &&
        (!draft.purchase.outcomeUncertain ||
          [
            'availableQuantity',
            'quantity',
            'unitPrice',
            'fee',
            'grossCost',
            'tradeDate',
          ].some(
            (field) => error.code === `invalid-holdings-request:${field}`,
          )) &&
        error.status >= 400 &&
        error.status < 500 &&
        error.status !== 408
      ) {
        updateDraft((previous) => ({
          ...previous,
          purchase: { ...previous.purchase, outcomeUncertain: false },
        }))
      }
      if (error.status === 401) {
        onSessionExpired(error)
      } else if (error.status === 404) {
        reading.current?.abort()
        const hasAccess = await verifyPortfolioAccess(portfolioId, error)
        if (!hasAccess || controller.signal.aborted) return
        setFeedback({
          error:
            kind === 'asset'
              ? 'A classe do ativo não está disponível. Confira as classes salvas.'
              : `O ativo da ${draft.purchase.movementType === 'sale' ? 'venda' : 'compra'} não está disponível. Confira as posições.`,
        })
        reloadPositions()
      } else {
        setFeedback({
          error:
            kind === 'purchase' &&
            (error.status === 0 || error.status >= 500 || error.status === 408)
              ? 'Não foi possível conectar à API ou confirmar a movimentação. Tente novamente com os mesmos dados neste formulário.'
              : error.message,
        })
      }
    } finally {
      if (!controller.signal.aborted) {
        mutation.current = null
        setPendingMutation(null)
      }
    }
  }

  function editAsset(change: Partial<HoldingsDraft['asset']>) {
    updateDraft((previous) => ({
      ...previous,
      asset: { ...previous.asset, ...change },
    }))
    setAssetFeedback(null)
  }

  function editPurchase(
    change: Partial<Omit<HoldingsDraft['purchase'], 'key'>>,
  ) {
    updateDraft((previous) => ({
      ...previous,
      purchase: { ...previous.purchase, ...change, key: null },
    }))
    setPurchaseFeedback(null)
  }

  const { asset, purchase } = draft
  const movementType = purchase.movementType
  const classSelected = targets.some(({ id }) => id === asset.allocationClassId)
  const assetSelected = positions.some(
    ({ assetId }) => assetId === purchase.assetId,
  )
  const assetReady = asset.name.trim() !== '' && classSelected
  const purchaseReady =
    assetSelected &&
    purchase.tradeDate !== '' &&
    purchase.quantity.trim() !== '' &&
    purchase.unitPrice.trim() !== ''
  const formsDisabled = pending || pendingMutation !== null
  const needsAssetRetry = asset.outcomeUncertain && pendingMutation !== 'asset'

  function submitAsset() {
    if (!assetReady) return
    void submit('asset', async (signal) => {
      updateDraft((previous) => ({
        ...previous,
        asset: { ...previous.asset, outcomeUncertain: true },
      }))
      const created = await createAsset(
        portfolioId,
        {
          name: asset.name.trim(),
          code: asset.code.trim() || null,
          allocationClassId: asset.allocationClassId,
        },
        signal,
      )
      if (!signal.aborted)
        updateDraft((previous) => ({
          asset: emptyHoldingsDraft.asset,
          purchase: previous.purchase.assetId
            ? previous.purchase
            : { ...previous.purchase, assetId: created.id, key: null },
        }))
      return 'Ativo cadastrado.'
    })
  }

  return (
    <section
      className="wallet-panel wallet-holdings"
      aria-labelledby="wallet-holdings-title"
    >
      <p className="eyebrow">03 / Registrar</p>
      <h2 id="wallet-holdings-title">Ativos, movimentações e posições</h2>
      <div className="wallet-holdings-forms">
        <form
          aria-labelledby="wallet-asset-title"
          onSubmit={(event) => {
            event.preventDefault()
            if (!asset.outcomeUncertain) submitAsset()
          }}
        >
          <h3 id="wallet-asset-title">Cadastrar ativo</h3>
          <fieldset disabled={formsDisabled || targets.length === 0}>
            <label>
              Nome do ativo
              <input
                value={asset.name}
                maxLength={120}
                required
                onChange={(event) => editAsset({ name: event.target.value })}
              />
            </label>
            <label>
              Código manual (opcional)
              <input
                value={asset.code}
                maxLength={32}
                onChange={(event) => editAsset({ code: event.target.value })}
              />
            </label>
            <label>
              Classe do ativo
              <select
                value={classSelected ? asset.allocationClassId : ''}
                required
                onChange={(event) =>
                  editAsset({ allocationClassId: event.target.value })
                }
              >
                <option value="" disabled>
                  Selecione uma classe
                </option>
                {targets.map((target) => (
                  <option key={target.id} value={target.id}>
                    {target.name}
                  </option>
                ))}
              </select>
            </label>
            {needsAssetRetry ? (
              <button
                type="button"
                className="wallet-primary"
                disabled={!assetReady || loading}
                onClick={submitAsset}
              >
                Tentar cadastrar novamente
              </button>
            ) : (
              <button
                type="submit"
                className="wallet-primary"
                disabled={!assetReady}
              >
                Cadastrar ativo
              </button>
            )}
          </fieldset>
          {targets.length === 0 && (
            <p className="wallet-hint">
              Salve ao menos uma classe nas metas para cadastrar um ativo.
            </p>
          )}
          {pendingMutation === 'asset' && (
            <p role="status" className="wallet-notice">
              Cadastrando ativo…
            </p>
          )}
          {needsAssetRetry && (
            <p role="alert" className="wallet-error">
              O ativo pode ter sido criado. Confira as posições antes de tentar
              cadastrar novamente.
            </p>
          )}
          <HoldingFeedback feedback={assetFeedback} />
        </form>

        <form
          aria-labelledby="wallet-purchase-title"
          onSubmit={(event) => {
            event.preventDefault()
            if (!purchaseReady || loading) return
            void submit('purchase', async (signal) => {
              const key = purchase.key ?? crypto.randomUUID()
              updateDraft((previous) => ({
                ...previous,
                purchase: { ...previous.purchase, key, outcomeUncertain: true },
              }))
              const request = purchaseRequest(purchase)
              const recorded =
                movementType === 'purchase'
                  ? await recordPurchase(
                      portfolioId,
                      purchase.assetId,
                      request,
                      key,
                      signal,
                    )
                  : await recordSale(
                      portfolioId,
                      purchase.assetId,
                      request,
                      key,
                      signal,
                    )
              if (!signal.aborted)
                updateDraft((previous) => ({
                  ...previous,
                  purchase: {
                    ...emptyHoldingsDraft.purchase,
                    assetId: purchase.assetId,
                    movementType,
                  },
                }))
              return typeof recorded !== 'string'
                ? `Compra registrada. Custo bruto de R$ ${decimalLabel(recorded.grossCost)}.`
                : `Venda registrada. Resultado simplificado: R$ ${decimalLabel(recorded)}. Não inclui impostos.`
            })
          }}
        >
          <h3 id="wallet-purchase-title">
            {movementType === 'purchase'
              ? 'Registrar compra'
              : 'Registrar venda'}
          </h3>
          <label>
            Tipo de movimentação
            <select
              value={movementType}
              disabled={formsDisabled || purchase.outcomeUncertain}
              onChange={(event) => {
                editPurchase({
                  movementType: event.target.value as 'purchase' | 'sale',
                })
              }}
            >
              <option value="purchase">Compra</option>
              <option value="sale">Venda</option>
            </select>
          </label>
          <fieldset
            className="wallet-purchase-fields"
            disabled={formsDisabled || positions.length === 0}
          >
            <label className="wallet-purchase-asset">
              {movementType === 'purchase'
                ? 'Ativo da compra'
                : 'Ativo da venda'}
              <select
                value={assetSelected ? purchase.assetId : ''}
                disabled={purchase.outcomeUncertain}
                required
                onChange={(event) =>
                  editPurchase({ assetId: event.target.value })
                }
              >
                <option value="" disabled>
                  Selecione um ativo
                </option>
                {positionDetails.map(
                  ({ position, optionLabel, collisionKey }) => {
                    const id = reference(collisionKey, position.assetId)
                    return (
                      <option key={position.assetId} value={position.assetId}>
                        {id ? `${optionLabel} · ${id}` : optionLabel}
                      </option>
                    )
                  },
                )}
              </select>
            </label>
            <label>
              {movementType === 'purchase' ? 'Data da compra' : 'Data da venda'}
              <input
                type="date"
                disabled={purchase.outcomeUncertain}
                value={purchase.tradeDate}
                required
                onChange={(event) =>
                  editPurchase({ tradeDate: event.target.value })
                }
              />
            </label>
            <label>
              Quantidade
              <input
                inputMode="decimal"
                disabled={purchase.outcomeUncertain}
                value={purchase.quantity}
                required
                onChange={(event) =>
                  editPurchase({ quantity: event.target.value })
                }
              />
            </label>
            <label>
              Preço unitário (R$)
              <input
                inputMode="decimal"
                disabled={purchase.outcomeUncertain}
                value={purchase.unitPrice}
                required
                onChange={(event) =>
                  editPurchase({ unitPrice: event.target.value })
                }
              />
            </label>
            <label>
              Taxa (R$)
              <input
                inputMode="decimal"
                disabled={purchase.outcomeUncertain}
                value={purchase.fee}
                onChange={(event) => editPurchase({ fee: event.target.value })}
              />
            </label>
            <p className="wallet-hint">
              Use vírgula ou ponto para os decimais, sem separar milhares. A
              taxa é opcional. Movimentações registradas não podem ser editadas.
            </p>
            <button
              type="submit"
              className="wallet-primary"
              disabled={loading || !purchaseReady}
            >
              {movementType === 'purchase'
                ? 'Registrar compra'
                : 'Registrar venda'}
            </button>
          </fieldset>
          {purchase.outcomeUncertain && pendingMutation !== 'purchase' && (
            <p role="status" className="wallet-notice">
              Resultado incerto. Reenvie os mesmos dados para confirmar sem
              duplicar a movimentação.
            </p>
          )}
          {pendingMutation === 'purchase' && (
            <p
              role="status"
              aria-label={
                movementType === 'sale' ? 'Envio de venda' : 'Envio de compra'
              }
              className="wallet-notice"
            >
              {movementType === 'sale'
                ? 'Registrando venda…'
                : 'Registrando compra…'}
            </p>
          )}
          <HoldingFeedback feedback={purchaseFeedback} />
        </form>
      </div>

      <div className="wallet-positions">
        <div className="wallet-positions-header">
          <h3>Posições</h3>
          <button
            type="button"
            disabled={pending || loading}
            onClick={reloadPositions}
          >
            Recarregar posições
          </button>
        </div>
        {loading && (
          <p role="status" className="wallet-notice">
            Carregando posições…
          </p>
        )}
        {current?.error && (
          <p role="alert" className="wallet-error">
            Posições. {current.error.message}
          </p>
        )}
        {!loading && !current?.error && positions.length === 0 && (
          <p role="status" className="wallet-empty">
            Nenhum ativo cadastrado nesta carteira.
          </p>
        )}
        {positions.length > 0 && (
          <ul className="wallet-position-list">
            {positionDetails.map(
              ({ position, name, className, collisionKey }) => {
                const id = reference(collisionKey, position.assetId)
                return (
                  <li key={position.assetId}>
                    <h4>{name}</h4>
                    <p>{className}</p>
                    {id && <p>{id}</p>}
                    <dl>
                      <div>
                        <dt>Quantidade</dt>
                        <dd>{decimalLabel(position.quantity)}</dd>
                      </div>
                      <div>
                        <dt>Custo total</dt>
                        <dd>R$ {decimalLabel(position.totalCost)}</dd>
                      </div>
                      <div>
                        <dt>Preço médio</dt>
                        <dd>
                          {position.averagePrice === null
                            ? 'Sem posição'
                            : `R$ ${decimalLabel(position.averagePrice)}`}
                        </dd>
                      </div>
                    </dl>
                  </li>
                )
              },
            )}
          </ul>
        )}
      </div>
    </section>
  )
}
