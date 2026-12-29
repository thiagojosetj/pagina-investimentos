import type {
  CreateAssetRequest,
  PortfolioAsset,
  PortfolioMovementPage,
  PortfolioPosition,
  PortfolioSimulationSnapshot,
  PurchaseRequest,
  QuoteRequest,
  QuoteHistoryPage,
  RecordedQuote,
  RecordedPurchase,
  SavedPortfolio,
  SaveTargetsRequest,
  WalletSession,
} from './contracts'

export class WalletApiError extends Error {
  readonly status: number
  readonly code?: string

  constructor(status: number, message: string, code?: string) {
    super(message)
    this.status = status
    this.code = code
    this.name = 'WalletApiError'
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isPortfolio(value: unknown): value is SavedPortfolio {
  return (
    isObject(value) &&
    typeof value.id === 'string' &&
    typeof value.name === 'string' &&
    value.currency === 'BRL' &&
    Number.isSafeInteger(value.version) &&
    typeof value.createdAt === 'string' &&
    typeof value.updatedAt === 'string' &&
    Array.isArray(value.targets) &&
    value.targets.length <= 20 &&
    value.targets.every(
      (target: unknown) =>
        isObject(target) &&
        typeof target.id === 'string' &&
        typeof target.name === 'string' &&
        typeof target.targetPercentage === 'string' &&
        Number.isInteger(target.displayOrder),
    )
  )
}

const purchaseValidationMessages = new Map([
  [
    'tradeDate',
    'Confira a data da movimentação. Datas futuras são rejeitadas.',
  ],
  [
    'quantity',
    'Informe uma quantidade positiva de até 1 bilhão de unidades, com até 10 casas decimais.',
  ],
  [
    'availableQuantity',
    'A venda ultrapassa a quantidade disponível no histórico do ativo.',
  ],
  [
    'unitPrice',
    'Informe um preço unitário positivo de até R$ 1 bilhão, com até 8 casas decimais.',
  ],
  [
    'quotedAt',
    'Informe uma data e hora com fuso horário, sem usar data futura.',
  ],
  [
    'fee',
    'Informe uma taxa entre zero e R$ 1 milhão, com até 2 casas decimais.',
  ],
  [
    'grossCost',
    'O valor da movimentação com taxa deve ser de até R$ 1 bilhão. Revise quantidade, preço unitário e taxa.',
  ],
])

async function request(
  path: string,
  options: RequestInit = {},
): Promise<unknown> {
  const controller = new AbortController()
  let timedOut = false
  const cancel = () => controller.abort()
  options.signal?.addEventListener('abort', cancel, { once: true })
  if (options.signal?.aborted) controller.abort()
  const timeout = setTimeout(() => {
    timedOut = true
    controller.abort()
  }, 30000)
  try {
    controller.signal.throwIfAborted()
    const response = await fetch(path, {
      ...options,
      signal: controller.signal,
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { Accept: 'application/json', ...options.headers },
    })
    controller.signal.throwIfAborted()
    if (!response.ok) {
      if ([400, 409, 422].includes(response.status)) {
        const problem: unknown = await response.json().catch(() => null)
        controller.signal.throwIfAborted()
        if (
          response.status === 400 &&
          isObject(problem) &&
          problem.code === 'invalid-holdings-request' &&
          typeof problem.field === 'string'
        ) {
          const message = purchaseValidationMessages.get(problem.field)
          if (message)
            throw new WalletApiError(
              400,
              message,
              `invalid-holdings-request:${problem.field}`,
            )
        }
        if (response.status === 409 && isObject(problem)) {
          if (problem.code === 'allocation-class-in-use')
            throw new WalletApiError(
              409,
              'Mantenha nas metas as classes que possuem ativos cadastrados.',
              problem.code,
            )
          if (problem.code === 'idempotency-conflict')
            throw new WalletApiError(
              409,
              path.endsWith('/quotes')
                ? 'Esta tentativa já foi usada para outra cotação. Confira as posições antes de enviar de novo.'
                : 'Esta tentativa já foi usada para outra movimentação. Confira as posições antes de alterar os dados e enviar de novo.',
              problem.code,
            )
        }
        if (response.status === 422) {
          const reason =
            isObject(problem) && problem.field === 'name' ? problem.code : null
          throw new WalletApiError(
            422,
            reason === 'duplicate'
              ? 'Já existe uma carteira com esse nome. Escolha outro nome.'
              : reason === 'limit'
                ? 'Você atingiu o limite de 100 carteiras.'
                : 'Confira os dados da carteira e as metas antes de salvar novamente.',
          )
        }
      }
      const messages: Record<number, string> = {
        400: 'Confira os dados informados e tente novamente.',
        401: 'Sua sessão expirou. Entre novamente para continuar.',
        403: 'Não foi possível autorizar esta operação. Verifique sua sessão e o acesso à carteira.',
        404: 'A carteira não está disponível para esta sessão.',
        409: 'A carteira foi atualizada em outra sessão. Seu rascunho foi preservado.',
      }
      throw new WalletApiError(
        response.status,
        messages[response.status] ??
          'Não foi possível concluir a operação. Tente novamente.',
      )
    }
    if (response.status === 204) return null
    const value: unknown = await response.json()
    controller.signal.throwIfAborted()
    return value
  } catch (error) {
    if (options.signal?.aborted)
      throw new DOMException('Request cancelled', 'AbortError')
    if (timedOut)
      throw new WalletApiError(
        0,
        'A API excedeu o tempo de espera de 30 segundos. Tente novamente.',
      )
    if (error instanceof WalletApiError) throw error
    throw new WalletApiError(
      0,
      'Não foi possível conectar à API. Confira se o serviço está disponível.',
    )
  } finally {
    clearTimeout(timeout)
    options.signal?.removeEventListener('abort', cancel)
  }
}

function invalidResponse(): never {
  throw new WalletApiError(
    0,
    'A API retornou uma resposta inesperada. Recarregue e tente novamente.',
  )
}

async function mutate(
  path: string,
  method: 'POST' | 'PUT',
  signal: AbortSignal,
  body?: unknown,
  headers?: Record<string, string>,
) {
  const csrf = await request('/api/v1/csrf', { signal })
  if (
    !isObject(csrf) ||
    typeof csrf.headerName !== 'string' ||
    typeof csrf.token !== 'string'
  ) {
    return invalidResponse()
  }
  return request(path, {
    method,
    signal,
    headers: {
      ...headers,
      'Content-Type': 'application/json',
      [csrf.headerName]: csrf.token,
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
}

function isAssetDetails(value: Record<string, unknown>): boolean {
  return (
    typeof value.name === 'string' &&
    (value.code === null || typeof value.code === 'string') &&
    typeof value.allocationClassId === 'string' &&
    typeof value.allocationClassName === 'string'
  )
}

function isDecimal(value: unknown, maxScale: number): boolean {
  if (typeof value !== 'string') return false
  const match = /^[0-9]+(?:\.([0-9]+))?$/.exec(value)
  return match !== null && (match[1]?.length ?? 0) <= maxScale
}

function isSignedDecimal(value: unknown, maxScale: number): boolean {
  if (typeof value !== 'string') return false
  const match = /^-?[0-9]+(?:\.([0-9]+))?$/.exec(value)
  return match !== null && (match[1]?.length ?? 0) <= maxScale
}

function isUtcTimestamp(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?Z$/.test(value) &&
    Number.isFinite(Date.parse(value))
  )
}

function isQuote(value: unknown, assetId: string): value is RecordedQuote {
  return (
    isObject(value) &&
    typeof value.id === 'string' &&
    value.assetId === assetId &&
    isDecimal(value.unitPrice, 8) &&
    isUtcTimestamp(value.quotedAt) &&
    isUtcTimestamp(value.receivedAt) &&
    value.source === 'MANUAL' &&
    value.currency === 'BRL'
  )
}

function isPosition(value: unknown): value is PortfolioPosition {
  return (
    isObject(value) &&
    typeof value.assetId === 'string' &&
    isAssetDetails(value) &&
    isDecimal(value.quantity, 10) &&
    isDecimal(value.totalCost, 2) &&
    (value.averagePrice === null || isDecimal(value.averagePrice, 8)) &&
    (value.unrealizedResult === null ||
      (typeof value.unrealizedResult === 'string' &&
        /^-?\d+\.\d{2}$/.test(value.unrealizedResult))) &&
    (value.latestQuote === null
      ? value.marketValue === null
      : isQuote(value.latestQuote, value.assetId) &&
        typeof value.marketValue === 'string' &&
        /^\d+\.\d{2}$/.test(value.marketValue))
  )
}

function isPurchase(
  value: unknown,
  assetId: string,
): value is RecordedPurchase {
  return (
    isObject(value) &&
    typeof value.id === 'string' &&
    value.assetId === assetId &&
    typeof value.tradeDate === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(value.tradeDate) &&
    isDecimal(value.quantity, 10) &&
    isDecimal(value.unitPrice, 8) &&
    isDecimal(value.fee, 2) &&
    isDecimal(value.grossCost, 2) &&
    typeof value.createdAt === 'string' &&
    value.createdAt.endsWith('Z') &&
    Number.isFinite(Date.parse(value.createdAt))
  )
}

export async function createAsset(
  portfolioId: string,
  body: CreateAssetRequest,
  signal: AbortSignal,
): Promise<PortfolioAsset> {
  const value = await mutate(
    `/api/v1/portfolios/${encodeURIComponent(portfolioId)}/assets`,
    'POST',
    signal,
    body,
  )
  if (
    !isObject(value) ||
    typeof value.id !== 'string' ||
    !isAssetDetails(value)
  )
    return invalidResponse()
  return value as unknown as PortfolioAsset
}

export async function readPositions(
  portfolioId: string,
  signal: AbortSignal,
): Promise<PortfolioPosition[]> {
  const value = await request(
    `/api/v1/portfolios/${encodeURIComponent(portfolioId)}/positions`,
    { signal },
  )
  if (
    !isObject(value) ||
    !Array.isArray(value.positions) ||
    !value.positions.every(isPosition)
  )
    return invalidResponse()
  return value.positions
}

export async function readQuoteHistory(
  portfolioId: string,
  assetId: string,
  page: number,
  signal: AbortSignal,
): Promise<QuoteHistoryPage> {
  const value = await request(
    `/api/v1/portfolios/${encodeURIComponent(portfolioId)}/assets/${encodeURIComponent(assetId)}/quotes?page=${page}`,
    { signal },
  )
  if (
    !isObject(value) ||
    value.page !== page ||
    value.size !== 20 ||
    typeof value.hasMore !== 'boolean' ||
    !Array.isArray(value.quotes) ||
    value.quotes.length > 20 ||
    !value.quotes.every((quote: unknown) => isQuote(quote, assetId))
  )
    return invalidResponse()
  return value as unknown as QuoteHistoryPage
}

export async function readMovements(
  portfolioId: string,
  assetId: string,
  page: number,
  signal: AbortSignal,
): Promise<PortfolioMovementPage> {
  const value = await request(
    `/api/v1/portfolios/${encodeURIComponent(portfolioId)}/assets/${encodeURIComponent(assetId)}/movements?page=${page}`,
    { signal },
  )
  if (
    !isObject(value) ||
    value.page !== page ||
    value.size !== 20 ||
    typeof value.hasMore !== 'boolean' ||
    !Array.isArray(value.movements) ||
    value.movements.length > 20 ||
    !value.movements.every(
      (movement: unknown) =>
        isObject(movement) &&
        typeof movement.id === 'string' &&
        movement.assetId === assetId &&
        (movement.type === 'PURCHASE' || movement.type === 'SALE') &&
        typeof movement.tradeDate === 'string' &&
        /^\d{4}-\d{2}-\d{2}$/.test(movement.tradeDate) &&
        isDecimal(movement.quantity, 10) &&
        isDecimal(movement.unitPrice, 8) &&
        isDecimal(movement.fee, 2) &&
        isDecimal(movement.grossAmount, 2) &&
        (movement.type === 'PURCHASE'
          ? movement.realizedResult === null
          : typeof movement.realizedResult === 'string' &&
            /^-?\d+\.\d{2}$/.test(movement.realizedResult)) &&
        isUtcTimestamp(movement.createdAt),
    )
  )
    return invalidResponse()
  return value as unknown as PortfolioMovementPage
}

export async function recordQuote(
  portfolioId: string,
  assetId: string,
  body: QuoteRequest,
  key: string,
  signal: AbortSignal,
): Promise<RecordedQuote> {
  const value = await mutate(
    `/api/v1/portfolios/${encodeURIComponent(portfolioId)}/assets/${encodeURIComponent(assetId)}/quotes`,
    'POST',
    signal,
    body,
    { 'Idempotency-Key': key },
  )
  if (!isQuote(value, assetId)) return invalidResponse()
  return value
}

export async function recordPurchase(
  portfolioId: string,
  assetId: string,
  body: PurchaseRequest,
  key: string,
  signal: AbortSignal,
): Promise<RecordedPurchase> {
  const value = await mutate(
    `/api/v1/portfolios/${encodeURIComponent(portfolioId)}/assets/${encodeURIComponent(assetId)}/purchases`,
    'POST',
    signal,
    body,
    { 'Idempotency-Key': key },
  )
  if (!isPurchase(value, assetId)) return invalidResponse()
  return value
}

export async function recordSale(
  portfolioId: string,
  assetId: string,
  body: PurchaseRequest,
  key: string,
  signal: AbortSignal,
): Promise<string> {
  const value = await mutate(
    `/api/v1/portfolios/${encodeURIComponent(portfolioId)}/assets/${encodeURIComponent(assetId)}/sales`,
    'POST',
    signal,
    body,
    { 'Idempotency-Key': key },
  )
  if (
    !isObject(value) ||
    typeof value.id !== 'string' ||
    value.assetId !== assetId ||
    !isDecimal(value.grossProceeds, 2) ||
    typeof value.simplifiedResult !== 'string' ||
    !/^-?\d+\.\d{2}$/.test(value.simplifiedResult)
  )
    invalidResponse()
  return (value as { simplifiedResult: string }).simplifiedResult
}

export async function readSession(signal: AbortSignal): Promise<WalletSession> {
  const value = await request('/api/v1/session', { signal })
  if (
    !isObject(value) ||
    typeof value.authenticated !== 'boolean' ||
    typeof value.walletAvailable !== 'boolean' ||
    !['demo', 'local', 'google'].includes(String(value.loginMode)) ||
    (value.displayName != null && typeof value.displayName !== 'string')
  )
    return invalidResponse()
  return value as unknown as WalletSession
}

export async function readPortfolios(
  signal: AbortSignal,
): Promise<SavedPortfolio[]> {
  const value = await request('/api/v1/portfolios', { signal })
  if (
    !isObject(value) ||
    !Array.isArray(value.portfolios) ||
    value.portfolios.length > 100 ||
    !value.portfolios.every(isPortfolio)
  ) {
    return invalidResponse()
  }
  return value.portfolios
}

export async function readSimulationSnapshot(
  portfolioId: string,
  signal: AbortSignal,
): Promise<PortfolioSimulationSnapshot> {
  const value = await request(
    `/api/v1/portfolios/${encodeURIComponent(portfolioId)}/simulation-snapshot`,
    { signal },
  )
  if (
    !isObject(value) ||
    value.portfolioId !== portfolioId ||
    typeof value.portfolioName !== 'string' ||
    !Number.isSafeInteger(value.portfolioVersion) ||
    value.currency !== 'BRL' ||
    !isUtcTimestamp(value.capturedAt) ||
    (value.totalAmount !== null && !isDecimal(value.totalAmount, 2)) ||
    (value.totalUnrealizedResult !== null &&
      !isSignedDecimal(value.totalUnrealizedResult, 2)) ||
    !Array.isArray(value.classes) ||
    value.classes.length > 20 ||
    !value.classes.every(
      (item: unknown) =>
        isObject(item) &&
        typeof item.classId === 'string' &&
        typeof item.name === 'string' &&
        Number.isInteger(item.displayOrder) &&
        isDecimal(item.targetPercentage, 4) &&
        (item.currentAmount === null || isDecimal(item.currentAmount, 2)) &&
        (item.unrealizedResult === null ||
          isSignedDecimal(item.unrealizedResult, 2)) &&
        (item.currentPercentage === null ||
          isDecimal(item.currentPercentage, 4)) &&
        (item.deviationPercentagePoints === null ||
          isSignedDecimal(item.deviationPercentagePoints, 4)) &&
        typeof item.complete === 'boolean' &&
        Array.isArray(item.positions) &&
        item.positions.every(
          (position: unknown) =>
            isObject(position) &&
            typeof position.assetId === 'string' &&
            typeof position.name === 'string' &&
            (position.code === null || typeof position.code === 'string') &&
            isDecimal(position.quantity, 10) &&
            (position.marketValue === null ||
              isDecimal(position.marketValue, 2)) &&
            (position.unrealizedResult === null ||
              isSignedDecimal(position.unrealizedResult, 2)) &&
            typeof position.missingQuote === 'boolean' &&
            (position.quotedAt === null || isUtcTimestamp(position.quotedAt)) &&
            (position.source === null || position.source === 'MANUAL'),
        ),
    )
  ) {
    return invalidResponse()
  }
  return value as unknown as PortfolioSimulationSnapshot
}

export async function startLocalSession(signal: AbortSignal): Promise<void> {
  await mutate('/api/v1/local-session', 'POST', signal)
}

export async function endSession(signal: AbortSignal): Promise<void> {
  await mutate('/api/v1/logout', 'POST', signal)
}

export async function createPortfolio(
  name: string,
  signal: AbortSignal,
): Promise<SavedPortfolio> {
  const value = await mutate('/api/v1/portfolios', 'POST', signal, {
    name,
    currency: 'BRL',
  })
  if (!isPortfolio(value)) return invalidResponse()
  return value
}

export async function saveTargets(
  id: string,
  body: SaveTargetsRequest,
  signal: AbortSignal,
): Promise<SavedPortfolio> {
  const value = await mutate(
    `/api/v1/portfolios/${encodeURIComponent(id)}/targets`,
    'PUT',
    signal,
    body,
  )
  if (!isPortfolio(value)) return invalidResponse()
  return value
}
