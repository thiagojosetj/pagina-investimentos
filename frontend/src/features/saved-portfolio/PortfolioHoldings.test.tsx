import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SavedPortfolio } from './SavedPortfolio'
import type {
  PortfolioPosition,
  PortfolioSimulationSnapshot,
} from './contracts'

const portfolioId = 'synthetic-wallet'
const assetId = 'synthetic-asset'
const base = `/api/v1/portfolios/${portfolioId}`
const tradeDate = '2026-11-10'
const classes = [
  {
    id: 'class-a',
    name: 'Classe A',
    targetPercentage: '60.0000',
    displayOrder: 0,
  },
  {
    id: 'class-b',
    name: 'Classe B',
    targetPercentage: '40.0000',
    displayOrder: 1,
  },
]
const roundedSnapshot: PortfolioSimulationSnapshot = {
  portfolioId,
  portfolioName: 'Carteira de teste',
  portfolioVersion: 0,
  currency: 'BRL',
  capturedAt: '2026-12-01T12:00:00Z',
  totalAmount: '0.02',
  totalUnrealizedResult: '-1.98',
  classes: [
    {
      classId: 'class-a',
      name: 'Classe A',
      displayOrder: 0,
      targetPercentage: '60.0000',
      currentAmount: '0.02',
      unrealizedResult: '-1.98',
      currentPercentage: '100.0000',
      deviationPercentagePoints: '40.0000',
      complete: true,
      positions: [
        {
          assetId: 'asset-one',
          name: 'Ativo A',
          code: null,
          quantity: '0.5',
          marketValue: '0.01',
          unrealizedResult: '-0.99',
          missingQuote: false,
          quotedAt: '2026-11-30T12:00:00Z',
          source: 'MANUAL',
        },
        {
          assetId: 'asset-two',
          name: 'Ativo B',
          code: null,
          quantity: '0.5',
          marketValue: '0.01',
          unrealizedResult: '-0.99',
          missingQuote: false,
          quotedAt: '2026-11-30T12:00:00Z',
          source: 'MANUAL',
        },
      ],
    },
    {
      classId: 'class-b',
      name: 'Classe B',
      displayOrder: 1,
      targetPercentage: '40.0000',
      currentAmount: '0.00',
      unrealizedResult: '0.00',
      currentPercentage: '0.0000',
      deviationPercentagePoints: '-40.0000',
      complete: true,
      positions: [],
    },
  ],
}
const position = {
  assetId,
  name: 'Ativo sintético',
  code: 'EXEMPLO',
  allocationClassId: 'class-b',
  allocationClassName: 'Classe B',
  quantity: '5.0000000000',
  totalCost: '83.00',
  averagePrice: '16.60000000',
  latestQuote: null,
  marketValue: null,
  unrealizedResult: null,
}
const emptyPosition = {
  ...position,
  quantity: '0',
  totalCost: '0.00',
  averagePrice: null,
  unrealizedResult: '0.00',
}
const quotedAt = '2026-11-10T15:00:00-03:00'
const quote = {
  id: 'synthetic-quote',
  assetId,
  unitPrice: '10.12345678',
  quotedAt: '2026-11-10T18:00:00Z',
  receivedAt: '2026-11-11T00:00:00Z',
  source: 'MANUAL' as const,
  currency: 'BRL' as const,
}
const purchase = {
  id: 'synthetic-purchase',
  assetId,
  tradeDate,
  quantity: '3.0000000000',
  unitPrice: '20.00000000',
  fee: '2.00',
  grossCost: '62.00',
  createdAt: '2026-11-11T00:00:00Z',
}

function server(initial: PortfolioPosition[] = [position]) {
  let positions = initial
  let savedTargets = classes
  let version = 0
  const state = { authenticated: true }
  const positionRequest = vi.fn(async (_options: RequestInit) =>
    Response.json({ positions }),
  )
  const snapshotRequest = vi.fn(async (_options: RequestInit) =>
    Response.json({
      portfolioId,
      portfolioName: 'Carteira de teste',
      portfolioVersion: version,
      currency: 'BRL',
      capturedAt: '2026-11-11T12:00:00Z',
      totalAmount: '0.00',
      totalUnrealizedResult: '0.00',
      classes: savedTargets.map((target) => ({
        classId: target.id,
        name: target.name,
        displayOrder: target.displayOrder,
        targetPercentage: target.targetPercentage,
        currentAmount: '0.00',
        unrealizedResult: '0.00',
        currentPercentage: null,
        deviationPercentagePoints: null,
        complete: true,
        positions: [],
      })),
    }),
  )
  const assetRequest = vi.fn(async (_options: RequestInit) => {
    positions = [emptyPosition]
    const {
      assetId: id,
      name,
      code,
      allocationClassId,
      allocationClassName,
    } = position
    return Response.json(
      { id, name, code, allocationClassId, allocationClassName },
      { status: 201 },
    )
  })
  const purchaseRequest = vi.fn(async (_options: RequestInit) => {
    positions = [position]
    return Response.json(purchase, { status: 201 })
  })
  const quoteRequest = vi.fn(async (_options: RequestInit) => {
    positions = [
      {
        ...position,
        latestQuote: quote,
        marketValue: '50.62',
        unrealizedResult: '-32.38',
      },
    ]
    return Response.json(quote, { status: 201 })
  })
  const quoteHistoryRequest = vi.fn(async (_options: RequestInit) =>
    Response.json({
      quotes: positions.flatMap((item) =>
        item.latestQuote ? [item.latestQuote] : [],
      ),
      page: 0,
      size: 20,
      hasMore: false,
    }),
  )
  const saleRequest = vi.fn(async (_options: RequestInit) => {
    positions = [
      {
        ...position,
        quantity: '2.0000000000',
        totalCost: '33.20',
        averagePrice: '16.60000000',
      },
    ]
    return Response.json(
      { id: 'sale', assetId, grossProceeds: '60.00', simplifiedResult: '8.20' },
      { status: 201 },
    )
  })
  vi.stubGlobal('fetch', async (path: string, options: RequestInit = {}) => {
    if (path.startsWith(`${base}/assets/${assetId}/quotes?`))
      return quoteHistoryRequest(options)
    switch (path) {
      case '/api/v1/session':
        return Response.json({
          authenticated: state.authenticated,
          walletAvailable: true,
          loginMode: 'local',
        })
      case '/api/v1/csrf':
        return Response.json({
          headerName: 'X-CSRF-TOKEN',
          token: 'synthetic-csrf',
        })
      case '/api/v1/portfolios':
        return Response.json({
          portfolios: [
            {
              id: portfolioId,
              name: 'Carteira de teste',
              currency: 'BRL',
              version,
              createdAt: '2026-01-01T00:00:00Z',
              updatedAt: '2026-01-01T00:00:00Z',
              targets: savedTargets,
            },
          ],
        })
      case `${base}/positions`:
        return positionRequest(options)
      case `${base}/simulation-snapshot`:
        return snapshotRequest(options)
      case `${base}/targets`:
        savedTargets = JSON.parse(String(options.body)).targets
        version += 1
        return Response.json({
          id: portfolioId,
          name: 'Carteira de teste',
          currency: 'BRL',
          version,
          createdAt: '2026-01-01T00:00:00Z',
          updatedAt: '2026-01-01T00:00:00Z',
          targets: savedTargets,
        })
      case `${base}/assets`:
        return assetRequest(options)
      case `${base}/assets/${assetId}/purchases`:
        return purchaseRequest(options)
      case `${base}/assets/${assetId}/quotes`:
        return quoteRequest(options)
      case `${base}/assets/${assetId}/sales`:
        return saleRequest(options)
      default:
        throw new Error(`Unexpected URL: ${path}`)
    }
  })
  return {
    positionRequest,
    snapshotRequest,
    assetRequest,
    purchaseRequest,
    saleRequest,
    quoteRequest,
    quoteHistoryRequest,
    setPositions: (value: typeof initial) => {
      positions = value
    },
  }
}

function change(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } })
}

function button(name: string) {
  return screen.getByRole('button', { name })
}

function expectAllocationBar(chart: HTMLElement, width: string, left: string) {
  expect(chart.querySelector('.wallet-allocation-fill')).toHaveStyle({ width })
  expect(chart.querySelector('.wallet-allocation-marker')).toHaveStyle({ left })
}

async function fillPurchase() {
  await screen.findByRole('option', { name: /Ativo sintético/ })
  change('Ativo da compra', assetId)
  change('Data da compra', tradeDate)
  change('Quantidade', '3')
  change('Preço unitário (R$)', '20,00')
  change('Taxa (R$)', '2,00')
}

function invalidField(field: string) {
  return Response.json(
    {
      code: 'invalid-holdings-request',
      field,
      detail: 'Detalhe interno fictício',
    },
    { status: 400 },
  )
}

async function revisitWallet(mounted: ReturnType<typeof render>) {
  mounted.rerender(<SavedPortfolio active={false} />)
  mounted.rerender(<SavedPortfolio active />)
  expect(screen.queryByLabelText('Quantidade')).not.toBeInTheDocument()
  await screen.findByRole('heading', { name: /Ativo sintético/ })
}

async function registerAnotherAsset(api: ReturnType<typeof server>) {
  const created = {
    name: 'Novo ativo',
    code: null,
    allocationClassId: 'class-b',
    allocationClassName: 'Classe B',
  }
  api.assetRequest.mockImplementationOnce(async () => {
    const id = 'new-asset'
    api.setPositions([position, { ...emptyPosition, ...created, assetId: id }])
    return Response.json({ ...created, id }, { status: 201 })
  })
  change('Nome do ativo', created.name)
  change('Classe do ativo', created.allocationClassId)
  fireEvent.click(button('Cadastrar ativo'))
  await screen.findByRole('heading', { name: /Novo ativo/ })
}

function requestQuote(
  mounted: ReturnType<typeof render>,
  requestedAsset: string,
) {
  mounted.rerender(<SavedPortfolio active={false} />)
  mounted.rerender(
    <SavedPortfolio
      quoteRequest={{ version: 1, portfolioId, assetId: requestedAsset }}
    />,
  )
}

const quoteScroll = {
  behavior: 'instant',
  block: 'center',
  inline: 'nearest',
}

function observePriceScroll(mounted: ReturnType<typeof render>) {
  const scrollIntoView = vi.fn()
  mounted.container.addEventListener('focusin', (event) => {
    const price = mounted.queryByLabelText('Preço da cotação (R$)')
    if (price && event.target === price) price.scrollIntoView = scrollIntoView
  })
  return scrollIntoView
}

async function startQuoteShortcut(
  delayed: 'snapshot' | 'positions',
  prepareDraft?: () => void,
) {
  const other = { ...position, assetId: 'other-asset', name: 'Outro ativo' }
  const api = server([position, other])
  const mounted = render(<SavedPortfolio />, {
    wrapper: ({ children }) => <main tabIndex={-1}>{children}</main>,
  })
  await screen.findByRole('option', { name: /Ativo sintético/ })
  prepareDraft?.()
  const scroll = observePriceScroll(mounted)
  const request =
    delayed === 'snapshot' ? api.snapshotRequest : api.positionRequest
  const respond = request.getMockImplementation()!
  let release!: () => void
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  request.mockImplementationOnce(async (options) => {
    await gate
    return respond(options)
  })
  requestQuote(mounted, assetId)
  return { mounted, scroll, finish: () => act(async () => release()) }
}

function expectSameRetry(calls: [RequestInit][]) {
  expect(calls).toHaveLength(2)
  const [[first], [retry]] = calls
  const key = new Headers(first.headers).get('Idempotency-Key')
  expect(key).toBeTruthy()
  expect(new Headers(retry.headers).get('Idempotency-Key')).toBe(key)
  expect(retry.body).toBe(first.body)
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('PortfolioHoldings', () => {
  it('reveals the quote price immediately and realigns it once when the snapshot arrives', async () => {
    const { scroll, finish } = await startQuoteShortcut('snapshot')
    const price = await screen.findByLabelText('Preço da cotação (R$)')
    expect(price).toHaveFocus()
    expect(screen.getByText(/Atualizando valores por classe/)).toBeVisible()
    expect(scroll).toHaveBeenCalledExactlyOnceWith(quoteScroll)
    const focus = vi.spyOn(price, 'focus')
    change('Preço da cotação (R$)', '18,75')
    await finish()
    expect(screen.getByText(/Fotografia de Carteira de teste/)).toBeVisible()
    expect(price).toHaveFocus()
    expect(price).toHaveValue('18,75')
    expect(focus).not.toHaveBeenCalled()
    expect(scroll).toHaveBeenCalledTimes(2)
    expect(scroll).toHaveBeenLastCalledWith(quoteScroll)

    fireEvent.click(button('Atualizar fotografia'))
    await screen.findByText(/Fotografia de Carteira de teste/)
    expect(scroll).toHaveBeenCalledTimes(2)
    expect(focus).not.toHaveBeenCalled()
  })

  it('reveals the quote price only once when positions arrive after the snapshot', async () => {
    const { scroll, finish } = await startQuoteShortcut('positions')
    await screen.findByText(/Fotografia de Carteira de teste/)
    screen.getByRole('main').focus()
    expect(scroll).not.toHaveBeenCalled()
    expect(
      screen.queryByLabelText('Preço da cotação (R$)'),
    ).not.toBeInTheDocument()
    await finish()
    expect(await screen.findByLabelText('Preço da cotação (R$)')).toHaveFocus()
    expect(screen.getByLabelText('Ativo da cotação')).toHaveValue(assetId)
    expect(scroll).toHaveBeenCalledExactlyOnceWith(quoteScroll)
  })

  it('discards a delayed quote shortcut when a class edit has taken focus', async () => {
    const user = userEvent.setup()
    const { scroll, finish } = await startQuoteShortcut('positions', () => {
      fireEvent.click(button('Adicionar cotação manual'))
      change('Ativo da cotação', 'other-asset')
      change('Preço da cotação (R$)', '12,50')
      change('Data e hora da cotação com fuso', quotedAt)
    })
    await screen.findByText(/Fotografia de Carteira de teste/)
    const name = screen.getByLabelText<HTMLInputElement>('Nome da classe 1')
    name.focus()
    change('Nome da classe 1', 'Fundo A')
    name.setSelectionRange(5, 5)
    await finish()

    expect(name).toHaveFocus()
    expect(name.selectionStart).toBe(5)
    expect(name.selectionEnd).toBe(5)
    await user.keyboard('7')
    expect(name).toHaveValue('Fundo7 A')
    expect(scroll).not.toHaveBeenCalled()
    expect(
      screen.queryByLabelText('Preço da cotação (R$)'),
    ).not.toBeInTheDocument()

    name.blur()
    fireEvent.click(button('Recarregar posições'))
    await waitFor(() => expect(button('Recarregar posições')).toBeEnabled())
    expect(scroll).not.toHaveBeenCalled()
    fireEvent.click(button('Adicionar cotação manual'))
    expect(screen.getByLabelText('Ativo da cotação')).toHaveValue('other-asset')
    expect(screen.getByLabelText('Preço da cotação (R$)')).toHaveValue('12,50')
    expect(
      screen.getByLabelText('Data e hora da cotação com fuso'),
    ).toHaveValue(quotedAt)
  })

  it('discards a delayed quote shortcut when the wallet view is hidden', async () => {
    const { mounted, scroll, finish } = await startQuoteShortcut('positions')
    await screen.findByText(/Fotografia de Carteira de teste/)
    mounted.container.hidden = true
    await finish()
    mounted.container.hidden = false

    expect(scroll).not.toHaveBeenCalled()
    expect(
      screen.queryByLabelText('Preço da cotação (R$)'),
    ).not.toBeInTheDocument()
    fireEvent.click(button('Recarregar posições'))
    await waitFor(() => expect(button('Recarregar posições')).toBeEnabled())
    expect(scroll).not.toHaveBeenCalled()
    expect(
      screen.queryByLabelText('Preço da cotação (R$)'),
    ).not.toBeInTheDocument()
  })

  it.each([
    { status: 503, movedFocus: false, opens: true },
    { status: 503, movedFocus: true, opens: false },
    { status: 403, movedFocus: false, opens: false },
  ])(
    'resumes a delayed quote only after a recoverable positions failure with unchanged focus ($status, moved focus: $movedFocus)',
    async ({ status, movedFocus, opens }) => {
      const api = server()
      const mounted = render(<SavedPortfolio />)
      await screen.findByRole('option', { name: /Ativo sintético/ })
      const scroll = observePriceScroll(mounted)
      api.positionRequest.mockResolvedValueOnce(Response.json({}, { status }))
      requestQuote(mounted, assetId)
      expect(await screen.findByRole('alert')).toHaveTextContent('Posições.')
      expect(scroll).not.toHaveBeenCalled()

      const retry = button('Recarregar posições')
      if (movedFocus) retry.focus()
      fireEvent.click(retry)
      await waitFor(() => expect(retry).toBeEnabled())
      if (opens) {
        expect(
          await screen.findByLabelText('Preço da cotação (R$)'),
        ).toHaveFocus()
        expect(scroll).toHaveBeenCalledExactlyOnceWith(quoteScroll)
      } else {
        expect(
          screen.queryByLabelText('Preço da cotação (R$)'),
        ).not.toBeInTheDocument()
        expect(scroll).not.toHaveBeenCalled()
      }
    },
  )

  it.each(['tab', 'return', 'asset', 'close', 'reload', 'unmount'])(
    'leaves later navigation alone when the delayed quote snapshot arrives after %s',
    async (action) => {
      const { mounted, scroll, finish } = await startQuoteShortcut('snapshot')
      const price = await screen.findByLabelText('Preço da cotação (R$)')
      expect(price).toHaveFocus()
      if (action === 'tab' || action === 'return') {
        screen.getByLabelText('Data e hora da cotação com fuso').focus()
        if (action === 'return') price.focus()
      } else if (action === 'asset') {
        change('Ativo da cotação', 'other-asset')
      } else if (action === 'close') {
        fireEvent.click(button('Ocultar formulário de cotação'))
        fireEvent.click(button('Adicionar cotação manual'))
        screen.getByLabelText('Preço da cotação (R$)').focus()
      } else if (action === 'reload') {
        fireEvent.click(button('Recarregar posições'))
        await screen.findByText(/Fotografia de Carteira de teste/)
      } else {
        mounted.unmount()
      }
      const active = document.activeElement
      const focus = vi.spyOn(price, 'focus')
      await finish()
      expect(document.activeElement).toBe(active)
      expect(focus).not.toHaveBeenCalled()
      expect(scroll).toHaveBeenCalledExactlyOnceWith(quoteScroll)
    },
  )

  it('offers a focused quote update for each positive quoted asset but not a zero position', async () => {
    const api = server([
      {
        ...position,
        assetId: 'asset-one',
        name: 'Ativo igual',
        code: null,
        allocationClassId: 'class-a',
        allocationClassName: 'Classe A',
        latestQuote: { ...quote, assetId: 'asset-one' },
        marketValue: '50.62',
        unrealizedResult: '-32.38',
      },
      {
        ...position,
        assetId: 'asset-two',
        name: 'Ativo igual',
        code: null,
        allocationClassId: 'class-a',
        allocationClassName: 'Classe A',
        latestQuote: { ...quote, assetId: 'asset-two' },
        marketValue: '50.62',
        unrealizedResult: '-32.38',
      },
      {
        ...emptyPosition,
        assetId: 'asset-zero',
        name: 'Zerado',
        allocationClassId: 'class-a',
        allocationClassName: 'Classe A',
        latestQuote: { ...quote, assetId: 'asset-zero' },
        marketValue: '0.00',
      },
    ])
    api.snapshotRequest.mockResolvedValueOnce(
      Response.json({
        ...roundedSnapshot,
        classes: [
          {
            ...roundedSnapshot.classes[0]!,
            positions: [
              ...roundedSnapshot.classes[0]!.positions.map((item) => ({
                ...item,
                name: 'Ativo igual',
              })),
              {
                ...roundedSnapshot.classes[0]!.positions[0]!,
                assetId: 'asset-zero',
                name: 'Zerado',
                quantity: '0',
                marketValue: '0.00',
                unrealizedResult: '0.00',
              },
            ],
          },
          roundedSnapshot.classes[1]!,
        ],
      }),
    )
    const mounted = render(<SavedPortfolio />)
    const scroll = observePriceScroll(mounted)
    const overview = await screen.findByRole('region', {
      name: 'Valor por classe',
    })
    const firstUpdate = await within(overview).findByRole('button', {
      name: 'Atualizar cotação de Ativo igual · Classe A · Referência asset-one',
    })
    await waitFor(() => expect(firstUpdate).toBeEnabled())
    fireEvent.click(firstUpdate)
    expect(screen.getByLabelText('Ativo da cotação')).toHaveValue('asset-one')
    const price = screen.getByLabelText('Preço da cotação (R$)')
    expect(price).toHaveFocus()
    expect(scroll).toHaveBeenCalledExactlyOnceWith(quoteScroll)
    const focus = vi.spyOn(price, 'focus')
    change('Preço da cotação (R$)', '15,50')
    firstUpdate.focus()
    fireEvent.click(firstUpdate)
    expect(price).toHaveFocus()
    expect(price).toHaveValue('15,50')
    expect(focus).toHaveBeenCalledExactlyOnceWith({ preventScroll: true })
    expect(scroll).toHaveBeenCalledTimes(2)
    fireEvent.click(
      within(overview).getByRole('button', {
        name: 'Atualizar cotação de Ativo igual · Classe A · Referência asset-two',
      }),
    )
    expect(screen.getByLabelText('Ativo da cotação')).toHaveValue('asset-two')
    expect(screen.getByLabelText('Preço da cotação (R$)')).toHaveFocus()
    expect(scroll).toHaveBeenCalledTimes(3)
    expect(scroll).toHaveBeenLastCalledWith(quoteScroll)
    expect(
      within(overview).queryByRole('button', {
        name: 'Atualizar cotação de Zerado',
      }),
    ).not.toBeInTheDocument()
  })

  it('compares fractional allocations in display order using saved targets even while editing', async () => {
    const api = server([])
    const [first, second] = roundedSnapshot.classes
    api.snapshotRequest.mockResolvedValueOnce(
      Response.json({
        ...roundedSnapshot,
        totalAmount: '0.03',
        totalUnrealizedResult: '-1.97',
        classes: [
          {
            ...second,
            currentAmount: '0.01',
            unrealizedResult: '0.01',
            targetPercentage: '39.8766',
            currentPercentage: '33.3333',
            deviationPercentagePoints: '-6.5433',
            positions: [
              {
                ...first!.positions[0]!,
                name: 'Ativo C',
                assetId: 'asset-three',
                unrealizedResult: '0.01',
              },
            ],
          },
          {
            ...first,
            targetPercentage: '60.1234',
            currentPercentage: '66.6667',
            deviationPercentagePoints: '6.5433',
          },
        ],
      }),
    )
    render(<SavedPortfolio />)
    const overview = await screen.findByRole('region', {
      name: 'Valor por classe',
    })
    await within(overview).findByText('Ativo C')
    change('Meta da classe 1', '55')
    change('Meta da classe 2', '45')
    const charts = within(overview).getAllByRole('figure')
    expect(charts).toHaveLength(2)
    expect(charts[0]).toHaveAccessibleName('Alocação de Classe A')
    expect(charts[0]).toHaveTextContent('Participação atual: 66,6667%')
    expect(charts[0]).toHaveTextContent('Meta: 60,1234%')
    expect(charts[0]).toHaveTextContent('Desvio da meta: +6,5433 p.p.')
    expectAllocationBar(charts[0]!, '66.6667%', '60.1234%')
    expect(charts[1]).toHaveAccessibleName('Alocação de Classe B')
    expect(charts[1]).toHaveTextContent('Participação atual: 33,3333%')
    expect(charts[1]).toHaveTextContent('Meta: 39,8766%')
    expect(charts[1]).toHaveTextContent('Desvio da meta: -6,5433 p.p.')
    expectAllocationBar(charts[1]!, '33.3333%', '39.8766%')
    expect(api.snapshotRequest).toHaveBeenCalledOnce()
  })

  it('keeps the end markers and a zero share when the portfolio total is positive', async () => {
    const api = server([])
    api.snapshotRequest.mockResolvedValueOnce(
      Response.json({
        ...roundedSnapshot,
        classes: roundedSnapshot.classes.map((item) => ({
          ...item,
          targetPercentage: item.currentPercentage,
          deviationPercentagePoints: '0.0000',
        })),
      }),
    )
    render(<SavedPortfolio />)
    const full = await screen.findByRole('figure', {
      name: 'Alocação de Classe A',
    })
    const empty = screen.getByRole('figure', { name: 'Alocação de Classe B' })
    expectAllocationBar(full, '100%', '100%')
    expectAllocationBar(empty, '0%', '0%')
    expect(empty).toHaveTextContent('Desvio da meta: 0,0000 p.p.')
  })

  it('links directly to the overview and the forms that follow it', async () => {
    server()
    render(<SavedPortfolio />)
    const shortcuts = await screen.findByRole('navigation', {
      name: 'Atalhos da carteira',
    })
    const overview = screen.getByRole('region', { name: 'Valor por classe' })
    expect(shortcuts).toAppearBefore(screen.getByLabelText('Nome da classe 1'))
    expect(overview).toAppearBefore(screen.getByLabelText('Nome do ativo'))
    expect(overview).toAppearBefore(
      screen.getByLabelText('Tipo de movimentação'),
    )
    for (const [link, title] of [
      ['Alocação', 'Valor por classe'],
      ['Ativos', 'Cadastrar ativo'],
      ['Movimentações', 'Registrar compra'],
      ['Posições', 'Posições'],
    ] as const) {
      const heading = screen.getByRole('heading', { name: title })
      expect(heading).toHaveAttribute('tabindex', '-1')
      expect(
        within(shortcuts).getByRole('link', { name: link }),
      ).toHaveAttribute('href', `#${heading.id}`)
    }
    const quotes = within(shortcuts).getByRole('link', { name: 'Cotações' })
    expect(
      document.querySelector(quotes.getAttribute('href')!),
    ).toContainElement(button('Adicionar cotação manual'))
  })

  it('shows the server rounded class subtotal, overall total and an empty class', async () => {
    const api = server([])
    api.snapshotRequest.mockResolvedValueOnce(Response.json(roundedSnapshot))
    render(<SavedPortfolio />)
    const overview = await screen.findByRole('region', {
      name: 'Valor por classe',
    })
    await within(overview).findByText('Ativo A')
    expect(overview).toHaveTextContent('Participação atual')
    expect(overview).toHaveTextContent('Meta salva')
    expect(overview).toHaveTextContent('0% a 100%')
    expect(
      within(overview).getByText(/Valor de mercado das posições:/),
    ).toHaveTextContent('R$ 0,02')
    expect(
      within(overview).getByText(
        /Resultado não realizado estimado das posições:/,
      ),
    ).toHaveTextContent('R$ -1,98')
    expect(overview).toHaveTextContent('Não representa resultado fiscal')
    const firstClass = within(overview)
      .getByRole('heading', { name: 'Classe A' })
      .closest('li')!
    expect(firstClass).toHaveTextContent('Meta: 60,0000%')
    expect(firstClass).toHaveTextContent('Participação atual: 100,0000%')
    expect(firstClass).toHaveTextContent('Desvio da meta: +40,0000 p.p.')
    expect(firstClass).toHaveTextContent('Valor da classe: R$ 0,02')
    expect(firstClass).toHaveTextContent(
      'Resultado não realizado estimado: R$ -1,98',
    )
    expect(firstClass).toHaveTextContent('Ativo A')
    expect(firstClass).toHaveTextContent('Ativo B')
    expect(within(firstClass).getAllByText('R$ 0,01')).toHaveLength(2)
    expect(firstClass).toHaveTextContent('Fonte: MANUAL')
    expect(firstClass).toHaveTextContent('Possível defasagem')
    const emptyClass = within(overview)
      .getByRole('heading', { name: 'Classe B' })
      .closest('li')!
    expect(emptyClass).toHaveTextContent('R$ 0,00')
    expect(emptyClass).toHaveTextContent(
      'Resultado não realizado estimado: R$ 0,00',
    )
    expect(emptyClass).toHaveTextContent('Participação atual: 0,0000%')
    expect(emptyClass).toHaveTextContent('Desvio da meta: -40,0000 p.p.')
    expect(emptyClass).toHaveTextContent('Nenhuma posição nesta classe')
  })

  it('marks the class and total incomplete when a positive position has no quote', async () => {
    const api = server([])
    api.snapshotRequest.mockResolvedValueOnce(
      Response.json({
        ...roundedSnapshot,
        totalAmount: null,
        totalUnrealizedResult: null,
        classes: [
          {
            ...roundedSnapshot.classes[0]!,
            currentAmount: null,
            unrealizedResult: null,
            currentPercentage: null,
            deviationPercentagePoints: null,
            complete: false,
            positions: [
              {
                ...roundedSnapshot.classes[0]!.positions[0]!,
                marketValue: null,
                unrealizedResult: null,
                missingQuote: true,
                quotedAt: null,
                source: null,
              },
            ],
          },
          {
            ...roundedSnapshot.classes[1]!,
            currentPercentage: null,
            deviationPercentagePoints: null,
          },
        ],
      }),
    )
    render(<SavedPortfolio />)
    const overview = await screen.findByRole('region', {
      name: 'Valor por classe',
    })
    await within(overview).findByText('Sem cotação para esta posição')
    expect(within(overview).getAllByText('Avaliação incompleta')).toHaveLength(
      4,
    )
    expect(overview).toHaveTextContent('Sem cotação para esta posição')
    expect(
      within(overview).getByText(
        /Resultado não realizado estimado das posições:/,
      ),
    ).toHaveTextContent('Avaliação incompleta')
    expect(overview).toHaveTextContent(
      'Resultado não realizado estimado: Avaliação incompleta',
    )
    expect(overview).toHaveTextContent('Lance uma cotação para Ativo A')
    expect(overview).toHaveTextContent('Classe B')
    expect(overview).toHaveTextContent('R$ 0,00')
    expect(overview).toHaveTextContent('Participação atual: Indisponível')
    expect(overview).toHaveTextContent('Meta: 60,0000%')
    expect(overview).toHaveTextContent('Meta: 40,0000%')
    expect(overview).toHaveTextContent(
      /comparação indisponível.*faltam cotações/i,
    )
    expect(within(overview).queryByRole('figure')).not.toBeInTheDocument()
  })

  it('opens the existing quote form for a missing position and refreshes its class value', async () => {
    const api = server([position])
    const missingPosition = {
      ...roundedSnapshot.classes[0]!.positions[0]!,
      assetId,
      name: position.name,
      marketValue: null,
      unrealizedResult: null,
      missingQuote: true,
      quotedAt: null,
      source: null,
    }
    api.snapshotRequest.mockResolvedValueOnce(
      Response.json({
        ...roundedSnapshot,
        totalAmount: null,
        totalUnrealizedResult: null,
        classes: [
          {
            ...roundedSnapshot.classes[0]!,
            currentAmount: null,
            unrealizedResult: null,
            currentPercentage: null,
            deviationPercentagePoints: null,
            complete: false,
            positions: [missingPosition],
          },
          {
            ...roundedSnapshot.classes[1]!,
            currentPercentage: null,
            deviationPercentagePoints: null,
          },
        ],
      }),
    )
    api.snapshotRequest.mockResolvedValueOnce(
      Response.json({
        ...roundedSnapshot,
        totalAmount: '50.62',
        totalUnrealizedResult: '-32.38',
        classes: [
          {
            ...roundedSnapshot.classes[0]!,
            currentAmount: '50.62',
            unrealizedResult: '-32.38',
            currentPercentage: '100.0000',
            deviationPercentagePoints: '40.0000',
            positions: [
              {
                ...missingPosition,
                marketValue: '50.62',
                unrealizedResult: '-32.38',
                missingQuote: false,
                quotedAt: quote.quotedAt,
                source: 'MANUAL',
              },
            ],
          },
          roundedSnapshot.classes[1]!,
        ],
      }),
    )
    render(<SavedPortfolio />)
    const overview = await screen.findByRole('region', {
      name: 'Valor por classe',
    })
    fireEvent.click(
      await screen.findByRole('button', {
        name: 'Ver cotações de Ativo sintético · EXEMPLO · Classe B',
      }),
    )
    expect(
      await screen.findByText('Nenhuma cotação registrada para este ativo.'),
    ).toBeVisible()
    fireEvent.click(
      await within(overview).findByRole('button', {
        name: /^Lançar cotação para Ativo sintético/,
      }),
    )
    expect(screen.getByLabelText('Ativo da cotação')).toHaveValue(assetId)
    const price = screen.getByLabelText('Preço da cotação (R$)')
    expect(price).toHaveFocus()
    change('Preço da cotação (R$)', '10,12345678')
    change('Data e hora da cotação com fuso', quotedAt)
    fireEvent.click(button('Registrar cotação'))
    expect(await screen.findByText('Cotação registrada.')).toBeVisible()
    await waitFor(() => expect(api.snapshotRequest).toHaveBeenCalledTimes(2))
    await waitFor(() =>
      expect(overview).toHaveTextContent('Valor da classe: R$ 50,62'),
    )
    expect(overview).not.toHaveTextContent('Avaliação incompleta')
    expect(
      within(overview).getByRole('figure', { name: 'Alocação de Classe A' }),
    ).toHaveTextContent('100,0000%')
    expect(api.quoteRequest).toHaveBeenCalledOnce()
    fireEvent.click(
      screen.getByRole('button', {
        name: 'Ver cotações de Ativo sintético · EXEMPLO · Classe B',
      }),
    )
    expect(await screen.findByText(/Fonte: manual · Referência/)).toBeVisible()
    expect(api.quoteHistoryRequest).toHaveBeenCalledTimes(2)
  })

  it('records a new quote from the shortcut and keeps the earlier quote in history', async () => {
    const quotedHolding = {
      ...position,
      latestQuote: quote,
      marketValue: '50.62',
      unrealizedResult: '-32.38',
    }
    const api = server([quotedHolding])
    const snapshotPosition = {
      ...roundedSnapshot.classes[0]!.positions[0]!,
      assetId,
      name: position.name,
      code: position.code,
      quantity: position.quantity,
      marketValue: '50.62',
      unrealizedResult: '-32.38',
      quotedAt: quote.quotedAt,
    }
    const firstClass = {
      ...roundedSnapshot.classes[0]!,
      currentAmount: '50.62',
      unrealizedResult: '-32.38',
      positions: [snapshotPosition],
    }
    const firstSnapshot = {
      ...roundedSnapshot,
      totalAmount: '50.62',
      totalUnrealizedResult: '-32.38',
      classes: [firstClass, roundedSnapshot.classes[1]!],
    }
    const nextQuote = {
      ...quote,
      id: 'next-quote',
      unitPrice: '12.00000000',
      quotedAt: '2026-11-11T18:00:00Z',
      receivedAt: '2026-11-11T18:01:00Z',
    }
    api.snapshotRequest.mockResolvedValueOnce(Response.json(firstSnapshot))
    api.snapshotRequest.mockResolvedValueOnce(
      Response.json({
        ...firstSnapshot,
        totalAmount: '60.00',
        totalUnrealizedResult: '-23.00',
        classes: [
          {
            ...firstClass,
            currentAmount: '60.00',
            unrealizedResult: '-23.00',
            positions: [
              {
                ...snapshotPosition,
                marketValue: '60.00',
                unrealizedResult: '-23.00',
                quotedAt: nextQuote.quotedAt,
              },
            ],
          },
          roundedSnapshot.classes[1]!,
        ],
      }),
    )
    api.quoteRequest.mockImplementationOnce(async () => {
      api.setPositions([
        {
          ...quotedHolding,
          latestQuote: nextQuote,
          marketValue: '60.00',
          unrealizedResult: '-23.00',
        },
      ])
      return Response.json(nextQuote, { status: 201 })
    })
    api.quoteHistoryRequest
      .mockResolvedValueOnce(
        Response.json({ quotes: [quote], page: 0, size: 20, hasMore: false }),
      )
      .mockResolvedValueOnce(
        Response.json({
          quotes: [nextQuote, quote],
          page: 0,
          size: 20,
          hasMore: false,
        }),
      )

    render(<SavedPortfolio />)
    const overview = await screen.findByRole('region', {
      name: 'Valor por classe',
    })
    const historyName = 'Ver cotações de Ativo sintético · EXEMPLO · Classe B'
    fireEvent.click(await screen.findByRole('button', { name: historyName }))
    expect(await screen.findByText('R$ 10,12345678')).toBeVisible()

    const update = await within(overview).findByRole('button', {
      name: /^Atualizar cotação de Ativo sintético/,
    })
    await waitFor(() => expect(update).toBeEnabled())
    fireEvent.click(update)
    expect(screen.getByLabelText('Ativo da cotação')).toHaveValue(assetId)
    expect(screen.getByLabelText('Preço da cotação (R$)')).toHaveFocus()
    change('Preço da cotação (R$)', '12')
    change('Data e hora da cotação com fuso', '2026-11-11T15:00:00-03:00')
    fireEvent.click(button('Registrar cotação'))

    expect(await screen.findByText('Cotação registrada.')).toBeVisible()
    await waitFor(() =>
      expect(overview).toHaveTextContent('Valor da classe: R$ 60,00'),
    )
    expect(overview).toHaveTextContent(
      'Resultado não realizado estimado das posições: R$ -23,00',
    )
    expect(api.quoteRequest).toHaveBeenCalledOnce()
    expect(api.quoteRequest.mock.calls[0]?.[0].body).toBe(
      JSON.stringify({
        unitPrice: '12',
        quotedAt: '2026-11-11T15:00:00-03:00',
      }),
    )
    const history = screen.getByRole('button', { name: historyName })
    fireEvent.click(history)
    const historyPanel = history.parentElement!
    expect(
      await within(historyPanel).findByText('R$ 12,00000000'),
    ).toBeVisible()
    expect(within(historyPanel).getByText('R$ 10,12345678')).toBeVisible()
  })

  function serverWithMissingQuote() {
    const api = server([position])
    api.snapshotRequest.mockImplementation(async () =>
      Response.json({
        ...roundedSnapshot,
        totalAmount: null,
        totalUnrealizedResult: null,
        classes: [
          {
            ...roundedSnapshot.classes[0]!,
            currentAmount: null,
            unrealizedResult: null,
            currentPercentage: null,
            deviationPercentagePoints: null,
            complete: false,
            positions: [
              {
                ...roundedSnapshot.classes[0]!.positions[0]!,
                assetId,
                name: position.name,
                marketValue: null,
                unrealizedResult: null,
                missingQuote: true,
                quotedAt: null,
                source: null,
              },
            ],
          },
          {
            ...roundedSnapshot.classes[1]!,
            currentPercentage: null,
            deviationPercentagePoints: null,
          },
        ],
      }),
    )
    return api
  }

  it('waits for a selectable position before offering the quote shortcut', async () => {
    const api = serverWithMissingQuote()
    let finishPositions!: (response: Response) => void
    api.positionRequest.mockImplementationOnce(
      () =>
        new Promise<Response>((resolve) => {
          finishPositions = resolve
        }),
    )
    render(<SavedPortfolio />)
    const shortcut = await screen.findByRole('button', {
      name: /^Lançar cotação para Ativo sintético/,
    })
    expect(shortcut).toBeDisabled()
    expect(
      screen.queryByLabelText('Preço da cotação (R$)'),
    ).not.toBeInTheDocument()
    await act(async () => finishPositions(Response.json({}, { status: 503 })))
    expect(shortcut).toBeDisabled()
    fireEvent.click(button('Recarregar posições'))
    await waitFor(() =>
      expect(
        screen.getByRole('button', {
          name: /^Lançar cotação para Ativo sintético/,
        }),
      ).toBeEnabled(),
    )
    fireEvent.click(
      screen.getByRole('button', {
        name: /^Lançar cotação para Ativo sintético/,
      }),
    )
    expect(screen.getByLabelText('Ativo da cotação')).toHaveValue(assetId)
    expect(screen.getByLabelText('Preço da cotação (R$)')).toHaveFocus()
  })

  it.each(['panel', 'simulator'])(
    'keeps the numeric warning when the %s reopens the same quote',
    async (source) => {
      const api = serverWithMissingQuote()
      api.quoteRequest.mockResolvedValueOnce(invalidField('unitPrice'))
      const mounted = render(<SavedPortfolio />)
      await screen.findByRole('option', { name: /Ativo sintético/ })
      fireEvent.click(button('Adicionar cotação manual'))
      change('Ativo da cotação', assetId)
      change('Preço da cotação (R$)', '2,123456789')
      change('Data e hora da cotação com fuso', quotedAt)
      fireEvent.click(button('Registrar cotação'))
      await screen.findByText(/até 8 casas decimais/)
      fireEvent.click(button('Ocultar formulário de cotação'))

      if (source === 'panel') {
        fireEvent.click(
          screen.getByRole('button', {
            name: /^Lançar cotação para Ativo sintético/,
          }),
        )
      } else {
        requestQuote(mounted, assetId)
      }
      const price = await screen.findByLabelText('Preço da cotação (R$)')
      await waitFor(() => expect(price).toHaveFocus())
      expect(price).toHaveValue('2,123456789')
      expect(
        screen.getByRole('form', { name: 'Cotação manual' }),
      ).toHaveTextContent(/até 8 casas decimais/)
      expect(api.quoteRequest).toHaveBeenCalledOnce()
      change('Preço da cotação (R$)', '2,12')
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    },
  )

  it('replaces the old class photograph when refreshed', async () => {
    const api = server([])
    api.snapshotRequest.mockResolvedValueOnce(Response.json(roundedSnapshot))
    let finishRefresh!: (response: Response) => void
    api.snapshotRequest.mockImplementationOnce(
      () =>
        new Promise<Response>((resolve) => {
          finishRefresh = resolve
        }),
    )
    render(<SavedPortfolio />)
    const overview = await screen.findByRole('region', {
      name: 'Valor por classe',
    })
    await within(overview).findByText('Ativo A')
    expect(within(overview).getAllByRole('figure')).toHaveLength(2)
    fireEvent.click(
      within(overview).getByRole('button', { name: 'Atualizar fotografia' }),
    )
    expect(overview).not.toHaveTextContent('Ativo A')
    expect(overview).toHaveTextContent('Atualizando valores por classe')
    expect(within(overview).queryByRole('figure')).not.toBeInTheDocument()
    await act(async () =>
      finishRefresh(
        Response.json({
          ...roundedSnapshot,
          totalAmount: '0.00',
          totalUnrealizedResult: '0.00',
          classes: roundedSnapshot.classes.map((item) => ({
            ...item,
            currentAmount: '0.00',
            unrealizedResult: '0.00',
            currentPercentage: null,
            deviationPercentagePoints: null,
            positions: [],
          })),
        }),
      ),
    )
    expect(overview).toHaveTextContent('R$ 0,00')
    expect(
      within(overview).getByText(
        /Resultado não realizado estimado das posições:/,
      ),
    ).toHaveTextContent('R$ 0,00')
    expect(overview).toHaveTextContent('Participação atual: Indisponível')
    expect(overview).toHaveTextContent('Meta: 60,0000%')
    expect(overview).toHaveTextContent(/comparação indisponível.*total.*zero/i)
    expect(within(overview).queryByRole('figure')).not.toBeInTheDocument()
    expect(overview).not.toHaveTextContent('Ativo A')
  })

  it('clears the comparison on refresh failure and uses the new photograph on retry', async () => {
    const api = server([])
    api.snapshotRequest
      .mockResolvedValueOnce(Response.json(roundedSnapshot))
      .mockResolvedValueOnce(Response.json({}, { status: 503 }))
    render(<SavedPortfolio />)
    const overview = await screen.findByRole('region', {
      name: 'Valor por classe',
    })
    await within(overview).findByText('Ativo A')
    expect(within(overview).getAllByRole('figure')).toHaveLength(2)
    fireEvent.click(button('Atualizar fotografia'))
    expect(await within(overview).findByRole('alert')).toBeVisible()
    expect(within(overview).queryByRole('figure')).not.toBeInTheDocument()
    expect(overview).not.toHaveTextContent('R$ 0,02')
    fireEvent.click(button('Atualizar fotografia'))
    await within(overview).findByText(/total.*zero/i)
    expect(overview).toHaveTextContent('Meta: 60,0000%')
    expect(overview).not.toHaveTextContent('Ativo A')
    expect(within(overview).queryByRole('figure')).not.toBeInTheDocument()
  })

  it('shows the saved estimate after refreshing and remounting', async () => {
    const api = server()
    const mounted = render(<SavedPortfolio />)
    expect(
      (await screen.findAllByText('Indisponível sem cotação')).length,
    ).toBe(2)
    fireEvent.click(button('Adicionar cotação manual'))
    change('Ativo da cotação', assetId)
    change('Preço da cotação (R$)', '10,12345678')
    change('Data e hora da cotação com fuso', quotedAt)
    fireEvent.click(button('Registrar cotação'))
    expect(await screen.findByText('R$ 50,62')).toBeVisible()
    expect(screen.getByText(/Fonte: manual/i)).toBeVisible()
    expect(screen.getByText('10/11/2026 18:00:00 UTC')).toHaveAttribute(
      'datetime',
      '2026-11-10T18:00:00Z',
    )
    expect(screen.getByText(/possível defasagem/i)).toBeVisible()
    expect(api.quoteRequest.mock.calls[0]?.[0].body).toBe(
      JSON.stringify({ unitPrice: '10.12345678', quotedAt }),
    )
    mounted.unmount()
    render(<SavedPortfolio />)
    expect(await screen.findByText('R$ 50,62')).toBeVisible()
  })

  it('restores both numeric warnings with their drafts and clears each form independently', async () => {
    const other = { ...position, assetId: 'other-asset', name: 'Outro ativo' }
    const api = server([position, other])
    api.purchaseRequest
      .mockResolvedValueOnce(invalidField('fee'))
      .mockResolvedValueOnce(Response.json(purchase, { status: 201 }))
    api.quoteRequest.mockResolvedValueOnce(invalidField('unitPrice'))
    const mounted = render(<SavedPortfolio />)
    await fillPurchase()
    change('Taxa (R$)', '0,001')
    fireEvent.click(button('Registrar compra'))
    await screen.findByText(/até 2 casas decimais/)
    fireEvent.click(button('Adicionar cotação manual'))
    change('Ativo da cotação', assetId)
    change('Preço da cotação (R$)', '2,123456789')
    change('Data e hora da cotação com fuso', quotedAt)
    fireEvent.click(button('Registrar cotação'))
    await screen.findByText(/até 8 casas decimais/)
    expect(
      screen.queryByText(/Detalhe interno fictício/),
    ).not.toBeInTheDocument()

    await revisitWallet(mounted)
    expect(screen.getByLabelText('Taxa (R$)')).toHaveValue('0,001')
    expect(screen.getByLabelText('Preço da cotação (R$)')).toHaveValue(
      '2,123456789',
    )
    expect(
      screen.getByRole('form', { name: 'Registrar compra' }),
    ).toHaveTextContent(/até 2 casas decimais/)
    expect(
      screen.getByRole('form', { name: 'Cotação manual' }),
    ).toHaveTextContent(/até 8 casas decimais/)
    expect(screen.getAllByRole('alert')).toHaveLength(2)
    expect(
      screen.queryByText(/Detalhe interno fictício/),
    ).not.toBeInTheDocument()
    expect(api.purchaseRequest).toHaveBeenCalledOnce()
    expect(api.quoteRequest).toHaveBeenCalledOnce()

    change('Taxa (R$)', '2,00')
    expect(screen.getByRole('alert')).toHaveTextContent(/até 8 casas decimais/)
    fireEvent.click(button('Registrar compra'))
    await screen.findByText(/Compra registrada/)
    expect(
      JSON.parse(String(api.purchaseRequest.mock.calls[1]![0].body)),
    ).toEqual({
      tradeDate,
      quantity: '3',
      unitPrice: '20.00',
      fee: '2.00',
    })
    await revisitWallet(mounted)
    expect(screen.queryByText(/Compra registrada/)).not.toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent(/até 8 casas decimais/)
    change('Ativo da cotação', other.assetId)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    await revisitWallet(mounted)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it.each([
    ['quantity', 'Quantidade', '1,12345678901', /até 10 casas decimais/],
    ['unitPrice', 'Preço unitário (R$)', '2,123456789', /até 8 casas decimais/],
    [
      'grossCost',
      'Preço unitário (R$)',
      '400000000',
      /valor da movimentação com taxa/,
    ],
  ] as const)(
    'keeps the numeric warning for a sale rejected on %s until a selection changes',
    async (field, label, value, message) => {
      const other = { ...position, assetId: 'other-asset', name: 'Outro ativo' }
      const api = server([position, other])
      api.saleRequest.mockResolvedValueOnce(invalidField(field))
      const mounted = render(<SavedPortfolio />)
      await fillPurchase()
      change('Tipo de movimentação', 'sale')
      change(label, value)
      fireEvent.click(button('Registrar venda'))
      await screen.findByText(message)

      await revisitWallet(mounted)
      expect(screen.getByLabelText(label)).toHaveValue(value)
      expect(screen.getByRole('alert')).toHaveTextContent(message)
      if (field === 'unitPrice') change('Ativo da venda', other.assetId)
      else change('Tipo de movimentação', 'purchase')
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      expect(api.saleRequest).toHaveBeenCalledOnce()
    },
  )

  it('does not show a numeric warning for a missing asset or restore an unrelated quote field', async () => {
    const api = server()
    api.purchaseRequest.mockResolvedValueOnce(invalidField('quantity'))
    api.quoteRequest.mockResolvedValueOnce(invalidField('fee'))
    const mounted = render(<SavedPortfolio />)
    await fillPurchase()
    change('Quantidade', '1,12345678901')
    fireEvent.click(button('Registrar compra'))
    await screen.findByText(/até 10 casas decimais/)
    fireEvent.click(button('Adicionar cotação manual'))
    change('Ativo da cotação', assetId)
    change('Preço da cotação (R$)', '15,50')
    change('Data e hora da cotação com fuso', quotedAt)
    fireEvent.click(button('Registrar cotação'))
    await screen.findByText(/até 2 casas decimais/)
    await revisitWallet(mounted)
    expect(screen.getByRole('alert')).toHaveTextContent(/até 10 casas decimais/)
    api.setPositions([{ ...position, assetId: 'other-asset' }])
    await revisitWallet(mounted)
    expect(screen.getByLabelText('Ativo da compra')).toHaveValue('')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('clears a numeric warning on retry without changing the quote key or retaining network errors', async () => {
    const api = server()
    api.quoteRequest
      .mockResolvedValueOnce(invalidField('unitPrice'))
      .mockRejectedValueOnce(new TypeError('resposta perdida'))
    const mounted = render(<SavedPortfolio />)
    await screen.findByRole('option', { name: /Ativo sintético/ })
    fireEvent.click(button('Adicionar cotação manual'))
    change('Ativo da cotação', assetId)
    change('Preço da cotação (R$)', '2,123456789')
    change('Data e hora da cotação com fuso', quotedAt)
    fireEvent.click(button('Registrar cotação'))
    await screen.findByText(/até 8 casas decimais/)
    await revisitWallet(mounted)
    expect(screen.getByRole('alert')).toHaveTextContent(/até 8 casas decimais/)
    fireEvent.click(button('Registrar cotação'))
    expect(screen.queryByText(/até 8 casas decimais/)).not.toBeInTheDocument()
    await screen.findByText(/Não foi possível confirmar a cotação/)
    expectSameRetry(api.quoteRequest.mock.calls)
    await revisitWallet(mounted)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(button('Tentar registrar cotação novamente')).toBeEnabled()
    expect(screen.getByLabelText('Preço da cotação (R$)')).toBeDisabled()
  })

  it.each([
    ['availableQuantity', 400, /ultrapassa a quantidade disponível/],
    ['tradeDate', 400, /data da movimentação/],
    ['unknown', 400, /Confira os dados informados/],
    ['idempotency-conflict', 409, /tentativa já foi usada/],
    ['forbidden', 403, /autorizar esta operação/],
  ] as const)(
    'does not restore the transient sale warning for %s',
    async (reason, status, message) => {
      const api = server()
      api.saleRequest.mockResolvedValueOnce(
        status === 400
          ? invalidField(reason)
          : Response.json({ code: reason }, { status }),
      )
      const mounted = render(<SavedPortfolio />)
      await fillPurchase()
      change('Tipo de movimentação', 'sale')
      fireEvent.click(button('Registrar venda'))
      await screen.findByText(message)
      await revisitWallet(mounted)
      expect(screen.getByLabelText('Ativo da venda')).toHaveValue(assetId)
      expect(screen.getByLabelText('Quantidade')).toHaveValue('3')
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    },
  )

  it('keeps existing estimates readable after the server rejects a quote that normalizes outside the UTC range', async () => {
    const api = server([
      {
        ...position,
        latestQuote: { ...quote, quotedAt: '0000-01-01T00:00:00Z' },
        marketValue: '50.62',
      },
    ])
    api.quoteRequest.mockResolvedValueOnce(
      Response.json(
        { code: 'invalid-holdings-request', field: 'quotedAt' },
        { status: 400 },
      ),
    )
    const mounted = render(<SavedPortfolio />)
    expect(await screen.findByText('R$ 50,62')).toBeVisible()
    expect(screen.getByText('01/01/0000 00:00:00 UTC')).toBeVisible()
    fireEvent.click(button('Adicionar cotação manual'))
    change('Ativo da cotação', assetId)
    change('Preço da cotação (R$)', '10')
    change('Data e hora da cotação com fuso', '0000-01-01T00:00:00+01:00')
    fireEvent.click(button('Registrar cotação'))
    expect(
      await screen.findByText(/data e hora com fuso horário/i),
    ).toBeVisible()
    expect(screen.getByText('R$ 50,62')).toBeVisible()
    expect(
      screen.getByLabelText('Data e hora da cotação com fuso'),
    ).toBeEnabled()
    await revisitWallet(mounted)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('requires a new price and reference when the manual quote selector changes assets', async () => {
    const other = { ...position, assetId: 'other-asset', name: 'Outro ativo' }
    const api = server([other, position])
    render(<SavedPortfolio />)
    await fillPurchase()
    fireEvent.click(button('Adicionar cotação manual'))
    const selector = screen.getByLabelText('Ativo da cotação')
    change('Ativo da cotação', other.assetId)
    change('Preço da cotação (R$)', '99,50')
    change('Data e hora da cotação com fuso', '2026-11-09T12:00:00Z')
    expect(button('Registrar cotação')).toBeEnabled()

    selector.focus()
    change('Ativo da cotação', assetId)
    expect(selector).toHaveFocus()
    expect(selector).toHaveValue(assetId)
    expect(screen.getByLabelText('Preço da cotação (R$)')).toHaveValue('')
    expect(
      screen.getByLabelText('Data e hora da cotação com fuso'),
    ).toHaveValue('')
    expect(button('Registrar cotação')).toBeDisabled()
    fireEvent.submit(screen.getByRole('form', { name: 'Cotação manual' }))
    expect(api.quoteRequest).not.toHaveBeenCalled()
    expect(screen.getByLabelText('Quantidade')).toHaveValue('3')

    change('Preço da cotação (R$)', '10,12345678')
    expect(button('Registrar cotação')).toBeDisabled()
    change('Data e hora da cotação com fuso', quotedAt)
    fireEvent.click(button('Registrar cotação'))
    expect(await screen.findByText('Cotação registrada.')).toBeVisible()
    expect(api.quoteRequest).toHaveBeenCalledOnce()
    expect(JSON.parse(String(api.quoteRequest.mock.calls[0]![0].body))).toEqual(
      {
        unitPrice: '10.12345678',
        quotedAt,
      },
    )
  })

  it('keeps unassigned quote fields on first selection and when reopening the same asset', async () => {
    server()
    const mounted = render(<SavedPortfolio />)
    await screen.findByRole('option', { name: /Ativo sintético/ })
    fireEvent.click(button('Adicionar cotação manual'))
    change('Preço da cotação (R$)', '10,50')
    change('Data e hora da cotação com fuso', quotedAt)
    change('Ativo da cotação', assetId)
    expect(button('Registrar cotação')).toBeEnabled()

    requestQuote(mounted, assetId)
    expect(await screen.findByLabelText('Preço da cotação (R$)')).toHaveValue(
      '10,50',
    )
    expect(
      screen.getByLabelText('Data e hora da cotação com fuso'),
    ).toHaveValue(quotedAt)
  })

  it('restores an unfinished purchase when the simulator requests a missing quote', async () => {
    const other = { ...position, assetId: 'other-asset', name: 'Outro ativo' }
    server([position, other])
    const mounted = render(<SavedPortfolio />)
    await fillPurchase()
    change('Nome do ativo', 'Ativo em edição')
    fireEvent.click(button('Adicionar cotação manual'))
    change('Ativo da cotação', other.assetId)
    change('Preço da cotação (R$)', '99,50')
    change('Data e hora da cotação com fuso', quotedAt)

    requestQuote(mounted, assetId)
    expect(screen.queryByLabelText('Quantidade')).not.toBeInTheDocument()
    expect(await screen.findByLabelText('Ativo da cotação')).toHaveValue(
      assetId,
    )
    expect(screen.getByLabelText('Preço da cotação (R$)')).toHaveFocus()
    expect(screen.getByLabelText('Preço da cotação (R$)')).toHaveValue('')
    expect(
      screen.getByLabelText('Data e hora da cotação com fuso'),
    ).toHaveValue('')
    expect(screen.getByLabelText('Ativo da compra')).toHaveValue(assetId)
    expect(screen.getByLabelText('Quantidade')).toHaveValue('3')
    expect(screen.getByLabelText('Data da compra')).toHaveValue(tradeDate)
    expect(screen.getByLabelText('Preço unitário (R$)')).toHaveValue('20,00')
    expect(screen.getByLabelText('Taxa (R$)')).toHaveValue('2,00')
    expect(screen.getByLabelText('Nome do ativo')).toHaveValue(
      'Ativo em edição',
    )
  })

  it('keeps the original purchase retry after returning through the quote shortcut', async () => {
    const api = server()
    api.purchaseRequest.mockRejectedValueOnce(new TypeError('resposta perdida'))
    const mounted = render(<SavedPortfolio />)
    await fillPurchase()
    fireEvent.click(button('Registrar compra'))
    await screen.findByText(/Resultado incerto/)

    requestQuote(mounted, assetId)
    await screen.findByLabelText('Preço da cotação (R$)')
    expect(screen.getByLabelText('Quantidade')).toBeDisabled()
    fireEvent.click(button('Registrar compra'))
    expect(await screen.findByText(/Compra registrada/)).toBeVisible()
    expectSameRetry(api.purchaseRequest.mock.calls)
  })

  it('keeps an uncertain quote locked to its asset when the simulator requests another one', async () => {
    const other = { ...position, assetId: 'other-asset', name: 'Outro ativo' }
    const api = server([position, other])
    api.quoteRequest.mockRejectedValueOnce(new TypeError('resposta perdida'))
    const mounted = render(<SavedPortfolio />)
    await screen.findByRole('option', { name: /Ativo sintético/ })
    fireEvent.click(button('Adicionar cotação manual'))
    change('Ativo da cotação', assetId)
    change('Preço da cotação (R$)', '10,12345678')
    change('Data e hora da cotação com fuso', quotedAt)
    fireEvent.click(button('Registrar cotação'))
    await screen.findByText(/confirmar a cotação/i)

    requestQuote(mounted, other.assetId)
    await screen.findByRole('heading', { name: /Outro ativo/ })
    expect(await screen.findByLabelText('Ativo da cotação')).toHaveValue(
      assetId,
    )
    expect(await screen.findByRole('alert')).toHaveTextContent(
      /cotação pendente/i,
    )
    expect(screen.getByLabelText('Ativo da cotação')).toBeDisabled()
    expect(screen.getByLabelText('Preço da cotação (R$)')).toBeDisabled()
    expect(screen.getByLabelText('Preço da cotação (R$)')).toHaveValue(
      '10,12345678',
    )
    fireEvent.click(button('Tentar registrar cotação novamente'))
    expect(await screen.findByText('Cotação registrada.')).toBeVisible()
    expectSameRetry(api.quoteRequest.mock.calls)
  })

  it('does not target a locked price when a quote shortcut returns to a pending retry', async () => {
    const api = server()
    api.quoteRequest.mockRejectedValueOnce(new TypeError('resposta perdida'))
    const mounted = render(<SavedPortfolio />)
    const scroll = observePriceScroll(mounted)
    await screen.findByRole('option', { name: /Ativo sintético/ })
    fireEvent.click(button('Adicionar cotação manual'))
    change('Ativo da cotação', assetId)
    change('Preço da cotação (R$)', '10,12345678')
    change('Data e hora da cotação com fuso', quotedAt)
    fireEvent.click(button('Registrar cotação'))
    await screen.findByText(/confirmar a cotação/i)

    requestQuote(mounted, assetId)
    await screen.findByText(/Reenvie os mesmos dados/)
    const retry = button('Tentar registrar cotação novamente')
    await waitFor(() => expect(retry).toBeEnabled())
    const price = screen.getByLabelText('Preço da cotação (R$)')
    expect(price).toBeDisabled()
    expect(price).not.toHaveFocus()
    expect(scroll).not.toHaveBeenCalled()
    fireEvent.click(retry)
    expect(await screen.findByText('Cotação registrada.')).toBeVisible()
    expectSameRetry(api.quoteRequest.mock.calls)
    expect(scroll).not.toHaveBeenCalled()
  })

  it('locks an uncertain quote and retries the same facts and key after a network failure', async () => {
    const api = server()
    api.quoteRequest.mockRejectedValueOnce(new TypeError('resposta perdida'))
    render(<SavedPortfolio />)
    await screen.findByRole('option', { name: /Ativo sintético/ })
    fireEvent.click(button('Adicionar cotação manual'))
    change('Ativo da cotação', assetId)
    change('Preço da cotação (R$)', '10,12345678')
    change('Data e hora da cotação com fuso', quotedAt)
    fireEvent.click(button('Registrar cotação'))
    await screen.findByText(/confirmar a cotação/i)
    expect(screen.getByLabelText('Preço da cotação (R$)')).toBeDisabled()
    fireEvent.click(button('Tentar registrar cotação novamente'))
    expect(await screen.findByText('Cotação registrada.')).toBeVisible()
    expectSameRetry(api.quoteRequest.mock.calls)
  })
  it.each([
    ['availableQuantity', /ultrapassa a quantidade disponível/],
    ['quantity', /quantidade positiva/],
    ['tradeDate', /data da movimentação/],
  ])(
    'unlocks an uncertain sale after a definitive %s rejection',
    async (field, message) => {
      const api = server()
      api.saleRequest.mockRejectedValueOnce(new TypeError('resposta perdida'))
      api.saleRequest.mockResolvedValueOnce(
        Response.json(
          { code: 'invalid-holdings-request', field },
          { status: 400 },
        ),
      )
      render(<SavedPortfolio />)
      await screen.findByRole('option', { name: /Ativo sintético/ })
      change('Tipo de movimentação', 'sale')
      change('Ativo da venda', assetId)
      change('Data da venda', tradeDate)
      change('Quantidade', '6')
      change('Preço unitário (R$)', '20')
      fireEvent.click(button('Registrar venda'))
      await screen.findByText(/Resultado incerto/)
      fireEvent.click(button('Registrar venda'))
      await screen.findByText(message)
      expect(screen.getByLabelText('Quantidade')).toBeEnabled()
      change('Quantidade', '3')
      fireEvent.click(button('Registrar venda'))
      await screen.findByText(/Venda registrada/)
      const keys = api.saleRequest.mock.calls.map(([request]) =>
        new Headers(request.headers).get('Idempotency-Key'),
      )
      expect(keys[1]).toBe(keys[0])
      expect(keys[2]).not.toBe(keys[0])
    },
  )
  it('retries an uncertain sale with the original key and prevents changing its facts', async () => {
    const api = server()
    api.saleRequest.mockRejectedValueOnce(new TypeError('resposta perdida'))
    api.saleRequest.mockResolvedValueOnce(Response.json({}, { status: 403 }))
    render(<SavedPortfolio />)
    await screen.findByRole('option', { name: /Ativo sintético/ })
    change('Tipo de movimentação', 'sale')
    change('Ativo da venda', assetId)
    change('Data da venda', tradeDate)
    change('Quantidade', '3')
    change('Preço unitário (R$)', '20')
    fireEvent.click(button('Registrar venda'))
    expect(await screen.findByText(/Resultado incerto/)).toBeVisible()
    expect(screen.getByLabelText('Tipo de movimentação')).toBeDisabled()
    expect(screen.getByLabelText('Quantidade')).toBeDisabled()
    fireEvent.click(button('Registrar venda'))
    expect(await screen.findByText(/autorizar esta operação/)).toBeVisible()
    expect(screen.getByLabelText('Tipo de movimentação')).toBeDisabled()
    fireEvent.click(button('Registrar venda'))
    await screen.findByText(/Venda registrada/)
    expect(api.saleRequest).toHaveBeenCalledTimes(3)
    const keys = api.saleRequest.mock.calls.map(([request]) =>
      new Headers(request.headers).get('Idempotency-Key'),
    )
    expect(keys[0]).toBeTruthy()
    expect(keys[1]).toBe(keys[0])
    expect(keys[2]).toBe(keys[0])
  })
  it('registers a sale and presents its simplified non-tax result', async () => {
    const api = server()
    render(<SavedPortfolio />)
    await screen.findByRole('option', { name: /Ativo sintético/ })
    change('Tipo de movimentação', 'sale')
    change('Ativo da venda', assetId)
    change('Data da venda', tradeDate)
    change('Quantidade', '3')
    change('Preço unitário (R$)', '20')
    change('Taxa (R$)', '2')
    fireEvent.click(button('Registrar venda'))
    await screen.findByText(
      /Resultado simplificado: R\$ 8,20.*Não inclui impostos/,
    )
    expect(api.saleRequest).toHaveBeenCalledTimes(1)
    expect(screen.getByText('2,0000000000')).toBeVisible()
  })
  it('distinguishes visually identical labels with different whitespace and preserves stored names', async () => {
    const first = {
      ...position,
      code: null,
      name: 'Fundo Azul',
      assetId: '43352103-834b-47d7-9a12-b89f777cbc21',
    }
    const second = {
      ...first,
      name: 'Fundo  Azul',
      assetId: '43352103-834b-47d7-9a12-b89f777cbc22',
    }
    server([first, second])
    render(<SavedPortfolio />)
    const menu = within(await screen.findByLabelText('Ativo da compra'))
    for (const asset of [first, second]) {
      const option = await menu.findByRole('option', {
        name: `Fundo Azul · Classe B · Referência ${asset.assetId}`,
      })
      expect(option).toHaveValue(asset.assetId)
      expect(option.textContent).toContain(asset.name)
      const reference = screen.getByText(`Referência ${asset.assetId}`, {
        selector: 'li p',
      })
      expect(reference).toBeVisible()
      expect(
        within(reference.closest('li')!).getByRole('heading').textContent,
      ).toBe(asset.name)
    }
  })

  it('distinguishes canonically equivalent asset labels while keeping the original names', async () => {
    const snapshot = structuredClone(roundedSnapshot)
    const assets = snapshot.classes[0]!.positions
    assets[0]!.name = 'Café'
    assets[1]!.name = 'Cafe\u0301'
    const api = server(
      assets.map((asset) => ({
        ...position,
        ...asset,
        allocationClassId: 'class-a',
        allocationClassName: 'Classe A',
        totalCost: '1.00',
        averagePrice: '2.00',
        latestQuote: {
          ...quote,
          assetId: asset.assetId,
          unitPrice: '0.02',
          quotedAt: asset.quotedAt!,
          receivedAt: snapshot.capturedAt,
        },
      })),
    )
    api.snapshotRequest.mockResolvedValueOnce(Response.json(snapshot))
    render(<SavedPortfolio />)
    await screen.findByRole('heading', { name: 'Café' })

    function checkOptions(label: string) {
      const menu = within(screen.getByLabelText(label))
      for (const asset of assets) {
        const name = `${asset.name} · Classe A · Referência ${asset.assetId}`
        expect(menu.getByRole('option', { name })).toHaveValue(asset.assetId)
      }
    }
    checkOptions('Ativo da compra')
    change('Tipo de movimentação', 'sale')
    checkOptions('Ativo da venda')

    for (const asset of assets) {
      const id = `Referência ${asset.assetId}`
      const label = `${asset.name} · Classe A · ${id}`
      const row = within(
        screen.getByText(id, { selector: 'li p' }).closest('li')!,
      )
      expect(row.getByRole('heading').textContent).toBe(asset.name)
      for (const action of ['Ver cotações', 'Ver movimentações']) {
        expect(
          row.getByRole('button', { name: `${action} de ${label}` }),
        ).toBeVisible()
      }
      fireEvent.click(
        await screen.findByRole('button', {
          name: `Atualizar cotação de ${label}`,
        }),
      )
      expect(screen.getByLabelText('Ativo da cotação')).toHaveValue(
        asset.assetId,
      )
    }
    checkOptions('Ativo da cotação')
  })

  it('omits references when accents, codes or classes distinguish asset labels', async () => {
    const first = { ...position, name: 'Café', code: null }
    server([
      first,
      { ...first, assetId: 'plain', name: 'Cafe' },
      { ...first, assetId: 'coded', code: 'CAF' },
      {
        ...first,
        assetId: 'other-class',
        allocationClassId: 'class-a',
        allocationClassName: 'Classe A',
      },
    ])
    render(<SavedPortfolio />)
    await screen.findByRole('option', { name: 'Café · Classe B' })
    const menu = within(screen.getByLabelText('Ativo da compra'))
    expect(menu.getByRole('option', { name: 'Cafe · Classe B' })).toHaveValue(
      'plain',
    )
    expect(
      menu.getByRole('option', { name: 'Café · CAF · Classe B' }),
    ).toHaveValue('coded')
    expect(menu.getByRole('option', { name: 'Café · Classe A' })).toHaveValue(
      'other-class',
    )
    expect(screen.queryByText(/^Referência /)).not.toBeInTheDocument()
  })

  it('uses class names returned by a reload after another tab renames and creates classes', async () => {
    const { setPositions } = server()
    render(<SavedPortfolio />)
    await screen.findByRole('option', {
      name: /Ativo sintético · EXEMPLO · Classe B/,
    })
    const remoteAsset = {
      ...position,
      name: 'Ativo em classe nova',
      code: null,
      assetId: 'remote-asset',
      allocationClassId: 'remote-class',
      allocationClassName: 'Classe criada em outra aba',
    }
    setPositions([
      { ...position, allocationClassName: 'Classe renomeada em outra aba' },
      remoteAsset,
    ])
    fireEvent.click(button('Recarregar posições'))
    expect(
      await screen.findByRole('option', {
        name: /Ativo sintético · EXEMPLO · Classe renomeada em outra aba/,
      }),
    ).toHaveValue(assetId)
    expect(
      screen.getByRole('option', {
        name: /Ativo em classe nova · Classe criada em outra aba/,
      }),
    ).toHaveValue(remoteAsset.assetId)
    expect(
      screen.getByText(remoteAsset.allocationClassName, { selector: 'li p' }),
    ).toBeVisible()
    expect(screen.queryByText('Classe indisponível')).not.toBeInTheDocument()
  })

  it('lets a local save win a pending GET but uses names from a later reload', async () => {
    const { positionRequest, setPositions } = server()
    render(<SavedPortfolio />)
    await screen.findByRole('option', {
      name: /Ativo sintético · EXEMPLO · Classe B/,
    })
    let finishEarlyGet!: (value: Response) => void
    positionRequest.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishEarlyGet = resolve
        }),
    )
    fireEvent.click(button('Recarregar posições'))
    change('Nome da classe 2', 'Classe confirmada localmente')
    fireEvent.click(button('Salvar metas'))
    await screen.findByText(/Metas salvas\./)
    await act(async () =>
      finishEarlyGet(
        Response.json({ positions: [{ ...position, totalCost: '84.00' }] }),
      ),
    )
    expect(screen.getByText('R$ 84,00')).toBeVisible()
    expect(
      screen.getByRole('option', {
        name: /Ativo sintético · EXEMPLO · Classe confirmada localmente/,
      }),
    ).toHaveValue(assetId)
    setPositions([
      { ...position, allocationClassName: 'Classe atual de outra aba' },
    ])
    fireEvent.click(button('Recarregar posições'))
    expect(
      await screen.findByRole('option', {
        name: /Ativo sintético · EXEMPLO · Classe atual de outra aba/,
      }),
    ).toHaveValue(assetId)
  })

  it('captures the current class version when an earlier mutation starts a later positions read', async () => {
    const { assetRequest, setPositions } = server()
    render(<SavedPortfolio />)
    await screen.findByRole('option', {
      name: /Ativo sintético · EXEMPLO · Classe B/,
    })
    let finishAsset!: (value: Response) => void
    assetRequest.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishAsset = resolve
        }),
    )
    change('Nome do ativo', 'Novo ativo sintético')
    change('Classe do ativo', 'class-b')
    fireEvent.click(button('Cadastrar ativo'))
    await waitFor(() => expect(finishAsset).toBeDefined())
    change('Nome da classe 2', 'Classe salva localmente')
    fireEvent.click(button('Salvar metas'))
    await screen.findByText(/Metas salvas\./)
    setPositions([
      { ...position, allocationClassName: 'Classe renomeada posteriormente' },
    ])
    await act(async () =>
      finishAsset(
        Response.json(
          {
            id: 'new-synthetic-asset',
            name: 'Novo ativo sintético',
            code: null,
            allocationClassId: 'class-b',
            allocationClassName: 'Classe renomeada posteriormente',
          },
          { status: 201 },
        ),
      ),
    )
    expect(
      await screen.findByRole('option', {
        name: /Ativo sintético · EXEMPLO · Classe renomeada posteriormente/,
      }),
    ).toHaveValue(assetId)
  })

  it('distinguishes assets with the same name by class and provides the UUID when class also matches', async () => {
    const first = {
      ...position,
      code: null,
      assetId: 'e8444504-7b18-477c-b15b-aae016a4aa11',
    }
    const second = { ...first, assetId: 'e8444504-7b18-477c-b15b-aae016a4aa22' }
    const otherClass = {
      ...first,
      assetId: 'e8444504-7b18-477c-b15b-aae016a4aa33',
      allocationClassId: 'class-a',
      allocationClassName: 'Classe A',
    }
    server([first, second, otherClass])
    render(<SavedPortfolio />)
    const menu = within(await screen.findByLabelText('Ativo da compra'))
    const firstOption = await menu.findByRole('option', {
      name: `Ativo sintético · Classe B · Referência ${first.assetId}`,
    })
    expect(firstOption).toHaveValue(first.assetId)
    expect(
      menu.getByRole('option', {
        name: `Ativo sintético · Classe B · Referência ${second.assetId}`,
      }),
    ).toHaveValue(second.assetId)
    expect(
      menu.getByRole('option', { name: 'Ativo sintético · Classe A' }),
    ).toHaveValue(otherClass.assetId)
    for (const asset of [first, second]) {
      const reference = screen.getByText(`Referência ${asset.assetId}`, {
        selector: 'li p',
      })
      expect(reference).toBeVisible()
      expect(
        within(reference.closest('li')!).getByText('Classe B'),
      ).toBeVisible()
      expect(
        within(reference.closest('li')!).getByRole('button', {
          name: `Ver cotações de Ativo sintético · Classe B · Referência ${asset.assetId}`,
        }),
      ).toBeVisible()
      expect(
        within(reference.closest('li')!).getByRole('button', {
          name: `Ver movimentações de Ativo sintético · Classe B · Referência ${asset.assetId}`,
        }),
      ).toBeVisible()
    }
  })

  it('shows current saved class names by ID after swapping names while positions still carry the older labels', async () => {
    const other = {
      ...position,
      name: 'Segundo ativo sintético',
      assetId: 'synthetic-other-asset',
      allocationClassId: 'class-a',
      allocationClassName: 'Classe A',
    }
    server([position, other])
    render(<SavedPortfolio />)
    const firstPosition = (
      await screen.findByRole('heading', { name: /Ativo sintético · EXEMPLO/ })
    ).closest('li')!
    const secondPosition = screen
      .getByRole('heading', { name: /Segundo ativo sintético/ })
      .closest('li')!
    change('Nome da classe 1', 'Classe B')
    change('Nome da classe 2', 'Classe A')
    fireEvent.click(button('Salvar metas'))
    await screen.findByText(/Metas salvas\./)
    expect(within(firstPosition).getByText('Classe A')).toBeVisible()
    expect(within(secondPosition).getByText('Classe B')).toBeVisible()
    expect(
      screen.getByRole('option', {
        name: /Ativo sintético · EXEMPLO · Classe A/,
      }),
    ).toHaveValue(assetId)
  })

  it('reloads positions after a lost asset creation response and requires an explicit retry', async () => {
    const { assetRequest, positionRequest, setPositions } = server([])
    assetRequest.mockImplementationOnce(async () => {
      setPositions([emptyPosition])
      throw new TypeError('Simulated lost response after create')
    })
    render(<SavedPortfolio />)
    await screen.findByText('Nenhum ativo cadastrado nesta carteira.')
    change('Nome do ativo', position.name)
    change('Código manual (opcional)', 'EXEMPLO')
    change('Classe do ativo', 'class-b')
    fireEvent.click(button('Cadastrar ativo'))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      /ativo pode ter sido criado.*posições/,
    )
    expect(
      await screen.findByRole('heading', { name: /Ativo sintético · EXEMPLO/ }),
    ).toBeVisible()
    expect(positionRequest).toHaveBeenCalledTimes(2)
    expect(assetRequest).toHaveBeenCalledTimes(1)
    expect(screen.getByLabelText('Nome do ativo')).toHaveValue(position.name)
    const form = screen.getByRole('form', { name: 'Cadastrar ativo' })
    fireEvent.submit(form)
    expect(assetRequest).toHaveBeenCalledTimes(1)
    expect(screen.queryByText('Ativo cadastrado.')).not.toBeInTheDocument()
    fireEvent.click(button('Tentar cadastrar novamente'))
    expect(await screen.findByText('Ativo cadastrado.')).toBeVisible()
    expect(assetRequest).toHaveBeenCalledTimes(2)
  })

  it('identifies the invalid purchase field and preserves the input', async () => {
    const { purchaseRequest } = server()
    purchaseRequest.mockResolvedValueOnce(
      Response.json(
        {
          code: 'invalid-holdings-request',
          field: 'tradeDate',
          detail: 'Internal detail',
        },
        { status: 400 },
      ),
    )
    render(<SavedPortfolio />)
    await fillPurchase()
    change('Data da compra', '2099-11-10')
    fireEvent.click(button('Registrar compra'))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      /data da movimentação.*futura/i,
    )
    expect(screen.getByLabelText('Data da compra')).toHaveValue('2099-11-10')
  })

  it('shows an empty wallet, creates an asset in the selected class, and reloads its zero position', async () => {
    const { assetRequest } = server([])
    render(<SavedPortfolio />)
    expect(
      await screen.findByText('Nenhum ativo cadastrado nesta carteira.'),
    ).toBeVisible()
    expect(button('Cadastrar ativo')).toBeDisabled()
    change('Nome do ativo', position.name)
    change('Código manual (opcional)', 'EXEMPLO')
    change('Classe do ativo', 'class-b')
    fireEvent.click(button('Cadastrar ativo'))
    expect(await screen.findByText('Ativo cadastrado.')).toBeVisible()
    expect(JSON.parse(String(assetRequest.mock.calls[0]?.[0].body))).toEqual({
      name: position.name,
      code: 'EXEMPLO',
      allocationClassId: 'class-b',
    })
    const holdings = screen.getByRole('region', {
      name: 'Ativos, movimentações e posições',
    })
    expect(
      (await within(holdings).findAllByText('R$ 0,00')).some(
        (element) => element.tagName === 'DD',
      ),
    ).toBe(true)
    expect(within(holdings).getByText('Sem posição')).toBeVisible()
    expect(screen.getByLabelText('Ativo da compra')).toHaveValue(assetId)
    expect(
      within(holdings)
        .getByText('Resultado não realizado estimado')
        .closest('div'),
    ).toHaveTextContent('R$ 0,00')
  })

  it.each(['purchase', 'sale'] as const)(
    'requires an explicit asset for a filled %s after registering another asset',
    async (type) => {
      const api = server()
      render(<SavedPortfolio />)
      await screen.findByRole('option', { name: /Ativo sintético/ })
      const label = type === 'purchase' ? 'compra' : 'venda'
      change('Tipo de movimentação', type)
      change(`Data da ${label}`, tradeDate)
      change('Quantidade', '3')
      change('Preço unitário (R$)', '20,00')
      change('Taxa (R$)', '2,00')
      await registerAnotherAsset(api)

      expect(screen.getByLabelText(`Ativo da ${label}`)).toHaveValue('')
      expect(screen.getByLabelText('Tipo de movimentação')).toHaveValue(type)
      expect(screen.getByLabelText(`Data da ${label}`)).toHaveValue(tradeDate)
      expect(screen.getByLabelText('Quantidade')).toHaveValue('3')
      expect(screen.getByLabelText('Preço unitário (R$)')).toHaveValue('20,00')
      expect(screen.getByLabelText('Taxa (R$)')).toHaveValue('2,00')
      expect(button(`Registrar ${label}`)).toBeDisabled()
      expect(api.purchaseRequest).not.toHaveBeenCalled()
      expect(api.saleRequest).not.toHaveBeenCalled()

      change(`Ativo da ${label}`, assetId)
      fireEvent.click(button(`Registrar ${label}`))
      await screen.findByText(/(Compra|Venda) registrada/)
      const request =
        type === 'purchase' ? api.purchaseRequest : api.saleRequest
      expect(request).toHaveBeenCalledTimes(1)
      expect(JSON.parse(String(request.mock.calls[0][0].body))).toEqual({
        tradeDate,
        quantity: '3',
        unitPrice: '20.00',
        fee: '2.00',
      })
    },
  )

  it.each([
    ['Data da compra', tradeDate],
    ['Quantidade', '1'],
    ['Preço unitário (R$)', '1,00'],
    ['Taxa (R$)', '0'],
    ['Tipo de movimentação', 'sale'],
  ])(
    'keeps the asset unassigned after registering another asset when only %s was changed',
    async (field, value) => {
      const api = server()
      render(<SavedPortfolio />)
      await screen.findByRole('option', { name: /Ativo sintético/ })
      change(field, value)
      await registerAnotherAsset(api)
      expect(screen.getByLabelText(field)).toHaveValue(value)
      expect(screen.getByLabelText(/Ativo da (compra|venda)/)).toHaveValue('')
    },
  )

  it('keeps an existing selection when registering another asset before entering amounts', async () => {
    const api = server()
    render(<SavedPortfolio />)
    await screen.findByRole('option', { name: /Ativo sintético/ })
    change('Ativo da compra', assetId)
    await registerAnotherAsset(api)
    expect(screen.getByLabelText('Ativo da compra')).toHaveValue(assetId)
  })

  it('keeps a pending purchase retry and quote draft when registering another asset', async () => {
    const api = server()
    api.purchaseRequest.mockRejectedValueOnce(new TypeError('resposta perdida'))
    render(<SavedPortfolio />)
    await fillPurchase()
    fireEvent.click(button('Registrar compra'))
    await screen.findByText(/Resultado incerto/)
    fireEvent.click(button('Adicionar cotação manual'))
    change('Ativo da cotação', assetId)
    change('Preço da cotação (R$)', '10,50')
    change('Data e hora da cotação com fuso', quotedAt)
    await registerAnotherAsset(api)

    expect(screen.getByLabelText('Ativo da compra')).toHaveValue(assetId)
    expect(screen.getByLabelText('Ativo da compra')).toBeDisabled()
    expect(screen.getByLabelText('Ativo da cotação')).toHaveValue(assetId)
    expect(screen.getByLabelText('Preço da cotação (R$)')).toHaveValue('10,50')
    expect(
      screen.getByLabelText('Data e hora da cotação com fuso'),
    ).toHaveValue(quotedAt)
    expect(api.quoteRequest).not.toHaveBeenCalled()
    fireEvent.click(button('Registrar compra'))
    await screen.findByText(/Compra registrada/)
    expectSameRetry(api.purchaseRequest.mock.calls)
  })

  it.each([
    [
      'lucro',
      {
        ...position,
        latestQuote: quote,
        marketValue: '84.50',
        unrealizedResult: '1.50',
      },
      'R$ 1,50',
    ],
    [
      'prejuízo após venda parcial',
      {
        ...position,
        quantity: '1.0000000000',
        totalCost: '10.50',
        latestQuote: quote,
        marketValue: '9.00',
        unrealizedResult: '-1.50',
      },
      'R$ -1,50',
    ],
    ['sem cotação', position, 'Indisponível sem cotação'],
  ])(
    'shows estimated unrealized result for %s from the API',
    async (_case, item, expected) => {
      server([item])
      render(<SavedPortfolio />)
      const term = await screen.findByText('Resultado não realizado estimado')
      expect(term.closest('div')).toHaveTextContent(expected)
    },
  )

  it('shows pending controls, confirms the purchase and renders server totals for the approved example', async () => {
    const { purchaseRequest, setPositions } = server([
      {
        ...position,
        quantity: '2.0000000000',
        totalCost: '21.00',
        averagePrice: '10.50000000',
      },
    ])
    let reply!: (response: Response) => void
    purchaseRequest.mockImplementationOnce(
      () =>
        new Promise<Response>((resolve) => {
          reply = resolve
        }),
    )
    render(<SavedPortfolio />)
    await fillPurchase()
    expect(screen.getByText('R$ 21,00')).toBeVisible()
    fireEvent.click(button('Registrar compra'))
    expect(button('Registrar compra')).toBeDisabled()
    expect(screen.getByLabelText('Quantidade')).toBeDisabled()
    expect(
      screen.getByRole('status', { name: 'Envio de compra' }),
    ).toHaveTextContent(/Registrando/)
    await waitFor(() => expect(reply).toBeDefined())
    await act(async () => {
      setPositions([position])
      reply(Response.json(purchase, { status: 200 }))
    })
    expect(
      await screen.findByText(/Compra registrada.*R\$ 62,00/),
    ).toBeVisible()
    expect(await screen.findByText('R$ 83,00')).toBeVisible()
    expect(screen.getByText('R$ 16,60000000')).toBeVisible()
    expect(screen.getByText('5,0000000000')).toBeVisible()
    expect(screen.getByLabelText('Quantidade')).toHaveValue('')
    await fillPurchase()
    purchaseRequest.mockResolvedValueOnce(Response.json({}, { status: 400 }))
    fireEvent.click(button('Registrar compra'))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      /Confira os dados/,
    )
    expect(
      purchaseRequest.mock.calls.map(([request]) => ({
        key: new Headers(request.headers).get('Idempotency-Key'),
        body: JSON.parse(String(request.body)),
      })),
    ).toEqual([
      {
        key: expect.any(String),
        body: { tradeDate, quantity: '3', unitPrice: '20.00', fee: '2.00' },
      },
      {
        key: expect.any(String),
        body: { tradeDate, quantity: '3', unitPrice: '20.00', fee: '2.00' },
      },
    ])
    const [first, second] = purchaseRequest.mock.calls.map(([request]) =>
      new Headers(request.headers).get('Idempotency-Key'),
    )
    expect(second).not.toBe(first)
  })

  it('keeps a purchase error and its fields when positions are reloaded after a separate GET failure', async () => {
    const { purchaseRequest, positionRequest } = server()
    purchaseRequest.mockResolvedValueOnce(Response.json({}, { status: 400 }))
    render(<SavedPortfolio />)
    await fillPurchase()
    fireEvent.click(button('Registrar compra'))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      /Confira os dados/,
    )
    positionRequest.mockResolvedValueOnce(Response.json({}, { status: 503 }))
    fireEvent.click(button('Recarregar posições'))
    expect(await screen.findByText(/Não foi possível concluir/)).toBeVisible()
    expect(screen.getByText('R$ 83,00')).toBeVisible()
    expect(screen.getByLabelText('Preço unitário (R$)')).toHaveValue('20,00')
    fireEvent.click(button('Recarregar posições'))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      /Confira os dados/,
    )
    expect(screen.getByLabelText('Preço unitário (R$)')).toHaveValue('20,00')
  })

  it('keeps asset fields after rejection and reports a positions 401 through the wallet', async () => {
    const { positionRequest, assetRequest } = server([])
    assetRequest.mockResolvedValueOnce(Response.json({}, { status: 400 }))
    render(<SavedPortfolio />)
    await screen.findByText('Nenhum ativo cadastrado nesta carteira.')
    change('Nome do ativo', 'Ativo sintético rejeitado')
    change('Classe do ativo', 'class-b')
    fireEvent.click(button('Cadastrar ativo'))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      /Confira os dados/,
    )
    expect(screen.getByLabelText('Nome do ativo')).toHaveValue(
      'Ativo sintético rejeitado',
    )
    expect(screen.getByLabelText('Classe do ativo')).toHaveValue('class-b')
    positionRequest.mockResolvedValueOnce(Response.json({}, { status: 401 }))
    fireEvent.click(button('Recarregar posições'))
    expect(
      await screen.findByRole('button', {
        name: 'Entrar com usuário fictício',
      }),
    ).toBeVisible()
    expect(screen.queryByLabelText('Nome do ativo')).not.toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent(/sessão expirou/)
  })
})
