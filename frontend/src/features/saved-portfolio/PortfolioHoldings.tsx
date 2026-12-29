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
  readSimulationSnapshot,
  recordPurchase,
  recordQuote,
  recordSale,
  WalletApiError,
} from './api'
import { emptyHoldingsDraft, purchaseRequest } from './contracts'
import { QuoteHistory } from './QuoteHistory'
import { MovementHistory } from './MovementHistory'
import type {
  HoldingsDraft,
  PortfolioPosition,
  PortfolioSimulationSnapshot,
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
  quoteRequest?: {
    version: number
    portfolioId: string
    assetId: string
  } | null
  onQuoteRequestHandled?: (version: number) => void
}

interface Positions {
  portfolioId: string
  classSnapshotVersion: number
  items: PortfolioPosition[]
  loading: boolean
  error?: WalletApiError
}

interface ClassSnapshotState {
  portfolioId: string
  value: PortfolioSimulationSnapshot | null
  loading: boolean
  error?: WalletApiError
}

type Mutation = 'asset' | 'purchase' | 'quote'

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

function deviationLabel(value: string) {
  return `${value.startsWith('-') || value === '0.0000' ? '' : '+'}${decimalLabel(value)}`
}

function ClassAllocation({
  item,
  available,
}: {
  item: PortfolioSimulationSnapshot['classes'][number]
  available: boolean
}) {
  const current = available ? item.currentPercentage : null
  const deviation = available ? item.deviationPercentagePoints : null
  const values = (
    <div className="wallet-allocation-values">
      <span>
        Participação atual:{' '}
        <strong>
          {current === null ? 'Indisponível' : `${decimalLabel(current)}%`}
        </strong>
      </span>
      <span>
        Meta: <strong>{decimalLabel(item.targetPercentage)}%</strong>
      </span>
      <span>
        Desvio da meta:{' '}
        <strong>
          {deviation === null
            ? 'Indisponível'
            : `${deviationLabel(deviation)} p.p.`}
        </strong>
      </span>
    </div>
  )
  if (current === null || deviation === null) return values
  return (
    <figure
      className="wallet-allocation"
      aria-label={`Alocação de ${item.name}`}
    >
      <div className="wallet-allocation-track" aria-hidden="true">
        <span
          className="wallet-allocation-fill"
          style={{ width: `${current}%` }}
        />
        <span
          className="wallet-allocation-marker"
          style={{ left: `${item.targetPercentage}%` }}
        />
      </div>
      <figcaption>{values}</figcaption>
    </figure>
  )
}

function quoteTimeLabel(quotedAt: string) {
  const [date, time] = quotedAt.split('T')
  return `${date!.split('-').reverse().join('/')} ${time!.slice(0, -1)} UTC`
}

function assetLabel(asset: PortfolioPosition) {
  return asset.code ? `${asset.name} · ${asset.code}` : asset.name
}

function isEmptyPurchase(purchase: HoldingsDraft['purchase']) {
  return (
    purchase.movementType === 'purchase' &&
    purchase.assetId === '' &&
    purchase.tradeDate === '' &&
    purchase.quantity === '' &&
    purchase.unitPrice === '' &&
    purchase.fee === '' &&
    purchase.key === null &&
    !purchase.outcomeUncertain
  )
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
  quoteRequest,
  onQuoteRequestHandled,
}: Props) {
  const [loaded, setLoaded] = useState<Positions | null>(null)
  const [historyRevision, setHistoryRevision] = useState(0)
  const [classSnapshot, setClassSnapshot] = useState<ClassSnapshotState | null>(
    null,
  )
  const [pendingMutation, setPendingMutation] = useState<Mutation | null>(null)
  const [quoteFormOpen, setQuoteFormOpen] = useState(draft.quote.key !== null)
  const [quoteFeedback, setQuoteFeedback] = useState<Feedback>(null)
  const [assetFeedback, setAssetFeedback] = useState<Feedback>(null)
  const [purchaseFeedback, setPurchaseFeedback] = useState<Feedback>(null)
  const reading = useRef<AbortController | null>(null)
  const readingClasses = useRef<AbortController | null>(null)
  const holdingsPanel = useRef<HTMLElement>(null)
  const quotePriceInput = useRef<HTMLInputElement>(null)
  const quotePriceRequest = useRef<{
    assetId: string
    afterSnapshot?: AbortSignal
  } | null>(null)
  const mutation = useRef<AbortController | null>(null)
  const latestClassSnapshotVersion = useRef(portfolioVersion)
  const handledQuoteRequest = useRef<number | null>(null)

  useLayoutEffect(() => {
    latestClassSnapshotVersion.current = portfolioVersion
  }, [portfolioVersion])

  const current = loaded?.portfolioId === portfolioId ? loaded : null
  const positions = current?.items ?? []
  const loading = current?.loading ?? true
  const currentClassSnapshot =
    classSnapshot?.portfolioId === portfolioId ? classSnapshot : null
  const snapshot = currentClassSnapshot?.value
  const hasPositiveTotal = /[1-9]/.test(snapshot?.totalAmount ?? '')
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
    const collisionKey = optionLabel
      .normalize('NFC')
      .replace(/\s+/g, ' ')
      .trim()
    labelCounts.set(collisionKey, (labelCounts.get(collisionKey) ?? 0) + 1)
    return { position, name, className, optionLabel, collisionKey }
  })

  function reference(collisionKey: string, assetId: string) {
    return (labelCounts.get(collisionKey) ?? 0) > 1
      ? `Referência ${assetId}`
      : null
  }

  function quoteActionLabel(
    assetId: string,
    name: string,
    code: string | null,
    className: string,
    missingQuote: boolean,
  ) {
    const details = positionDetails.find(
      ({ position }) => position.assetId === assetId,
    )
    const optionLabel =
      details?.optionLabel ??
      `${name}${code ? ` · ${code}` : ''} · ${className}`
    const id = details
      ? reference(details.collisionKey, assetId)
      : `Referência ${assetId}`
    const action = missingQuote ? 'Lançar cotação para' : 'Atualizar cotação de'
    return `${action} ${optionLabel}${id ? ` · ${id}` : ''}`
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
    setHistoryRevision((value) => value + 1)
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
    loadClassSnapshot()
  }

  function loadClassSnapshot() {
    readingClasses.current?.abort()
    const controller = new AbortController()
    readingClasses.current = controller
    setClassSnapshot({ portfolioId, value: null, loading: true })
    void readSimulationSnapshot(portfolioId, controller.signal).then(
      (value) => {
        if (!controller.signal.aborted) {
          setClassSnapshot({ portfolioId, value, loading: false })
        }
      },
      (failure: unknown) => {
        if (controller.signal.aborted) return
        const error = asWalletError(failure)
        if (error.status === 401) {
          onSessionExpired(error)
          return
        }
        if (error.status === 404) {
          onPortfolioUnavailable(portfolioId, error)
          return
        }
        setClassSnapshot({ portfolioId, value: null, loading: false, error })
      },
    )
  }

  const loadSelectedPortfolio = useEffectEvent(loadPositions)
  const loadSelectedClassSnapshot = useEffectEvent(loadClassSnapshot)
  useLayoutEffect(() => {
    const request = quotePriceRequest.current
    if (!request) return
    const price = quotePriceInput.current
    if (
      !quoteFormOpen ||
      !price ||
      price.disabled ||
      draft.quote.assetId !== request.assetId ||
      request.afterSnapshot?.aborted
    ) {
      quotePriceRequest.current = null
      return
    }
    if (request.afterSnapshot && currentClassSnapshot?.loading) return
    quotePriceRequest.current = null
    if (!request.afterSnapshot) price.focus({ preventScroll: true })
    if (document.activeElement !== price) return
    price.scrollIntoView?.({
      behavior: 'instant',
      block: 'center',
      inline: 'nearest',
    })
    // The in-flight class snapshot can push the form below the viewport.
    if (currentClassSnapshot?.loading && readingClasses.current) {
      quotePriceRequest.current = {
        assetId: request.assetId,
        afterSnapshot: readingClasses.current.signal,
      }
    }
  }, [quoteFormOpen, draft.quote, currentClassSnapshot])
  useEffect(() => {
    loadSelectedPortfolio()
  }, [portfolioId])
  useEffect(() => {
    loadSelectedClassSnapshot()
  }, [portfolioId, portfolioVersion])

  useLayoutEffect(
    () => () => {
      reading.current?.abort()
      readingClasses.current?.abort()
      mutation.current?.abort()
      mutation.current = null
    },
    [portfolioId],
  )

  async function submit(
    kind: Mutation,
    action: (signal: AbortSignal) => Promise<string>,
  ) {
    if (pending || mutation.current) return
    const controller = new AbortController()
    mutation.current = controller
    const setFeedback = {
      asset: setAssetFeedback,
      purchase: setPurchaseFeedback,
      quote: setQuoteFeedback,
    }[kind]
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
      // Only mapped numeric errors stay valid with the unchanged draft.
      if (
        kind !== 'asset' &&
        error.status === 400 &&
        (error.code === 'invalid-holdings-request:unitPrice' ||
          (kind === 'purchase' &&
            ['quantity', 'fee', 'grossCost'].some(
              (field) => error.code === `invalid-holdings-request:${field}`,
            )))
      ) {
        updateDraft((previous) => ({
          ...previous,
          [kind]: {
            ...previous[kind],
            outcomeUncertain: false,
            numericValidation: { error: error.message },
          },
        }))
        return
      }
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
          error.code === 'invalid-holdings-request:availableQuantity' ||
          error.code === 'invalid-holdings-request:tradeDate') &&
        error.status >= 400 &&
        error.status < 500 &&
        error.status !== 408
      ) {
        updateDraft((previous) => ({
          ...previous,
          purchase: { ...previous.purchase, outcomeUncertain: false },
        }))
      }
      if (
        kind === 'quote' &&
        error.status >= 400 &&
        error.status < 500 &&
        error.status !== 408 &&
        (!draft.quote.outcomeUncertain ||
          error.code === 'idempotency-conflict' ||
          error.code === 'invalid-holdings-request:quotedAt')
      ) {
        updateDraft((previous) => ({
          ...previous,
          quote: { ...previous.quote, outcomeUncertain: false },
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
              : kind === 'quote'
                ? 'O ativo da cotação não está disponível. Confira as posições.'
                : `O ativo da ${draft.purchase.movementType === 'sale' ? 'venda' : 'compra'} não está disponível. Confira as posições.`,
        })
        reloadPositions()
      } else {
        setFeedback({
          error:
            kind !== 'asset' &&
            (error.status === 0 || error.status >= 500 || error.status === 408)
              ? kind === 'quote'
                ? 'Não foi possível confirmar a cotação. Tente novamente com os mesmos dados antes de recarregar a página.'
                : 'Não foi possível conectar à API ou confirmar a movimentação. Tente novamente com os mesmos dados neste formulário.'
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
      purchase: {
        ...previous.purchase,
        ...change,
        key: null,
        numericValidation: null,
      },
    }))
    setPurchaseFeedback(null)
  }

  function editQuote(
    change: Partial<Pick<HoldingsDraft['quote'], 'unitPrice' | 'quotedAt'>>,
  ) {
    updateDraft((previous) => ({
      ...previous,
      quote: {
        ...previous.quote,
        ...change,
        key: null,
        numericValidation: null,
      },
    }))
    setQuoteFeedback(null)
  }

  function selectQuoteAsset(assetId: string) {
    updateDraft((previous) => ({
      ...previous,
      quote:
        previous.quote.assetId && previous.quote.assetId !== assetId
          ? { ...emptyHoldingsDraft.quote, assetId }
          : { ...previous.quote, assetId },
    }))
    setQuoteFeedback(null)
  }

  function openQuoteFor(assetId: string) {
    quotePriceRequest.current = { assetId }
    selectQuoteAsset(assetId)
    setQuoteFormOpen(true)
  }

  const openRequestedQuote = useEffectEvent((assetId: string) => {
    if (draft.quote.outcomeUncertain && draft.quote.assetId !== assetId) {
      setQuoteFormOpen(true)
      setQuoteFeedback({
        error: 'Confirme a cotação pendente antes de lançar a de outro ativo.',
      })
      return
    }
    const asset = positions.find((position) => position.assetId === assetId)
    if (asset && asset.latestQuote === null && /[1-9]/.test(asset.quantity)) {
      openQuoteFor(assetId)
    } else {
      setQuoteFeedback({
        error:
          'A posição solicitada não precisa mais de cotação ou não está disponível.',
      })
    }
  })

  useEffect(() => {
    if (
      !quoteRequest ||
      quoteRequest.portfolioId !== portfolioId ||
      handledQuoteRequest.current === quoteRequest.version
    )
      return
    const panel = holdingsPanel.current
    const focus = document.activeElement
    // Only the original view with its navigation focus may open a delayed shortcut.
    const stillRequested =
      panel &&
      !panel.closest('[hidden]') &&
      (focus === document.body || focus === panel.closest('main')) &&
      current?.error?.status !== 403
    if (
      stillRequested &&
      (!current || current.loading || current.error || pending)
    )
      return
    handledQuoteRequest.current = quoteRequest.version
    onQuoteRequestHandled?.(quoteRequest.version)
    if (stillRequested) openRequestedQuote(quoteRequest.assetId)
  }, [quoteRequest, portfolioId, current, pending, onQuoteRequestHandled])

  const { asset, purchase, quote } = draft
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
  const quoteAssetSelected = positions.some(
    ({ assetId }) => assetId === quote.assetId,
  )
  const visiblePurchaseFeedback =
    purchaseFeedback ?? (assetSelected ? purchase.numericValidation : null)
  const visibleQuoteFeedback =
    quoteFeedback ?? (quoteAssetSelected ? quote.numericValidation : null)
  const quoteReady =
    quoteAssetSelected &&
    quote.unitPrice.trim() !== '' &&
    quote.quotedAt.trim() !== ''
  const assetOptions = positionDetails.map(
    ({ position, optionLabel, collisionKey }) => {
      const id = reference(collisionKey, position.assetId)
      return (
        <option key={position.assetId} value={position.assetId}>
          {id ? `${optionLabel} · ${id}` : optionLabel}
        </option>
      )
    },
  )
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
          ...previous,
          asset: emptyHoldingsDraft.asset,
          purchase: isEmptyPurchase(previous.purchase)
            ? { ...previous.purchase, assetId: created.id }
            : previous.purchase,
        }))
      return 'Ativo cadastrado.'
    })
  }

  function submitQuote() {
    if (!quoteReady || loading) return
    void submit('quote', async (signal) => {
      const key = quote.key ?? crypto.randomUUID()
      updateDraft((previous) => ({
        ...previous,
        quote: {
          ...previous.quote,
          key,
          outcomeUncertain: true,
          numericValidation: null,
        },
      }))
      await recordQuote(
        portfolioId,
        quote.assetId,
        {
          unitPrice: quote.unitPrice.trim().replace(',', '.'),
          quotedAt: quote.quotedAt.trim(),
        },
        key,
        signal,
      )
      if (!signal.aborted)
        updateDraft((previous) => ({
          ...previous,
          quote: { ...emptyHoldingsDraft.quote, assetId: quote.assetId },
        }))
      return 'Cotação registrada.'
    })
  }

  return (
    <section
      ref={holdingsPanel}
      className="wallet-panel wallet-holdings"
      aria-labelledby="wallet-holdings-title"
    >
      <p className="eyebrow">03 / Acompanhar e registrar</p>
      <h2 id="wallet-holdings-title">Ativos, movimentações e posições</h2>
      <section
        className="wallet-class-overview"
        aria-labelledby="wallet-class-title"
      >
        <div className="wallet-positions-header">
          <h3 id="wallet-class-title" tabIndex={-1}>
            Valor por classe
          </h3>
          <a href="#wallet-asset-title">Ir aos lançamentos</a>
          <button
            type="button"
            disabled={pending || currentClassSnapshot?.loading}
            onClick={loadClassSnapshot}
          >
            Atualizar fotografia
          </button>
        </div>
        {currentClassSnapshot?.loading && (
          <p role="status" className="wallet-notice">
            Atualizando valores por classe…
          </p>
        )}
        {currentClassSnapshot?.error && (
          <p role="alert" className="wallet-error">
            Valores por classe. {currentClassSnapshot.error.message}
          </p>
        )}
        {snapshot && (
          <>
            <p className="wallet-hint">
              Fotografia de {snapshot.portfolioName} em{' '}
              <time dateTime={snapshot.capturedAt}>
                {quoteTimeLabel(snapshot.capturedAt)}
              </time>
              . Fonte manual. As cotações podem estar defasadas.
            </p>
            <div className="wallet-class-totals">
              <p>
                Valor de mercado das posições:{' '}
                <strong>
                  {snapshot.totalAmount === null
                    ? 'Avaliação incompleta'
                    : `R$ ${decimalLabel(snapshot.totalAmount)}`}
                </strong>
              </p>
              <p>
                Resultado não realizado estimado das posições:{' '}
                <strong>
                  {snapshot.totalUnrealizedResult === null
                    ? 'Avaliação incompleta'
                    : `R$ ${decimalLabel(snapshot.totalUnrealizedResult)}`}
                </strong>
              </p>
            </div>
            <p className="wallet-hint">
              Estimativa para estudo, sem impostos, proventos ou custos de venda
              futuros. Não representa resultado fiscal.
            </p>
            {snapshot.classes.length === 0 ? (
              <p className="wallet-empty">
                Defina classes e metas nesta carteira.
              </p>
            ) : (
              <>
                {hasPositiveTotal ? (
                  <p className="wallet-allocation-legend">
                    <span>Participação atual</span>
                    <span>Meta salva</span>
                    Escala de 0% a 100%
                  </p>
                ) : (
                  <p className="wallet-allocation-note">
                    {snapshot.totalAmount === null
                      ? 'Comparação indisponível porque faltam cotações. Confira as posições abaixo.'
                      : 'Comparação indisponível porque o valor total das posições é zero.'}
                  </p>
                )}
                <ul className="wallet-class-list">
                  {snapshot.classes
                    .toSorted(
                      (first, second) =>
                        first.displayOrder - second.displayOrder,
                    )
                    .map((item) => (
                      <li key={item.classId}>
                        <h4>{item.name}</h4>
                        <ClassAllocation
                          item={item}
                          available={hasPositiveTotal}
                        />
                        <div className="wallet-class-amounts">
                          <p>
                            Valor da classe:{' '}
                            <strong>
                              {item.currentAmount === null
                                ? 'Avaliação incompleta'
                                : `R$ ${decimalLabel(item.currentAmount)}`}
                            </strong>
                          </p>
                          <p>
                            Resultado não realizado estimado:{' '}
                            <strong>
                              {item.unrealizedResult === null
                                ? 'Avaliação incompleta'
                                : `R$ ${decimalLabel(item.unrealizedResult)}`}
                            </strong>
                          </p>
                        </div>
                        {item.positions.length === 0 ? (
                          <p className="wallet-empty">
                            Nenhuma posição nesta classe.
                          </p>
                        ) : (
                          <ul className="wallet-class-positions">
                            {item.positions.map((position) => (
                              <li key={position.assetId}>
                                <span>
                                  {position.name}
                                  {position.code ? ` · ${position.code}` : ''}
                                </span>
                                <span>
                                  {position.marketValue === null
                                    ? 'Sem cotação para esta posição'
                                    : `R$ ${decimalLabel(position.marketValue)}`}
                                </span>
                                <small>
                                  Resultado estimado:{' '}
                                  {position.unrealizedResult === null
                                    ? 'Indisponível sem cotação'
                                    : `R$ ${decimalLabel(position.unrealizedResult)}`}
                                </small>
                                {position.quotedAt && (
                                  <small>
                                    Fonte: {position.source} · Cotação de{' '}
                                    <time dateTime={position.quotedAt}>
                                      {quoteTimeLabel(position.quotedAt)}
                                    </time>
                                    {' · Possível defasagem.'}
                                  </small>
                                )}
                                {(position.missingQuote ||
                                  (position.quotedAt !== null &&
                                    /[1-9]/.test(position.quantity))) && (
                                  <>
                                    {position.missingQuote && (
                                      <small className="wallet-error">
                                        Lance uma cotação para {position.name}{' '}
                                        antes de usar esta avaliação.
                                      </small>
                                    )}
                                    <button
                                      type="button"
                                      disabled={
                                        formsDisabled ||
                                        quote.outcomeUncertain ||
                                        loading ||
                                        Boolean(current?.error) ||
                                        !positions.some(
                                          ({ assetId }) =>
                                            assetId === position.assetId,
                                        )
                                      }
                                      onClick={() =>
                                        openQuoteFor(position.assetId)
                                      }
                                    >
                                      {quoteActionLabel(
                                        position.assetId,
                                        position.name,
                                        position.code,
                                        item.name,
                                        position.missingQuote,
                                      )}
                                    </button>
                                  </>
                                )}
                              </li>
                            ))}
                          </ul>
                        )}
                      </li>
                    ))}
                </ul>
              </>
            )}
          </>
        )}
      </section>

      <div className="wallet-holdings-forms">
        <form
          aria-labelledby="wallet-asset-title"
          onSubmit={(event) => {
            event.preventDefault()
            if (!asset.outcomeUncertain) submitAsset()
          }}
        >
          <h3 id="wallet-asset-title" tabIndex={-1}>
            Cadastrar ativo
          </h3>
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
                purchase: {
                  ...previous.purchase,
                  key,
                  outcomeUncertain: true,
                  numericValidation: null,
                },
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
          <h3 id="wallet-purchase-title" tabIndex={-1}>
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
                {assetOptions}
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
          <HoldingFeedback feedback={visiblePurchaseFeedback} />
        </form>
      </div>

      <div className="wallet-quote" id="wallet-quote" tabIndex={-1}>
        <button
          type="button"
          aria-expanded={quoteFormOpen}
          aria-controls={quoteFormOpen ? 'wallet-quote-form' : undefined}
          disabled={formsDisabled || positions.length === 0}
          onClick={() => setQuoteFormOpen(!quoteFormOpen)}
        >
          {quoteFormOpen
            ? 'Ocultar formulário de cotação'
            : 'Adicionar cotação manual'}
        </button>
        {!quoteFormOpen && <HoldingFeedback feedback={visibleQuoteFeedback} />}
        {quoteFormOpen && (
          <form
            id="wallet-quote-form"
            aria-label="Cotação manual"
            onSubmit={(event) => {
              event.preventDefault()
              submitQuote()
            }}
          >
            <fieldset
              className="wallet-purchase-fields"
              disabled={formsDisabled || positions.length === 0}
            >
              <label className="wallet-purchase-asset">
                Ativo da cotação
                <select
                  value={quoteAssetSelected ? quote.assetId : ''}
                  disabled={quote.outcomeUncertain}
                  required
                  onChange={(event) => selectQuoteAsset(event.target.value)}
                >
                  <option value="" disabled>
                    Selecione um ativo
                  </option>
                  {assetOptions}
                </select>
              </label>
              <label>
                Preço da cotação (R$)
                <input
                  ref={quotePriceInput}
                  value={quote.unitPrice}
                  disabled={quote.outcomeUncertain}
                  inputMode="decimal"
                  required
                  onBlur={() => {
                    quotePriceRequest.current = null
                  }}
                  onChange={(event) =>
                    editQuote({ unitPrice: event.target.value })
                  }
                />
              </label>
              <div>
                <label>
                  Data e hora da cotação com fuso
                  <input
                    value={quote.quotedAt}
                    disabled={quote.outcomeUncertain}
                    aria-describedby="wallet-quote-time-hint"
                    autoComplete="off"
                    required
                    onChange={(event) =>
                      editQuote({ quotedAt: event.target.value })
                    }
                  />
                </label>
                <p className="wallet-hint" id="wallet-quote-time-hint">
                  Use o formato 2026-11-10T15:00:00-03:00.
                </p>
              </div>
              <button
                type="submit"
                className="wallet-primary"
                disabled={!quoteReady || loading}
              >
                {quote.outcomeUncertain
                  ? 'Tentar registrar cotação novamente'
                  : 'Registrar cotação'}
              </button>
            </fieldset>
            {pendingMutation === 'quote' && (
              <p role="status" className="wallet-notice">
                Registrando cotação…
              </p>
            )}
            {quote.outcomeUncertain &&
              pendingMutation !== 'quote' &&
              quoteFeedback === null && (
                <p role="status" className="wallet-notice">
                  Resultado incerto. Reenvie os mesmos dados para confirmar a
                  cotação.
                </p>
              )}
            <HoldingFeedback feedback={visibleQuoteFeedback} />
          </form>
        )}
      </div>

      <div className="wallet-positions">
        <div className="wallet-positions-header">
          <h3 id="wallet-positions-title" tabIndex={-1}>
            Posições
          </h3>
          <button
            type="button"
            disabled={pending || loading}
            onClick={reloadPositions}
          >
            Recarregar posições
          </button>
        </div>
        <p className="wallet-hint">
          Resultado estimado para estudo, sem impostos, proventos ou custos de
          venda futuros. Não representa resultado fiscal.
        </p>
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
              ({ position, name, className, optionLabel, collisionKey }) => {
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
                      <div>
                        <dt>Valor estimado da posição</dt>
                        <dd>
                          {position.marketValue === null
                            ? 'Indisponível sem cotação'
                            : `R$ ${decimalLabel(position.marketValue)}`}
                        </dd>
                      </div>
                      <div>
                        <dt>Resultado não realizado estimado</dt>
                        <dd>
                          {position.unrealizedResult === null
                            ? 'Indisponível sem cotação'
                            : `R$ ${decimalLabel(position.unrealizedResult)}`}
                        </dd>
                      </div>
                      {position.latestQuote && (
                        <div>
                          <dt>Última cotação</dt>
                          <dd>
                            R$ {decimalLabel(position.latestQuote.unitPrice)}
                          </dd>
                        </div>
                      )}
                    </dl>
                    {position.latestQuote && (
                      <p className="wallet-hint">
                        Fonte: manual ·{' '}
                        <time dateTime={position.latestQuote.quotedAt}>
                          {quoteTimeLabel(position.latestQuote.quotedAt)}
                        </time>
                        {' · Possível defasagem.'}
                      </p>
                    )}
                    <QuoteHistory
                      key={`quote-${portfolioId}-${position.assetId}-${historyRevision}`}
                      portfolioId={portfolioId}
                      assetId={position.assetId}
                      name={id ? `${optionLabel} · ${id}` : optionLabel}
                      onSessionExpired={onSessionExpired}
                    />
                    <MovementHistory
                      key={`movement-${portfolioId}-${position.assetId}-${historyRevision}`}
                      portfolioId={portfolioId}
                      assetId={position.assetId}
                      name={id ? `${optionLabel} · ${id}` : optionLabel}
                      onSessionExpired={onSessionExpired}
                    />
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
