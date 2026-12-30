import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import type { FormEvent, KeyboardEvent } from 'react'
import { simulateContribution } from './api'
import { WalletApiError, readSimulationSnapshot } from '../saved-portfolio/api'
import { assetLabelKey } from '../saved-portfolio/assetLabelKey'
import {
  readConfirmedWalletAccess,
  SessionMismatchError,
} from '../saved-portfolio/sessionAccess'
import type {
  PortfolioSimulationSnapshot,
  SavedPortfolio,
} from '../saved-portfolio/contracts'
import type {
  AllocationResult,
  ContributionSimulationRequest,
  ContributionSimulationResponse,
  SimulationDraftPreset,
} from './contracts'
import './ContributionSimulator.css'

interface DraftAllocation {
  classId: string
  name: string
  currentAmount: string
  targetPercentage: string
}

const INITIAL_ALLOCATIONS: DraftAllocation[] = [
  {
    classId: 'stocks',
    name: 'Ações',
    currentAmount: '4800,00',
    targetPercentage: '40',
  },
  {
    classId: 'real-estate-funds',
    name: 'FIIs',
    currentAmount: '1800,00',
    targetPercentage: '25',
  },
  {
    classId: 'etfs',
    name: 'ETFs',
    currentAmount: '1400,00',
    targetPercentage: '15',
  },
  {
    classId: 'fixed-income',
    name: 'Renda fixa',
    currentAmount: '2000,00',
    targetPercentage: '20',
  },
]

const COLORS = [
  '#087e71',
  '#d89b36',
  '#5974a9',
  '#a2647e',
  '#688a4e',
  '#9a6b3e',
]

const percentageFormatter = new Intl.NumberFormat('pt-BR', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 4,
})

function preventImplicitSubmit(event: KeyboardEvent<HTMLInputElement>) {
  if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
    event.preventDefault()
  }
}

function normalizeDecimal(value: string): string {
  const trimmed = value.trim()

  if (/^(?:\d+|[1-9]\d{0,2}(?:\.\d{3})+),\d*$/.test(trimmed)) {
    return trimmed.replace(/\./g, '').replace(',', '.')
  }

  return trimmed
}

function completeMoneyValue(value: string): string {
  const normalized = normalizeDecimal(value)

  if (!/^\d+(?:\.\d{0,2})?$/.test(normalized)) {
    return value
  }

  const [integerPart, decimalPart = ''] = normalized.split('.')
  return `${integerPart},${decimalPart.padEnd(2, '0')}`
}

function parseTargetUnits(value: string): bigint | null {
  const normalized = normalizeDecimal(value)
  if (!/^(?:(?:0|[1-9]\d?)(?:\.\d{1,4})?|100(?:\.0{1,4})?)$/.test(normalized)) {
    return null
  }
  const [integerPart, decimalPart = ''] = normalized.split('.')
  return BigInt(integerPart) * 10000n + BigInt(decimalPart.padEnd(4, '0'))
}

function formatTargetTotal(units: bigint): string {
  const integerPart = units / 10000n
  const decimalPart = (units % 10000n).toString().padStart(4, '0')
  return `${integerPart.toLocaleString('pt-BR')},${decimalPart.replace(/0{1,2}$/, '')}%`
}

function formatCurrency(value: string): string {
  const [integerPart, decimalPart = '00'] = value.split('.')
  const groupedInteger = BigInt(integerPart).toLocaleString('pt-BR')
  return `R$ ${groupedInteger},${decimalPart.padEnd(2, '0').slice(0, 2)}`
}

function formatPercentage(value: string): string {
  return `${percentageFormatter.format(Number(value))}%`
}

function barWidth(value: string): string {
  return `${Math.min(100, Math.max(0, Number(value)))}%`
}

function colorForIndex(index: number): string {
  return COLORS[index % COLORS.length]
}

function privateAccessLost(error: unknown): boolean {
  return (
    error instanceof SessionMismatchError ||
    (error instanceof WalletApiError && [401, 403, 404].includes(error.status))
  )
}

function snapshotPositions(snapshot: PortfolioSimulationSnapshot | null) {
  const listCounts = new Map<string, number>()
  const quoteCounts = new Map<string, number>()
  function countLabel(counts: Map<string, number>, label: string) {
    const key = assetLabelKey(label)
    counts.set(key, (counts.get(key) ?? 0) + 1)
    return key
  }
  const positions = (snapshot?.classes ?? []).flatMap((item) =>
    item.positions.map((position) => {
      const asset = position.code
        ? `${position.name} · ${position.code}`
        : position.name
      const listLabel = `${item.name} · ${asset}`
      const quoteLabel = `${asset} · ${item.name}`
      return {
        position,
        classId: item.classId,
        listLabel,
        quoteLabel,
        listKey: countLabel(listCounts, listLabel),
        quoteKey: countLabel(quoteCounts, quoteLabel),
      }
    }),
  )
  return positions.map(({ listKey, quoteKey, ...row }) => {
    if (listCounts.get(listKey) === 1 && quoteCounts.get(quoteKey) === 1)
      return row
    const reference = ` · Referência ${row.position.assetId}`
    return {
      ...row,
      listLabel: row.listLabel + reference,
      quoteLabel: row.quoteLabel + reference,
    }
  })
}

function PortfolioStrip({
  allocations,
  percentageKey,
  label,
}: {
  allocations: AllocationResult[]
  percentageKey: 'currentPercentage' | 'projectedPercentage'
  label: string
}) {
  return (
    <div
      className="portfolio-strip result-portfolio-strip"
      role="img"
      aria-label={label}
    >
      {allocations.map((allocation, index) => (
        <span
          className="portfolio-strip-segment"
          key={allocation.classId}
          style={{
            backgroundColor: colorForIndex(index),
            width: barWidth(allocation[percentageKey]),
            animationDelay: `${180 + index * 50}ms`,
          }}
          title={`${allocation.name}: ${formatPercentage(allocation[percentageKey])}`}
        />
      ))}
    </div>
  )
}

function EmptyResult({ includeSales }: { includeSales: boolean }) {
  return (
    <div className="empty-result">
      <span className="empty-result-number">01</span>
      <div>
        <p className="eyebrow">Como o cálculo funciona</p>
        <h2>
          {includeSales
            ? 'Compras e vendas simuladas aproximam as classes das suas metas.'
            : 'O aporte é simulado a partir dos déficits da carteira.'}
        </h2>
        <p>
          {includeSales
            ? 'O cálculo compara os valores atuais com as metas após o aporte. Os excessos viram vendas hipotéticas, cujo valor é reutilizado nas compras das classes abaixo da meta.'
            : 'O cálculo compara cada valor atual com a meta monetária projetada após o aporte. Classes acima da meta recebem zero; o restante é dividido proporcionalmente entre os déficits.'}
        </p>
        <ul>
          <li>
            {includeSales
              ? 'Valores hipotéticos por classe, sem executar ordens'
              : 'Nenhuma venda é simulada'}
          </li>
          <li>Precisão monetária em centavos</li>
          <li>Resultado determinístico e testável</li>
        </ul>
      </div>
    </div>
  )
}

function SimulationResult({
  result,
  walletMode,
}: {
  result: ContributionSimulationResponse
  walletMode: boolean
}) {
  return (
    <div className="result-content">
      <div className="result-heading result-stage result-stage-heading">
        <div>
          <p className="eyebrow">Resultado da simulação</p>
          <h2>
            {result.includeSales
              ? 'Equalização por classe'
              : 'Distribuição do novo aporte'}
          </h2>
        </div>
        <span className="method-label">
          {result.includeSales ? 'Vendas incluídas' : 'Déficit proporcional'}
        </span>
      </div>

      <dl className="totals-grid result-stage result-stage-totals">
        <div>
          <dt>
            {walletMode ? 'Valor de mercado das posições' : 'Patrimônio atual'}
          </dt>
          <dd>{formatCurrency(result.currentTotal)}</dd>
        </div>
        <div className="highlight-total">
          <dt>{result.includeSales ? 'Dinheiro novo' : 'Novo aporte'}</dt>
          <dd>+ {formatCurrency(result.contribution)}</dd>
        </div>
        <div>
          <dt>Total projetado</dt>
          <dd>{formatCurrency(result.projectedTotal)}</dd>
        </div>
      </dl>

      {result.includeSales ? (
        <p className="sales-result-explanation">
          As compras simuladas usam o dinheiro novo e os valores das vendas
          simuladas. As vendas apenas redistribuem{' '}
          {walletMode ? 'o valor das posições' : 'o patrimônio'} entre classes.
        </p>
      ) : null}

      <div className="portfolio-comparison result-stage result-stage-comparison">
        <div>
          <span>Agora</span>
          <PortfolioStrip
            allocations={result.allocations}
            percentageKey="currentPercentage"
            label="Distribuição atual da carteira"
          />
        </div>
        <div>
          <span>
            {result.includeSales ? 'Após equalizar' : 'Após o aporte'}
          </span>
          <PortfolioStrip
            allocations={result.allocations}
            percentageKey="projectedPercentage"
            label="Distribuição projetada da carteira"
          />
        </div>
      </div>

      <div className="allocation-results result-stage result-stage-allocations">
        {result.allocations.map((allocation, index) => (
          <article
            className="allocation-result result-allocation-row"
            key={allocation.classId}
            style={{ animationDelay: `${260 + index * 55}ms` }}
          >
            <div className="allocation-result-title">
              <span
                className="color-key"
                style={{ backgroundColor: colorForIndex(index) }}
                aria-hidden="true"
              />
              <div>
                <h3>{allocation.name}</h3>
                <p>
                  {formatPercentage(allocation.currentPercentage)} agora · meta
                  de {formatPercentage(allocation.targetPercentage)}
                </p>
              </div>
              {result.includeSales ? (
                <div className="simulated-movement">
                  {allocation.suggestedPurchase !== '0.00' ? (
                    <>
                      <span>Compra simulada</span>
                      <strong>
                        {formatCurrency(allocation.suggestedPurchase)}
                      </strong>
                    </>
                  ) : allocation.suggestedSale !== '0.00' ? (
                    <>
                      <span>Venda simulada</span>
                      <strong className="simulated-sale">
                        {formatCurrency(allocation.suggestedSale)}
                      </strong>
                    </>
                  ) : (
                    <span>Sem movimentação</span>
                  )}
                </div>
              ) : (
                <strong>
                  {formatCurrency(allocation.suggestedContribution)}
                </strong>
              )}
            </div>
            <div className="progress-track" aria-hidden="true">
              <span
                className="progress-current result-progress-current"
                style={{
                  backgroundColor: colorForIndex(index),
                  width: barWidth(allocation.projectedPercentage),
                  animationDelay: `${300 + index * 55}ms`,
                }}
              />
              <i style={{ left: barWidth(allocation.targetPercentage) }} />
            </div>
            <p className="projected-copy">
              Projeção: {formatCurrency(allocation.projectedAmount)} ·{' '}
              {formatPercentage(allocation.projectedPercentage)}
            </p>
          </article>
        ))}
      </div>

      <p className="result-disclaimer result-stage result-stage-disclaimer">
        {result.disclaimer}
      </p>
    </div>
  )
}

export function ContributionSimulator({
  initialPreset,
  active = true,
  portfolioRequest,
  onQuoteMissing,
}: {
  initialPreset?: SimulationDraftPreset
  active?: boolean
  portfolioRequest?: { version: number; portfolioId: string } | null
  onQuoteMissing?: (portfolioId: string, assetId: string) => void
}) {
  const [allocations, setAllocations] = useState<DraftAllocation[]>(() =>
    (initialPreset?.allocations ?? INITIAL_ALLOCATIONS).map((allocation) => ({
      ...allocation,
    })),
  )
  const [contribution, setContribution] = useState(
    initialPreset?.contribution ?? '2000,00',
  )
  const [isDemoPreset, setIsDemoPreset] = useState(
    initialPreset?.source === 'demo',
  )
  const [includeSales, setIncludeSales] = useState(false)
  const [result, setResult] = useState<ContributionSimulationResponse | null>(
    null,
  )
  const [resultVersion, setResultVersion] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const [walletPortfolios, setWalletPortfolios] = useState<SavedPortfolio[]>([])
  const [walletLoading, setWalletLoading] = useState(false)
  const [walletError, setWalletError] = useState<string | null>(null)
  const [walletMode, setWalletMode] = useState(false)
  const [snapshot, setSnapshot] = useState<PortfolioSimulationSnapshot | null>(
    null,
  )
  const [selectedPortfolioId, setSelectedPortfolioId] = useState('')
  const walletRequest = useRef<AbortController | null>(null)
  const handledPortfolioRequest = useRef<number | null>(null)
  const manualDraft = useRef<{
    allocations: DraftAllocation[]
    contribution: string
    includeSales: boolean
    isDemoPreset: boolean
  } | null>(null)
  const quoteReturn = useRef<{
    portfolioId: string
    pending: { contribution: string; includeSales: boolean } | null
  } | null>(null)
  const nextClassNumber = useRef(
    Math.max(5, (initialPreset?.allocations.length ?? 4) + 1),
  )
  const activeRequest = useRef<AbortController | null>(null)
  const classNameInputs = useRef(new Map<string, HTMLInputElement>())
  const pendingFocusClassId = useRef<string | null>(null)

  useEffect(
    () => () => {
      activeRequest.current?.abort()
      activeRequest.current = null
      walletRequest.current?.abort()
    },
    [],
  )

  if (!active && !walletLoading && !walletMode && walletError !== null) {
    setWalletError(null)
  }

  const hideWallet = useEffectEvent(() => {
    if (!quoteReturn.current?.pending) quoteReturn.current = null
    resetWalletMode()
  })

  useLayoutEffect(() => {
    if (!active && (walletLoading || walletMode)) hideWallet()
  }, [active, walletLoading, walletMode])

  const openRequestedPortfolio = useEffectEvent((portfolioId: string) => {
    void enterWalletMode(portfolioId)
  })

  useEffect(() => {
    if (!active || !portfolioRequest) return
    if (handledPortfolioRequest.current === portfolioRequest.version) return
    handledPortfolioRequest.current = portfolioRequest.version
    openRequestedPortfolio(portfolioRequest.portfolioId)
  }, [active, portfolioRequest])

  const recheckVisibleWallet = useEffectEvent(() => {
    if (active && walletMode)
      void enterWalletMode(selectedPortfolioId || undefined)
  })

  useEffect(() => {
    if (!active || !walletMode) return
    function checkOnVisibility() {
      if (document.visibilityState === 'visible') recheckVisibleWallet()
    }
    document.addEventListener('visibilitychange', checkOnVisibility)
    return () =>
      document.removeEventListener('visibilitychange', checkOnVisibility)
  }, [active, walletMode])

  useLayoutEffect(() => {
    const classId = pendingFocusClassId.current
    if (classId !== null) {
      classNameInputs.current.get(classId)?.focus()
      pendingFocusClassId.current = null
    }
  }, [allocations])

  const targetSummary = useMemo(() => {
    const units = allocations.map((allocation) =>
      parseTargetUnits(allocation.targetPercentage),
    )
    const hasInvalidTarget = units.some((value) => value === null)
    const total = units.reduce<bigint>((sum, value) => sum + (value ?? 0n), 0n)
    return {
      total,
      hasInvalidTarget,
      isValid: !hasInvalidTarget && total === 1000000n,
    }
  }, [allocations])

  function updateAllocation(
    index: number,
    field: 'name' | 'currentAmount' | 'targetPercentage',
    value: string,
  ) {
    invalidateSimulation()
    setAllocations((current) =>
      current.map((allocation, allocationIndex) =>
        allocationIndex === index
          ? { ...allocation, [field]: value }
          : allocation,
      ),
    )
  }

  function commitAllocationMoney(index: number, value: string) {
    const completedValue = completeMoneyValue(value)

    if (completedValue !== value) {
      updateAllocation(index, 'currentAmount', completedValue)
    }
  }

  function addAllocation() {
    invalidateSimulation()
    const number = nextClassNumber.current
    nextClassNumber.current += 1
    const classId = `custom-class-${number}`
    pendingFocusClassId.current = classId
    setAllocations((current) => [
      ...current,
      {
        classId,
        name: `Classe ${number}`,
        currentAmount: '0,00',
        targetPercentage: '0',
      },
    ])
  }

  function removeAllocation(index: number) {
    invalidateSimulation()
    pendingFocusClassId.current =
      allocations[index + 1]?.classId ?? allocations[index - 1]?.classId ?? null
    setAllocations((current) =>
      current.filter((_, itemIndex) => itemIndex !== index),
    )
  }

  function restoreExample() {
    quoteReturn.current = null
    if (walletMode) leaveWalletMode()
    else setWalletError(null)
    invalidateSimulation()
    setAllocations(INITIAL_ALLOCATIONS.map((allocation) => ({ ...allocation })))
    setContribution('2000,00')
    setIncludeSales(false)
    setIsDemoPreset(false)
  }

  function invalidateSimulation() {
    activeRequest.current?.abort()
    activeRequest.current = null
    setIsLoading(false)
    setResult(null)
    setError(null)
  }

  function discardPendingQuoteChoices() {
    const source = quoteReturn.current
    if (!source?.pending) return
    if (walletMode && source.portfolioId === selectedPortfolioId) {
      source.pending = null
    } else {
      quoteReturn.current = null
    }
  }

  function updateContribution(value: string) {
    discardPendingQuoteChoices()
    invalidateSimulation()
    setContribution(value)
  }

  function commitContribution(value: string) {
    const completedValue = completeMoneyValue(value)

    if (completedValue !== value) {
      updateContribution(completedValue)
    }
  }

  function leaveWalletMode() {
    quoteReturn.current = null
    resetWalletMode()
  }

  function resetWalletMode() {
    walletRequest.current?.abort()
    walletRequest.current = null
    setWalletMode(false)
    setWalletPortfolios([])
    setSnapshot(null)
    setSelectedPortfolioId('')
    setWalletError(null)
    setWalletLoading(false)
    if (manualDraft.current) {
      invalidateSimulation()
      setAllocations(manualDraft.current.allocations)
      setContribution(manualDraft.current.contribution)
      setIncludeSales(manualDraft.current.includeSales)
      setIsDemoPreset(manualDraft.current.isDemoPreset)
      manualDraft.current = null
    }
  }

  function discardQuoteReturn() {
    if (
      quoteReturn.current &&
      !quoteReturn.current.pending &&
      manualDraft.current
    ) {
      setContribution(manualDraft.current.contribution)
      setIncludeSales(manualDraft.current.includeSales)
    }
    quoteReturn.current = null
  }

  async function enterWalletMode(requestedPortfolioId?: string) {
    walletRequest.current?.abort()
    if (walletMode) {
      invalidateSimulation()
      setSnapshot(null)
      setAllocations([])
      setSelectedPortfolioId('')
      setWalletPortfolios([])
    }
    const controller = new AbortController()
    walletRequest.current = controller
    setWalletLoading(true)
    setWalletError(null)
    try {
      const { session, portfolios } = await readConfirmedWalletAccess(
        controller.signal,
      )
      if (walletRequest.current !== controller || controller.signal.aborted)
        return
      if (!session.authenticated || !session.walletAvailable) {
        discardQuoteReturn()
        throw new Error(
          session.walletAvailable
            ? 'Entre na aba Carteira para usar uma carteira salva.'
            : 'As carteiras salvas estão indisponíveis. Você pode simular manualmente.',
        )
      }
      const source = quoteReturn.current
      if (source && !portfolios.some(({ id }) => id === source.portfolioId)) {
        discardQuoteReturn()
      }
      if (
        requestedPortfolioId &&
        !portfolios.some(({ id }) => id === requestedPortfolioId)
      ) {
        discardQuoteReturn()
        throw new Error('Carteira não disponível para esta sessão.')
      }
      if (!manualDraft.current) {
        manualDraft.current = {
          allocations: allocations.map((allocation) => ({ ...allocation })),
          contribution,
          includeSales,
          isDemoPreset,
        }
      }
      invalidateSimulation()
      setWalletPortfolios(portfolios)
      setWalletMode(true)
      setSnapshot(null)
      setAllocations([])
      setSelectedPortfolioId('')
      setIsDemoPreset(false)
      if (requestedPortfolioId) void loadWalletSnapshot(requestedPortfolioId)
    } catch (failure) {
      if (walletRequest.current === controller && !controller.signal.aborted) {
        if (privateAccessLost(failure)) discardQuoteReturn()
        setWalletError(
          failure instanceof Error
            ? failure.message
            : 'Não foi possível consultar suas carteiras.',
        )
      }
    } finally {
      if (walletRequest.current === controller) {
        walletRequest.current = null
        setWalletLoading(false)
      }
    }
  }

  async function loadWalletSnapshot(portfolioId: string) {
    walletRequest.current?.abort()
    if (
      quoteReturn.current &&
      quoteReturn.current.portfolioId !== portfolioId
    ) {
      discardQuoteReturn()
    }
    invalidateSimulation()
    setSnapshot(null)
    setAllocations([])
    setSelectedPortfolioId(portfolioId)
    setWalletError(null)
    if (!portfolioId) return
    const controller = new AbortController()
    walletRequest.current = controller
    setWalletLoading(true)
    try {
      const value = await readSimulationSnapshot(portfolioId, controller.signal)
      const { session, portfolios } = await readConfirmedWalletAccess(
        controller.signal,
      )
      if (walletRequest.current !== controller || controller.signal.aborted)
        return
      if (
        value.portfolioId !== portfolioId ||
        !session.authenticated ||
        !session.walletAvailable ||
        !portfolios.some(({ id }) => id === portfolioId)
      )
        throw new WalletApiError(
          404,
          'Carteira não disponível para esta sessão.',
        )
      const source = quoteReturn.current
      if (source?.portfolioId === portfolioId && source.pending) {
        setContribution(source.pending.contribution)
        setIncludeSales(source.pending.includeSales)
        // Keep only the source while displayed, so another wallet cannot inherit these choices.
        source.pending = null
      }
      setSnapshot(value)
      setAllocations(
        value.classes.map((item) => ({
          classId: item.classId,
          name: item.name,
          currentAmount: item.currentAmount?.replace('.', ',') ?? '',
          targetPercentage: item.targetPercentage.replace('.', ','),
        })),
      )
    } catch (failure) {
      if (walletRequest.current === controller && !controller.signal.aborted) {
        const message =
          failure instanceof Error
            ? failure.message
            : 'Não foi possível atualizar a fotografia da carteira.'
        if (privateAccessLost(failure)) leaveWalletMode()
        setWalletError(message)
      }
    } finally {
      if (walletRequest.current === controller) {
        walletRequest.current = null
        setWalletLoading(false)
      }
    }
  }

  const positions = useMemo(() => snapshotPositions(snapshot), [snapshot])
  const missingQuote = positions.find(({ position }) => position.missingQuote)
  const snapshotIssue =
    snapshot?.classes.length === 0
      ? 'Defina as classes e metas da carteira antes de simular.'
      : snapshot?.classes
          .map((item) => {
            if (missingQuote?.classId === item.classId)
              return `Lance uma cotação para ${missingQuote.quoteLabel} na aba Carteira antes de simular.`
            if (item.name.length > 60)
              return `Renomeie a classe ${item.name} na aba Carteira para até 60 caracteres antes de simular.`
            if (item.currentAmount === null)
              return `A avaliação de ${item.name} está incompleta.`
            if (!/^(?:0|[1-9]\d{0,14})\.\d{2}$/.test(item.currentAmount))
              return `O valor de ${item.name} excede o limite de 15 dígitos inteiros do simulador.`
            return null
          })
          .find((issue) => issue !== null)

  const enteringWallet = walletLoading && !walletMode
  const showAllocationFields = !walletMode || allocations.length > 0

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!active || walletLoading) return
    if (walletMode && (!snapshot || snapshotIssue)) {
      setError(snapshotIssue ?? 'Escolha uma carteira para criar a fotografia.')
      return
    }
    activeRequest.current?.abort()
    const requestController = new AbortController()
    activeRequest.current = requestController
    setError(null)
    if (!walletMode) setWalletError(null)
    setIsLoading(true)

    const request: ContributionSimulationRequest = {
      currency: 'BRL',
      contribution: normalizeDecimal(contribution),
      includeSales,
      allocations: allocations.map((allocation) => ({
        classId: allocation.classId,
        name: allocation.name.trim(),
        currentAmount: normalizeDecimal(allocation.currentAmount),
        targetPercentage: normalizeDecimal(allocation.targetPercentage),
      })),
    }

    try {
      if (walletMode) {
        const { session, portfolios } = await readConfirmedWalletAccess(
          requestController.signal,
        )
        if (!session.authenticated || !session.walletAvailable) {
          throw new WalletApiError(
            401,
            'Sua sessão mudou. Entre novamente e atualize a fotografia.',
          )
        }
        if (!portfolios.some(({ id }) => id === snapshot?.portfolioId)) {
          throw new WalletApiError(
            404,
            'Esta carteira não está mais disponível para sua sessão.',
          )
        }
      }
      const simulation = await simulateContribution(
        request,
        requestController.signal,
      )
      if (walletMode) {
        const { session, portfolios } = await readConfirmedWalletAccess(
          requestController.signal,
        )
        if (
          !session.authenticated ||
          !session.walletAvailable ||
          !portfolios.some(({ id }) => id === snapshot?.portfolioId)
        )
          throw new WalletApiError(
            404,
            'Esta carteira não está mais disponível para sua sessão.',
          )
      }
      if (activeRequest.current === requestController) {
        setResult(simulation)
        setResultVersion((currentVersion) => currentVersion + 1)
      }
    } catch (caughtError) {
      if (
        activeRequest.current === requestController &&
        !(caughtError instanceof Error && caughtError.name === 'AbortError')
      ) {
        if (walletMode && privateAccessLost(caughtError)) {
          leaveWalletMode()
          setWalletError(
            caughtError instanceof Error
              ? caughtError.message
              : 'Sua sessão mudou. Entre novamente para continuar.',
          )
          return
        }
        setResult(null)
        setError(
          caughtError instanceof Error
            ? caughtError.message
            : 'Não foi possível concluir a simulação.',
        )
      }
    } finally {
      if (activeRequest.current === requestController) {
        activeRequest.current = null
        setIsLoading(false)
      }
    }
  }

  return (
    <section
      className="simulator"
      id="simulador"
      aria-labelledby="simulator-title"
    >
      <form
        aria-busy={isLoading}
        className="simulator-form"
        onSubmit={handleSubmit}
      >
        <div className="panel-heading">
          <div>
            <p className="section-index">01 / Configure</p>
            <h2 id="simulator-title">Sua carteira hoje</h2>
          </div>
          <button
            className="text-button"
            disabled={enteringWallet}
            type="button"
            onClick={restoreExample}
          >
            Restaurar exemplo
          </button>
        </div>

        <div className="simulator-wallet-source">
          {walletMode ? (
            <>
              <label htmlFor="simulation-portfolio">Carteira salva</label>
              <select
                id="simulation-portfolio"
                disabled={walletLoading}
                onChange={(event) =>
                  void loadWalletSnapshot(event.target.value)
                }
                value={selectedPortfolioId}
              >
                <option value="">Escolha uma carteira</option>
                {walletPortfolios.map((portfolio) => (
                  <option key={portfolio.id} value={portfolio.id}>
                    {portfolio.name}
                  </option>
                ))}
              </select>
              <button
                disabled={walletLoading || !selectedPortfolioId}
                onClick={() => void loadWalletSnapshot(selectedPortfolioId)}
                type="button"
              >
                Atualizar fotografia
              </button>
              <button onClick={leaveWalletMode} type="button">
                Voltar ao modo manual
              </button>
              {walletError &&
              walletPortfolios.length === 0 &&
              !walletLoading ? (
                <button onClick={() => void enterWalletMode()} type="button">
                  Tentar consultar carteiras
                </button>
              ) : null}
              {walletPortfolios.length === 0 &&
              !walletLoading &&
              !walletError ? (
                <p role="status">
                  Crie uma carteira na aba Carteira para começar.
                </p>
              ) : null}
            </>
          ) : (
            <button
              disabled={walletLoading}
              onClick={() => void enterWalletMode()}
              type="button"
            >
              Usar minha carteira
            </button>
          )}
          {walletLoading ? <p role="status">Consultando a carteira…</p> : null}
          {walletError ? <p role="alert">{walletError}</p> : null}
        </div>

        {walletMode && snapshot ? (
          <div className="simulator-wallet-snapshot" role="note">
            <p>
              Fotografia de {snapshot.portfolioName} em{' '}
              <time dateTime={snapshot.capturedAt}>
                {new Date(snapshot.capturedAt).toLocaleString('pt-BR')}
              </time>
              . Cotações manuais podem estar defasadas.
            </p>
            <ul>
              {positions.map(({ position, listLabel }) => (
                <li key={position.assetId}>
                  {listLabel}:{' '}
                  {position.marketValue === null
                    ? 'sem avaliação'
                    : formatCurrency(position.marketValue)}
                  {position.quotedAt ? (
                    <>
                      {' '}
                      · fonte {position.source} · cotação de{' '}
                      <time dateTime={position.quotedAt}>
                        {new Date(position.quotedAt).toLocaleString('pt-BR')}
                      </time>
                    </>
                  ) : null}
                </li>
              ))}
            </ul>
            {snapshotIssue ? <p role="alert">{snapshotIssue}</p> : null}
            {missingQuote && onQuoteMissing && selectedPortfolioId ? (
              <button
                type="button"
                onClick={() => {
                  quoteReturn.current = {
                    portfolioId: selectedPortfolioId,
                    pending: { contribution, includeSales },
                  }
                  onQuoteMissing(
                    selectedPortfolioId,
                    missingQuote.position.assetId,
                  )
                }}
              >
                Lançar cotação de {missingQuote.quoteLabel} na Carteira
              </button>
            ) : null}
          </div>
        ) : null}

        {isDemoPreset ? (
          <p className="preset-notice" role="note">
            Cenário iniciado com valores sintéticos da visão geral, incluindo
            caixa hipotético. Não é uma carteira salva.
          </p>
        ) : null}

        {showAllocationFields ? (
          <div className="allocation-table-heading" aria-hidden="true">
            <span>Classe</span>
            <span>Valor atual</span>
            <span>Meta</span>
            <span />
          </div>
        ) : null}

        <div className="allocation-fields" hidden={!showAllocationFields}>
          {allocations.map((allocation, index) => (
            <fieldset
              className="allocation-row"
              disabled={enteringWallet}
              key={allocation.classId}
            >
              <legend>Classe de ativo {index + 1}</legend>
              <label className="class-field">
                <span>Classe</span>
                <i
                  className="color-key"
                  style={{ backgroundColor: colorForIndex(index) }}
                  aria-hidden="true"
                />
                <input
                  aria-label={`Nome da classe ${index + 1}`}
                  ref={(input) => {
                    if (input) {
                      classNameInputs.current.set(allocation.classId, input)
                    } else {
                      classNameInputs.current.delete(allocation.classId)
                    }
                  }}
                  maxLength={60}
                  readOnly={walletMode}
                  onChange={(event) =>
                    updateAllocation(index, 'name', event.target.value)
                  }
                  onKeyDown={preventImplicitSubmit}
                  required
                  type="text"
                  value={allocation.name}
                />
              </label>
              <label className="money-field">
                <span>Valor atual</span>
                <span className="input-with-prefix">
                  <b aria-hidden="true">R$</b>
                  <input
                    aria-label={`Valor atual de ${allocation.name}`}
                    readOnly={walletMode}
                    inputMode="decimal"
                    onBlur={(event) =>
                      commitAllocationMoney(index, event.currentTarget.value)
                    }
                    onChange={(event) =>
                      updateAllocation(
                        index,
                        'currentAmount',
                        event.target.value,
                      )
                    }
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        event.preventDefault()
                        event.currentTarget.blur()
                      }
                    }}
                    required
                    type="text"
                    value={allocation.currentAmount}
                  />
                </span>
              </label>
              <label className="target-field">
                <span>Meta</span>
                <span className="input-with-suffix">
                  <input
                    aria-label={`Meta percentual de ${allocation.name}`}
                    readOnly={walletMode}
                    inputMode="decimal"
                    onChange={(event) =>
                      updateAllocation(
                        index,
                        'targetPercentage',
                        event.target.value,
                      )
                    }
                    onKeyDown={preventImplicitSubmit}
                    required
                    type="text"
                    value={allocation.targetPercentage}
                  />
                  <b aria-hidden="true">%</b>
                </span>
              </label>
              <button
                aria-label={`Remover ${allocation.name}`}
                className="remove-button"
                disabled={walletMode || allocations.length === 1}
                onClick={() => removeAllocation(index)}
                title={`Remover ${allocation.name}`}
                type="button"
              >
                ×
              </button>
            </fieldset>
          ))}
        </div>

        {showAllocationFields ? (
          <div className="form-tools">
            <button
              className="add-button"
              disabled={walletLoading || walletMode || allocations.length >= 20}
              onClick={addAllocation}
              type="button"
            >
              <span aria-hidden="true">+</span> Adicionar classe
            </button>
            <p
              className={
                targetSummary.isValid
                  ? 'target-total valid'
                  : 'target-total invalid'
              }
            >
              Soma das metas:{' '}
              <strong>
                {targetSummary.hasInvalidTarget
                  ? 'valor inválido'
                  : formatTargetTotal(targetSummary.total)}
              </strong>
              <span className="target-total-description">
                {targetSummary.isValid
                  ? 'Metas válidas: somam exatamente 100%.'
                  : targetSummary.hasInvalidTarget
                    ? 'Meta inválida: use valores entre 0 e 100 com até quatro casas decimais.'
                    : 'Metas inválidas: a soma deve ser exatamente 100%.'}
              </span>
            </p>
          </div>
        ) : null}

        <div className="contribution-field">
          <label htmlFor="contribution">Quanto você quer aportar?</label>
          <p>
            {includeSales
              ? 'Dinheiro novo para somar à carteira. Use R$ 0,00 para simular apenas a redistribuição entre classes.'
              : 'Na simulação, o valor é distribuído somente entre as classes abaixo da meta projetada.'}
          </p>
          <span className="contribution-input">
            <b aria-hidden="true">R$</b>
            <input
              id="contribution"
              disabled={enteringWallet}
              inputMode="decimal"
              onBlur={(event) => commitContribution(event.currentTarget.value)}
              onChange={(event) => updateContribution(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault()
                  event.currentTarget.blur()
                }
              }}
              required
              type="text"
              value={contribution}
            />
          </span>
        </div>

        <div className="sales-option">
          <label className="sales-switch" htmlFor="include-sales">
            <input
              aria-describedby="sales-mode-description"
              checked={includeSales}
              className="sales-switch-input"
              disabled={enteringWallet}
              id="include-sales"
              onChange={(event) => {
                discardPendingQuoteChoices()
                invalidateSimulation()
                setIncludeSales(event.target.checked)
              }}
              role="switch"
              type="checkbox"
            />
            <span aria-hidden="true" className="sales-switch-track">
              <span className="sales-switch-thumb" />
            </span>
            <span className="sales-switch-label">
              Incluir vendas para equalizar classes
            </span>
          </label>
          <p id="sales-mode-description">
            {includeSales
              ? 'Simulação educacional por classe, sem executar ordens. Não considera impostos, taxas, liquidez ou quantidades de ativos.'
              : 'Somente novos aportes. Nenhuma venda será simulada.'}
          </p>
        </div>

        {error ? (
          <p className="error-message" role="alert">
            {error}
          </p>
        ) : null}

        <button
          aria-busy={isLoading}
          className="submit-button"
          disabled={
            isLoading ||
            walletLoading ||
            (walletMode && (!snapshot || !!snapshotIssue))
          }
          type="submit"
        >
          <span>{isLoading ? 'Calculando…' : 'Simular distribuição'}</span>
          {isLoading ? (
            <span aria-hidden="true" className="submit-spinner" />
          ) : (
            <span aria-hidden="true">→</span>
          )}
        </button>
        {isLoading ? (
          <>
            <p className="loading-status">
              O serviço gratuito pode levar até dois minutos para iniciar.
            </p>
            <button
              className="cancel-button"
              type="button"
              onClick={invalidateSimulation}
            >
              Cancelar simulação
            </button>
          </>
        ) : null}
      </form>

      <p className="simulation-announcement" role="status" aria-atomic="true">
        {isLoading
          ? 'Calculando a simulação. Aguarde.'
          : result
            ? `Simulação concluída. Total projetado: ${formatCurrency(result.projectedTotal)}.`
            : ''}
      </p>

      <aside
        aria-busy={isLoading}
        className="simulator-result"
        aria-label="Resultado da simulação"
      >
        {result ? (
          <SimulationResult
            key={resultVersion}
            result={result}
            walletMode={walletMode}
          />
        ) : (
          <EmptyResult includeSales={includeSales} />
        )}
      </aside>
    </section>
  )
}
