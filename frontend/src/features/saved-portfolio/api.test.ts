import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  createAsset,
  readMovements,
  readQuoteHistory,
  readPositions,
  readSession,
  readSimulationSnapshot,
  recordPurchase,
  recordSale,
  saveTargets,
  WalletApiError,
} from './api'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('saved portfolio API', () => {
  it('accepts signed snapshot results and rejects malformed class results', async () => {
    const snapshot = {
      portfolioId: 'synthetic-portfolio',
      portfolioName: 'Carteira fictícia',
      portfolioVersion: 1,
      currency: 'BRL',
      capturedAt: '2026-12-01T12:00:00Z',
      totalAmount: '8.00',
      totalUnrealizedResult: '-2.50',
      classes: [
        {
          classId: 'class-a',
          name: 'Ações',
          displayOrder: 0,
          targetPercentage: '100.0000',
          currentAmount: '8.00',
          unrealizedResult: '-2.50',
          currentPercentage: '100.0000',
          deviationPercentagePoints: '0.0000',
          complete: true,
          positions: [
            {
              assetId: 'asset-a',
              name: 'Ativo A',
              code: null,
              quantity: '1.0000000000',
              marketValue: '8.00',
              unrealizedResult: '-2.50',
              missingQuote: false,
              quotedAt: '2026-11-30T12:00:00Z',
              source: 'MANUAL',
            },
          ],
        },
      ],
    }
    const fetchMock = vi.fn().mockResolvedValue(Response.json(snapshot))
    vi.stubGlobal('fetch', fetchMock)
    await expect(
      readSimulationSnapshot(
        'synthetic-portfolio',
        new AbortController().signal,
      ),
    ).resolves.toMatchObject({
      totalUnrealizedResult: '-2.50',
      classes: [{ unrealizedResult: '-2.50' }],
    })

    fetchMock.mockResolvedValueOnce(
      Response.json({
        ...snapshot,
        classes: [{ ...snapshot.classes[0], unrealizedResult: '1e3' }],
      }),
    )
    await expect(
      readSimulationSnapshot(
        'synthetic-portfolio',
        new AbortController().signal,
      ),
    ).rejects.toThrow()

    fetchMock.mockResolvedValueOnce(
      Response.json({ ...snapshot, totalUnrealizedResult: '1e3' }),
    )
    await expect(
      readSimulationSnapshot(
        'synthetic-portfolio',
        new AbortController().signal,
      ),
    ).rejects.toThrow()
  })

  it.each([
    ['duplicate', 'name', 'Escolha outro nome'],
    ['limit', 'name', 'limite de 100 carteiras'],
    ['duplicate', 'targets', 'Confira os dados da carteira'],
  ])(
    'handles a rejected wallet field (%s, %s)',
    async (code, field, message) => {
      vi.stubGlobal(
        'fetch',
        vi
          .fn()
          .mockResolvedValue(
            Response.json(
              { code, field, detail: 'server detail' },
              { status: 422 },
            ),
          ),
      )
      await expect(
        readSession(new AbortController().signal),
      ).rejects.toMatchObject({
        status: 422,
        message: expect.stringContaining(message),
      })
    },
  )

  it('accepts a nullable display name in the anonymous backend contract', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            authenticated: false,
            displayName: null,
            loginMode: 'demo',
            walletAvailable: false,
          }),
        ),
      ),
    )
    expect(await readSession(new AbortController().signal)).toMatchObject({
      authenticated: false,
      displayName: null,
    })
  })

  it('turns a network failure into an actionable error', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockRejectedValue(new TypeError('network failure')),
    )
    await expect(readSession(new AbortController().signal)).rejects.toThrow(
      'Não foi possível conectar à API',
    )
  })

  it('limits a stalled request to 30 seconds', async () => {
    vi.useFakeTimers()
    vi.stubGlobal(
      'fetch',
      vi.fn(
        (_path: string, options: RequestInit) =>
          new Promise((_resolve, reject) => {
            options.signal?.addEventListener('abort', () =>
              reject(new DOMException('Aborted', 'AbortError')),
            )
          }),
      ),
    )
    const result = readSession(new AbortController().signal)
    const assertion = expect(result).rejects.toThrow('30 segundos')
    await vi.advanceTimersByTimeAsync(30000)
    await assertion
  })

  it('distinguishes caller cancellation from a connection error', async () => {
    const controller = new AbortController()
    vi.stubGlobal(
      'fetch',
      vi.fn(
        (_path: string, options: RequestInit) =>
          new Promise((_resolve, reject) => {
            options.signal?.addEventListener('abort', () =>
              reject(new DOMException('Aborted', 'AbortError')),
            )
          }),
      ),
    )
    const result = readSession(controller.signal)
    controller.abort()
    await expect(result).rejects.toMatchObject({ name: 'AbortError' })
  })

  it('rejects a malformed session response instead of rendering a false login state', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(
          new Response(JSON.stringify({ authenticated: true })),
        ),
    )
    await expect(
      readSession(new AbortController().signal),
    ).rejects.toBeInstanceOf(WalletApiError)
  })
})

const asset = {
  id: 'synthetic/asset',
  name: 'Ativo fictício',
  code: null,
  allocationClassId: 'synthetic-class',
  allocationClassName: 'Ações',
}
const amounts = {
  tradeDate: '2026-11-10',
  quantity: '3',
  unitPrice: '20.00000000',
  fee: '2.00',
}
const purchase = {
  ...amounts,
  id: 'synthetic-purchase',
  assetId: asset.id,
  grossCost: '62.00',
  createdAt: '2026-11-11T00:00:00.123456Z',
}
const position = {
  assetId: asset.id,
  name: asset.name,
  code: 'SINT',
  allocationClassId: asset.allocationClassId,
  allocationClassName: asset.allocationClassName,
  quantity: '5.0000000000',
  totalCost: '83.00',
  averagePrice: '16.60000000',
  latestQuote: null,
  marketValue: null,
  unrealizedResult: null,
}

function mutationServer(result: unknown, status: number) {
  const fetchMock = vi
    .fn()
    .mockResolvedValueOnce(
      Response.json({ headerName: 'X-CSRF-TOKEN', token: 'synthetic-csrf' }),
    )
    .mockResolvedValueOnce(Response.json(result, { status }))
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

describe('movement history API', () => {
  const portfolioId = 'synthetic/portfolio'
  const buy = {
    ...amounts,
    id: 'purchase',
    assetId: asset.id,
    type: 'PURCHASE',
    fee: '0.00',
    grossAmount: '60.00',
    realizedResult: null,
    createdAt: purchase.createdAt,
  }
  function sale(id: string, price: string, realizedResult: string) {
    return {
      ...buy,
      id,
      type: 'SALE',
      quantity: '1',
      unitPrice: price,
      grossAmount: price,
      realizedResult,
    }
  }
  const page = {
    page: 0,
    size: 20,
    hasMore: false,
    movements: [
      buy,
      sale('gain', '22.00', '2.00'),
      sale('loss', '19.50', '-0.50'),
      sale('even', '20.00', '0.00'),
    ],
  }

  it('preserves null for purchases and two-decimal gains, losses and zero for sales', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json(page)))
    await expect(
      readMovements(portfolioId, asset.id, 0, new AbortController().signal),
    ).resolves.toEqual(page)
  })

  it.each([
    ['purchase', undefined],
    ['purchase', '0.00'],
    ['gain', undefined],
    ['gain', null],
    ['gain', 2],
    ['gain', '2.0'],
    ['gain', '2.000'],
    ['gain', '2e0'],
  ])(
    'rejects the whole page when %s has realizedResult %j',
    async (id, realizedResult) => {
      const movements = page.movements.map((movement) =>
        movement.id === id ? { ...movement, realizedResult } : movement,
      )
      vi.stubGlobal(
        'fetch',
        vi.fn().mockResolvedValue(Response.json({ ...page, movements })),
      )
      await expect(
        readMovements(portfolioId, asset.id, 0, new AbortController().signal),
      ).rejects.toMatchObject({
        name: 'WalletApiError',
        message: expect.stringContaining('resposta inesperada'),
      })
    },
  )
})

describe('manual holdings API', () => {
  it('loads a bounded quote page and rejects a quote for another asset', async () => {
    const quote = {
      id: 'quote-1',
      assetId: 'synthetic/asset',
      unitPrice: '10.12345678',
      quotedAt: '2026-11-29T18:00:00Z',
      receivedAt: '2026-11-30T02:59:59Z',
      source: 'MANUAL',
      currency: 'BRL',
    }
    const fetchMock = vi.fn().mockResolvedValue(
      Response.json({
        quotes: [quote],
        page: 0,
        size: 20,
        hasMore: false,
      }),
    )
    vi.stubGlobal('fetch', fetchMock)
    expect(
      await readQuoteHistory(
        'synthetic/portfolio',
        'synthetic/asset',
        0,
        new AbortController().signal,
      ),
    ).toMatchObject({ quotes: [quote], hasMore: false })
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v1/portfolios/synthetic%2Fportfolio/assets/synthetic%2Fasset/quotes?page=0',
      expect.objectContaining({ cache: 'no-store' }),
    )
    fetchMock.mockResolvedValue(
      Response.json({
        quotes: [{ ...quote, assetId: 'foreign' }],
        page: 0,
        size: 20,
        hasMore: false,
      }),
    )
    await expect(
      readQuoteHistory(
        'synthetic/portfolio',
        'synthetic/asset',
        0,
        new AbortController().signal,
      ),
    ).rejects.toBeInstanceOf(WalletApiError)
  })
  it('creates an asset with CSRF, the exact request body and an encoded portfolio ID', async () => {
    const fetchMock = mutationServer(asset, 201)
    const body = {
      name: 'Ativo fictício',
      code: null,
      allocationClassId: 'synthetic-class',
    }
    expect(
      await createAsset(
        'synthetic/portfolio',
        body,
        new AbortController().signal,
      ),
    ).toEqual(asset)
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      '/api/v1/csrf',
      expect.objectContaining({ credentials: 'same-origin' }),
    )
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      '/api/v1/portfolios/synthetic%2Fportfolio/assets',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify(body),
        headers: expect.objectContaining({ 'X-CSRF-TOKEN': 'synthetic-csrf' }),
      }),
    )
  })

  it.each([200, 201])(
    'accepts a purchase with status %s and forwards its supplied key',
    async (status) => {
      const fetchMock = mutationServer(purchase, status)
      expect(
        await recordPurchase(
          'synthetic/portfolio',
          asset.id,
          amounts,
          'synthetic-key',
          new AbortController().signal,
        ),
      ).toEqual(purchase)
      expect(fetchMock).toHaveBeenNthCalledWith(
        2,
        '/api/v1/portfolios/synthetic%2Fportfolio/assets/synthetic%2Fasset/purchases',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify(amounts),
          headers: expect.objectContaining({
            'X-CSRF-TOKEN': 'synthetic-csrf',
            'Idempotency-Key': 'synthetic-key',
          }),
        }),
      )
    },
  )

  it.each([400, 401, 403, 404, 409, 503])(
    'returns a safe error and preserves purchase status %s',
    async (status) => {
      mutationServer(
        {
          detail: 'internal backend detail',
          code: status === 409 ? 'idempotency-conflict' : undefined,
        },
        status,
      )
      const result = recordPurchase(
        'synthetic/portfolio',
        asset.id,
        amounts,
        'synthetic-key',
        new AbortController().signal,
      )
      await expect(result).rejects.toMatchObject({ status })
      await expect(result).rejects.not.toThrow('internal backend detail')
      if (status === 409)
        await expect(result).rejects.toThrow(/outra movimentação/)
    },
  )

  const quantityMessage =
    /quantidade positiva.*até 1 bilhão de unidades.*até 10 casas decimais/i
  it.each([
    ['purchase', 'quantity', '1000000001', quantityMessage],
    ['sale', 'quantity', '1000000001', quantityMessage],
    ['sale', 'availableQuantity', '6', /ultrapassa a quantidade disponível/i],
  ] as const)(
    'distinguishes %s validation for %s from other quantity errors',
    async (kind, field, quantity, message) => {
      mutationServer(
        {
          code: 'invalid-holdings-request',
          field,
          detail: 'private backend detail',
        },
        400,
      )
      const record = kind === 'purchase' ? recordPurchase : recordSale
      const result = record(
        'synthetic/portfolio',
        asset.id,
        { ...amounts, quantity, unitPrice: '0.01', fee: '0' },
        'synthetic-key',
        new AbortController().signal,
      )
      await expect(result).rejects.toMatchObject({
        status: 400,
        code: `invalid-holdings-request:${field}`,
        message: expect.stringMatching(message),
      })
      await expect(result).rejects.not.toThrow('private backend detail')
    },
  )

  it.each([
    ['tradeDate', /data da movimentação.*futura/i],
    ['unitPrice', /preço unitário.*8 casas decimais/i],
    ['fee', /taxa.*2 casas decimais/i],
    ['grossCost', /valor da movimentação.*R\$ 1 bilhão/i],
    ['unknown', /Confira os dados informados/],
  ])(
    'safely describes the purchase validation field %s',
    async (field, message) => {
      mutationServer(
        {
          code: 'invalid-holdings-request',
          field,
          detail: 'private backend detail',
        },
        400,
      )
      const result = recordPurchase(
        'synthetic/portfolio',
        asset.id,
        amounts,
        'synthetic-key',
        new AbortController().signal,
      )
      await expect(result).rejects.toMatchObject({
        status: 400,
        message: expect.stringMatching(message),
      })
      await expect(result).rejects.not.toThrow('private backend detail')
    },
  )

  it('distinguishes a class in use from a stale target version', async () => {
    mutationServer({ code: 'allocation-class-in-use' }, 409)
    await expect(
      saveTargets(
        'synthetic/portfolio',
        { expectedVersion: 0, targets: [] },
        new AbortController().signal,
      ),
    ).rejects.toMatchObject({
      status: 409,
      code: 'allocation-class-in-use',
      message: expect.stringContaining('ativos cadastrados'),
    })
  })

  it('rejects a successful asset response missing its class name', async () => {
    mutationServer({ ...asset, allocationClassName: undefined }, 201)
    await expect(
      createAsset('synthetic/portfolio', asset, new AbortController().signal),
    ).rejects.toBeInstanceOf(WalletApiError)
  })

  it.each([
    { id: undefined },
    { assetId: 'other-asset' },
    { tradeDate: '10/11/2026' },
    { quantity: 3 },
    { unitPrice: '2e1' },
    { fee: '2,00' },
    { grossCost: '-62.00' },
    { createdAt: undefined },
  ])('rejects malformed purchase fields %j', async (change) => {
    mutationServer({ ...purchase, ...change }, 201)
    await expect(
      recordPurchase(
        'synthetic/portfolio',
        asset.id,
        amounts,
        'synthetic-key',
        new AbortController().signal,
      ),
    ).rejects.toBeInstanceOf(WalletApiError)
  })

  it('loads positions with nullable fields and retains full decimal precision', async () => {
    const emptyAsset = {
      ...position,
      assetId: 'other-asset',
      code: null,
      quantity: '0',
      totalCost: '0.00',
      averagePrice: null,
      unrealizedResult: '0.00',
    }
    const fetchMock = vi
      .fn()
      .mockResolvedValue(Response.json({ positions: [position, emptyAsset] }))
    vi.stubGlobal('fetch', fetchMock)
    expect(
      await readPositions('synthetic/portfolio', new AbortController().signal),
    ).toEqual([position, emptyAsset])
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v1/portfolios/synthetic%2Fportfolio/positions',
      expect.objectContaining({ cache: 'no-store' }),
    )
  })

  it.each([
    { name: undefined },
    { code: 1 },
    { allocationClassId: undefined },
    { allocationClassName: undefined },
    { quantity: '5.12345678901' },
    { totalCost: ' 83.00' },
    { averagePrice: '16.600000000' },
    { unrealizedResult: undefined },
    { unrealizedResult: '1e3' },
    { unrealizedResult: '+1.00' },
  ])('rejects a position with malformed fields %j', async (change) => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(
          Response.json({ positions: [{ ...position, ...change }] }),
        ),
    )
    await expect(
      readPositions('synthetic/portfolio', new AbortController().signal),
    ).rejects.toBeInstanceOf(WalletApiError)
  })

  it('rejects a positions response cancelled while decoding JSON', async () => {
    const controller = new AbortController()
    let resolveJson!: (value: unknown) => void
    const json = vi.fn(
      () =>
        new Promise((resolve) => {
          resolveJson = resolve
        }),
    )
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: true, status: 200, json }),
    )
    const result = readPositions('synthetic/portfolio', controller.signal)
    await vi.waitFor(() => expect(json).toHaveBeenCalledOnce())
    controller.abort()
    resolveJson({ positions: [position] })
    await expect(result).rejects.toMatchObject({ name: 'AbortError' })
  })
})
