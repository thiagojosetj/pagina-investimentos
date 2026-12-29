import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SavedPortfolio } from './SavedPortfolio'
import type {
  PortfolioPosition,
  SavedPortfolio as Portfolio,
  SaveTargetsRequest,
} from './contracts'

function examplePortfolio(): Portfolio {
  return {
    id: 'synthetic-portfolio-1',
    name: 'Carteira fictícia',
    currency: 'BRL',
    version: 0,
    createdAt: '2026-01-01T10:00:00Z',
    updatedAt: '2026-01-01T10:00:00Z',
    targets: [
      {
        id: 'stocks',
        name: 'Ações',
        targetPercentage: '40.0000',
        displayOrder: 0,
      },
      {
        id: 'fiis',
        name: 'FIIs',
        targetPercentage: '25.0000',
        displayOrder: 1,
      },
      {
        id: 'etfs',
        name: 'ETFs',
        targetPercentage: '15.0000',
        displayOrder: 2,
      },
      {
        id: 'fixed-income',
        name: 'Renda fixa',
        targetPercentage: '20.0000',
        displayOrder: 3,
      },
    ],
  }
}

function json(value: unknown, status = 200) {
  return new Response(JSON.stringify(value), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function server(
  initial: Portfolio[] = [],
  authenticated = false,
  positions: PortfolioPosition[] = [],
) {
  const state = {
    portfolios: initial,
    authenticated,
    displayName: 'Usuário fictício',
    loginMode: 'local',
    saveStatus: 200,
  }
  const fetchMock = vi.fn(async (path: string, options: RequestInit = {}) => {
    if (path === '/api/v1/session')
      return json({
        authenticated: state.authenticated,
        displayName: state.authenticated ? state.displayName : undefined,
        loginMode: state.loginMode,
        walletAvailable: true,
      })
    if (path === '/api/v1/csrf')
      return json({ headerName: 'X-CSRF-TOKEN', token: 'synthetic-csrf' })
    if (path === '/api/v1/local-session') {
      state.authenticated = true
      return new Response(null, { status: 204 })
    }
    if (path === '/api/v1/logout') {
      state.authenticated = false
      return new Response(null, { status: 204 })
    }
    if (path === '/api/v1/portfolios' && options.method === 'POST') {
      const body = JSON.parse(options.body as string) as { name: string }
      const portfolio = { ...examplePortfolio(), name: body.name }
      state.portfolios = [...state.portfolios, portfolio]
      return json(portfolio, 201)
    }
    if (path === '/api/v1/portfolios')
      return json({ portfolios: state.portfolios })
    if (path.endsWith('/simulation-snapshot')) {
      const portfolioId = path.split('/')[4]
      const portfolio =
        state.portfolios.find((item) => item.id === portfolioId) ??
        ({ ...examplePortfolio(), id: portfolioId } as ReturnType<
          typeof examplePortfolio
        >)
      return json({
        portfolioId,
        portfolioName: portfolio.name,
        portfolioVersion: portfolio.version,
        currency: 'BRL',
        capturedAt: '2026-11-11T12:00:00Z',
        totalAmount: '0.00',
        totalUnrealizedResult: '0.00',
        classes: portfolio.targets.map((target) => ({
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
      })
    }
    if (path.endsWith('/positions')) return json({ positions })
    if (path.endsWith('/targets')) {
      if (state.saveStatus !== 200) return json({}, state.saveStatus)
      const body = JSON.parse(options.body as string) as SaveTargetsRequest
      const existing = state.portfolios[0]!
      const portfolio = {
        ...existing,
        version: existing.version + 1,
        targets: body.targets.map((target, index) => ({
          ...target,
          id: target.id ?? `class-${index}`,
        })),
      }
      state.portfolios = [portfolio]
      return json(portfolio)
    }
    throw new Error(`Unexpected request: ${path}`)
  })
  vi.stubGlobal('fetch', fetchMock)
  return { state, fetchMock }
}

async function changeTargets(user: ReturnType<typeof userEvent.setup>) {
  const first = await screen.findByLabelText('Meta da classe 1')
  await user.clear(first)
  await user.type(first, '39')
  const second = screen.getByLabelText('Meta da classe 2')
  await user.clear(second)
  await user.type(second, '26')
}

function requestQuote(
  mounted: ReturnType<typeof render>,
  portfolioId: string,
  version = 1,
) {
  mounted.rerender(<SavedPortfolio active={false} />)
  mounted.rerender(
    <SavedPortfolio
      quoteRequest={{
        version,
        portfolioId,
        assetId: syntheticPosition.assetId,
      }}
    />,
  )
}

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('SavedPortfolio', () => {
  it('hides an unconfirmed initial session and recovers after rechecking ownership', async () => {
    const first = examplePortfolio()
    const second = { ...first, id: 'wallet-other-owner', name: 'Carteira B' }
    const { fetchMock } = server([first], true)
    const original = fetchMock.getMockImplementation()!
    let listReads = 0
    fetchMock.mockImplementation(async (path, options) => {
      if (path === '/api/v1/session')
        return json({
          authenticated: true,
          displayName: 'Investidor homônimo',
          loginMode: 'google',
          walletAvailable: true,
        })
      if (path === '/api/v1/portfolios')
        return json({ portfolios: ++listReads === 1 ? [first] : [second] })
      return original(path, options)
    })
    render(<SavedPortfolio active />)

    expect(await screen.findByRole('alert')).toHaveTextContent(
      /sessão mudou durante a verificação/,
    )
    expect(screen.queryByText('Investidor homônimo')).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Sair' }),
    ).not.toBeInTheDocument()
    expect(screen.queryByText('Carteira fictícia')).not.toBeInTheDocument()

    await userEvent.setup().click(
      screen.getByRole('button', {
        name: 'Verificar sessão e tentar novamente',
      }),
    )
    expect(await screen.findByText('Carteira B')).toBeVisible()
    expect(screen.getByText('Investidor homônimo')).toBeVisible()
  })

  it('opens the requested missing quote by asset ID after validating the selected portfolio', async () => {
    const user = userEvent.setup()
    const first = examplePortfolio()
    const second = {
      ...examplePortfolio(),
      id: 'synthetic-portfolio-2',
      name: 'Outra carteira',
    }
    const homonyms: PortfolioPosition[] = ['asset-one', 'asset-two'].map(
      (assetId) => ({
        assetId,
        name: 'Ativo igual',
        code: null,
        allocationClassId: 'stocks',
        allocationClassName: 'Ações',
        quantity: '1.0000000000',
        totalCost: '10.00',
        averagePrice: '10.00000000',
        latestQuote: null,
        marketValue: null,
        unrealizedResult: null,
      }),
    )
    const { fetchMock } = server([first, second], true, homonyms)
    const mounted = render(<SavedPortfolio active={false} />)
    await screen.findByText('Carteira fictícia')
    mounted.rerender(
      <SavedPortfolio
        active
        quoteRequest={{
          version: 1,
          portfolioId: second.id,
          assetId: 'asset-two',
        }}
      />,
    )
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: /Outra carteira/ }),
      ).toHaveAttribute('aria-pressed', 'true'),
    )
    expect(await screen.findByLabelText('Ativo da cotação')).toHaveValue(
      'asset-two',
    )
    expect(screen.getByLabelText('Preço da cotação (R$)')).toHaveFocus()
    expect(
      fetchMock.mock.calls.filter(([path]) => path === '/api/v1/session'),
    ).toHaveLength(4)
    expect(
      fetchMock.mock.calls.some(
        ([path, options]) =>
          path.includes('/quotes') && options?.method === 'POST',
      ),
    ).toBe(false)
    await user.click(
      screen.getByRole('button', { name: 'Ocultar formulário de cotação' }),
    )
    await user.click(screen.getByRole('button', { name: /Carteira fictícia/ }))
    await user.click(screen.getByRole('button', { name: /Outra carteira/ }))
    expect(
      screen.queryByLabelText('Preço da cotação (R$)'),
    ).not.toBeInTheDocument()
  })

  it('preserves unsaved targets on a quote shortcut until switching portfolios is confirmed', async () => {
    const first = examplePortfolio()
    const second = { ...first, id: 'wallet-2', name: 'Outra carteira' }
    server([first, second], true, [syntheticPosition])
    const confirm = vi.fn().mockReturnValue(false)
    vi.stubGlobal('confirm', confirm)
    const mounted = render(<SavedPortfolio />)
    await changeTargets(userEvent.setup())

    requestQuote(mounted, first.id)
    expect(await screen.findByLabelText('Preço da cotação (R$)')).toHaveFocus()
    expect(screen.getByLabelText('Meta da classe 1')).toHaveValue('39')
    expect(confirm).not.toHaveBeenCalled()

    requestQuote(mounted, second.id, 2)
    expect(await screen.findByLabelText('Meta da classe 1')).toHaveValue('39')
    expect(
      screen.getByRole('button', { name: /Carteira fictícia/ }),
    ).toHaveAttribute('aria-pressed', 'true')
    expect(
      screen.queryByLabelText('Preço da cotação (R$)'),
    ).not.toBeInTheDocument()
    expect(confirm).toHaveBeenCalledOnce()

    confirm.mockReturnValue(true)
    requestQuote(mounted, second.id, 3)
    expect(await screen.findByLabelText('Preço da cotação (R$)')).toHaveFocus()
    expect(
      screen.getByRole('button', { name: /Outra carteira/ }),
    ).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByLabelText('Meta da classe 1')).toHaveValue('40,0000')
  })

  it('keeps drafts hidden until a failed quote shortcut recheck recovers', async () => {
    const first = examplePortfolio()
    const { fetchMock } = server([first], true, [syntheticPosition])
    const mounted = render(<SavedPortfolio />)
    await draftPurchase()
    fireEvent.click(
      screen.getByRole('button', { name: 'Adicionar cotação manual' }),
    )
    fireEvent.change(screen.getByLabelText('Ativo da cotação'), {
      target: { value: syntheticPosition.assetId },
    })
    fireEvent.change(screen.getByLabelText('Preço da cotação (R$)'), {
      target: { value: '21,35' },
    })
    const original = fetchMock.getMockImplementation()!
    let listReads = 0
    let finishCheck!: (value: Response) => void
    fetchMock.mockImplementation((path, options) => {
      if (path === '/api/v1/portfolios' && ++listReads === 2)
        return new Promise<Response>((resolve) => {
          finishCheck = resolve
        })
      return original(path, options)
    })

    requestQuote(mounted, first.id)
    await waitFor(() => expect(finishCheck).toBeDefined())
    expect(screen.queryByLabelText('Quantidade')).not.toBeInTheDocument()
    expect(screen.queryByText('Usuário fictício')).not.toBeInTheDocument()
    await act(async () => finishCheck(json({}, 503)))
    await screen.findByRole('alert')
    expect(screen.queryByLabelText('Quantidade')).not.toBeInTheDocument()
    expect(screen.queryByText('Usuário fictício')).not.toBeInTheDocument()
    fireEvent.click(checkSessionButton())
    expect(await screen.findByLabelText('Quantidade')).toHaveValue('3')
    const price = await screen.findByLabelText('Preço da cotação (R$)')
    expect(price).toHaveFocus()
    expect(price).toHaveValue('21,35')
  })

  it('opens the requested second portfolio after explicitly retrying a failed quote shortcut', async () => {
    const first = examplePortfolio()
    const second = { ...first, id: 'wallet-2', name: 'Outra carteira' }
    const { fetchMock } = server([first, second], true, [syntheticPosition])
    const mounted = render(<SavedPortfolio />)
    await draftPurchase()
    fetchMock.mockResolvedValueOnce(json({}, 503))
    requestQuote(mounted, second.id)
    await screen.findByRole('alert')
    fireEvent.click(checkSessionButton())

    expect(
      await screen.findByRole('button', { name: /Outra carteira/ }),
    ).toHaveAttribute('aria-pressed', 'true')
    expect(await screen.findByLabelText('Ativo da cotação')).toHaveValue(
      syntheticPosition.assetId,
    )
    expect(screen.getByLabelText('Preço da cotação (R$)')).toHaveFocus()
    expect(screen.getByLabelText('Quantidade')).toHaveValue('')
    fireEvent.click(screen.getByRole('button', { name: /Carteira fictícia/ }))
    expect(screen.getByLabelText('Quantidade')).toHaveValue('3')
    expect(
      fetchMock.mock.calls.some(([, options]) => options?.method === 'POST'),
    ).toBe(false)
  })

  it.each(['success', 'another 503', 'identity change'])(
    'rechecks a pending quote shortcut when the browser tab becomes visible after a 503 (%s)',
    async (outcome) => {
      const first = examplePortfolio()
      const second = { ...first, id: 'wallet-2', name: 'Outra carteira' }
      const { state, fetchMock } = server([first, second], true, [
        syntheticPosition,
      ])
      const mounted = render(<SavedPortfolio />)
      await draftPurchase()
      const original = fetchMock.getMockImplementation()!
      let listReads = 0
      fetchMock.mockImplementation(async (path, options) => {
        if (path === '/api/v1/portfolios') {
          listReads++
          if (listReads === 2 || (listReads === 4 && outcome === 'another 503'))
            return json({}, 503)
        }
        return original(path, options)
      })
      requestQuote(mounted, second.id)
      await screen.findByRole('alert')
      const visibility = vi.spyOn(document, 'visibilityState', 'get')
      visibility.mockReturnValue('hidden')
      fireEvent(document, new Event('visibilitychange'))
      if (outcome === 'identity change') state.displayName = 'Outro titular'
      visibility.mockReturnValue('visible')
      fireEvent(document, new Event('visibilitychange'))
      if (outcome === 'another 503') {
        await waitFor(() => expect(listReads).toBe(4))
        await waitFor(() => expect(checkSessionButton()).toBeEnabled())
        fireEvent.click(checkSessionButton())
      }
      const destination = await screen.findByRole('button', {
        name: /Outra carteira/,
      })
      if (outcome === 'identity change') {
        expect(destination).toHaveAttribute('aria-pressed', 'false')
        expect(screen.getByLabelText('Quantidade')).toHaveValue('')
        expect(
          screen.queryByLabelText('Preço da cotação (R$)'),
        ).not.toBeInTheDocument()
      } else {
        expect(destination).toHaveAttribute('aria-pressed', 'true')
        expect(await screen.findByLabelText('Ativo da cotação')).toHaveValue(
          syntheticPosition.assetId,
        )
        expect(screen.getByLabelText('Preço da cotação (R$)')).toHaveFocus()
      }
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      expect(
        fetchMock.mock.calls.some(([, options]) => options?.method === 'POST'),
      ).toBe(false)
    },
  )

  it.each([
    'logout',
    'identity change',
    'unavailable portfolio',
    'cancelled request',
  ])('discards a failed quote shortcut after %s', async (outcome) => {
    const first = examplePortfolio()
    const second = { ...first, id: 'wallet-2', name: 'Outra carteira' }
    const { state, fetchMock } = server([first, second], true, [
      syntheticPosition,
    ])
    const mounted = render(<SavedPortfolio />)
    await draftPurchase()
    fetchMock.mockResolvedValueOnce(json({}, 503))
    requestQuote(mounted, second.id)
    await screen.findByRole('alert')
    if (outcome === 'logout') state.authenticated = false
    if (outcome === 'identity change') state.displayName = 'Outro titular'
    if (outcome === 'unavailable portfolio') state.portfolios = [first]
    if (outcome === 'cancelled request') mounted.rerender(<SavedPortfolio />)
    fireEvent.click(checkSessionButton())

    if (outcome === 'logout') {
      fireEvent.click(
        await screen.findByRole('button', {
          name: 'Entrar com usuário fictício',
        }),
      )
    }
    if (outcome === 'unavailable portfolio') {
      expect(await screen.findByRole('alert')).toHaveTextContent(
        'Carteira não disponível',
      )
      state.portfolios = [first, second]
      fireEvent.click(checkSessionButton())
    }
    await screen.findByRole('heading', { name: syntheticPosition.name })
    expect(
      screen.getByRole('button', { name: /Carteira fictícia/ }),
    ).toHaveAttribute('aria-pressed', 'true')
    expect(
      screen.queryByLabelText('Preço da cotação (R$)'),
    ).not.toBeInTheDocument()
  })

  it('clears a failed quote shortcut warning after tab recovery without reopening the cancelled destination', async () => {
    const first = examplePortfolio()
    const second = { ...first, id: 'wallet-2', name: 'Outra carteira' }
    const { fetchMock } = server([first, second], true, [syntheticPosition])
    const mounted = render(<SavedPortfolio />)
    await draftPurchase()
    fetchMock.mockResolvedValueOnce(json({}, 503))
    requestQuote(mounted, second.id)
    expect(await screen.findByRole('alert')).toHaveTextContent(
      /Tente novamente/,
    )

    const previous = {
      version: 1,
      portfolioId: second.id,
      assetId: syntheticPosition.assetId,
    }
    mounted.rerender(<SavedPortfolio active={false} quoteRequest={previous} />)
    mounted.rerender(<SavedPortfolio quoteRequest={previous} />)
    await screen.findByRole('heading', { name: syntheticPosition.name })
    expect(screen.getByLabelText('Quantidade')).toHaveValue('3')
    expect(
      screen.queryByLabelText('Preço da cotação (R$)'),
    ).not.toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', {
        name: 'Verificar sessão e tentar novamente',
      }),
    ).not.toBeInTheDocument()
  })

  it('does not switch portfolios if a quote shortcut is withdrawn during verification', async () => {
    const first = examplePortfolio()
    const second = { ...first, id: 'wallet-2', name: 'Outra carteira' }
    const { fetchMock } = server([first, second], true, [syntheticPosition])
    const mounted = render(<SavedPortfolio />)
    await draftPurchase()
    const original = fetchMock.getMockImplementation()!
    let finish!: () => void
    fetchMock.mockImplementationOnce(
      (path, options) =>
        new Promise<Response>((resolve) => {
          finish = () => void original(path, options).then(resolve)
        }),
    )
    requestQuote(mounted, second.id)
    mounted.rerender(<SavedPortfolio />)
    await act(async () => finish())

    expect(await screen.findByLabelText('Quantidade')).toHaveValue('3')
    expect(
      screen.queryByLabelText('Preço da cotação (R$)'),
    ).not.toBeInTheDocument()
  })

  it.each(['identity', 'portfolio ID'])(
    'drops private drafts when the quote shortcut confirms a different %s',
    async (change) => {
      const first = examplePortfolio()
      const { state } = server([first], true, [syntheticPosition])
      const mounted = render(<SavedPortfolio />)
      await draftPurchase()
      fireEvent.change(screen.getByLabelText('Nome da classe 1'), {
        target: { value: 'Meta não salva' },
      })
      if (change === 'identity') state.displayName = 'Outro titular'
      else state.portfolios = [{ ...first, id: 'another-wallet' }]

      requestQuote(mounted, state.portfolios[0]!.id)
      expect(
        await screen.findByLabelText('Preço da cotação (R$)'),
      ).toHaveFocus()
      expect(screen.getByLabelText('Quantidade')).toHaveValue('')
      expect(screen.getByLabelText('Nome da classe 1')).toHaveValue('Ações')
    },
  )

  it('hides previous portfolio data if the quote request loses its session', async () => {
    const { state } = server([examplePortfolio()], true)
    const mounted = render(<SavedPortfolio active={false} />)
    await screen.findByText('Carteira fictícia')
    state.authenticated = false
    mounted.rerender(
      <SavedPortfolio
        active
        quoteRequest={{
          version: 1,
          portfolioId: 'synthetic-portfolio-1',
          assetId: 'asset-one',
        }}
      />,
    )
    expect(
      await screen.findByRole('button', {
        name: 'Entrar com usuário fictício',
      }),
    ).toBeVisible()
    expect(screen.queryByText('Carteira fictícia')).not.toBeInTheDocument()
    expect(
      screen.queryByLabelText('Preço da cotação (R$)'),
    ).not.toBeInTheDocument()
  })

  it('does not open a quote for a portfolio or asset absent from the fresh owner list and positions', async () => {
    const first = examplePortfolio()
    const { fetchMock } = server([first], true)
    const requested = render(<SavedPortfolio active={false} />)
    await screen.findByText('Carteira fictícia')
    requested.rerender(
      <SavedPortfolio
        active
        quoteRequest={{
          version: 1,
          portfolioId: 'removed-wallet',
          assetId: 'asset-one',
        }}
      />,
    )
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Carteira não disponível',
    )
    expect(
      screen.queryByLabelText('Preço da cotação (R$)'),
    ).not.toBeInTheDocument()
    requested.rerender(
      <SavedPortfolio
        active
        quoteRequest={{
          version: 2,
          portfolioId: first.id,
          assetId: 'removed-asset',
        }}
      />,
    )
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'posição solicitada não precisa mais de cotação ou não está disponível',
    )
    expect(
      screen.queryByLabelText('Preço da cotação (R$)'),
    ).not.toBeInTheDocument()
    expect(
      fetchMock.mock.calls.some(
        ([path, options]) =>
          path.includes('/quotes') && options?.method === 'POST',
      ),
    ).toBe(false)
  })

  it('opens the selected portfolio in the simulator only after targets are saved', async () => {
    const user = userEvent.setup()
    server([examplePortfolio()], true)
    const onOpenSimulator = vi.fn()
    render(<SavedPortfolio onOpenSimulator={onOpenSimulator} />)
    const shortcut = await screen.findByRole('button', {
      name: 'Simular aporte com esta carteira',
    })
    expect(shortcut).toBeEnabled()
    await user.click(shortcut)
    expect(onOpenSimulator).toHaveBeenCalledWith('synthetic-portfolio-1')

    await changeTargets(user)
    expect(shortcut).toBeDisabled()
    expect(onOpenSimulator).toHaveBeenCalledTimes(1)
  })

  it('keeps logout available after an initial list failure', async () => {
    const user = userEvent.setup()
    const { fetchMock } = server([examplePortfolio()], true)
    const original = fetchMock.getMockImplementation()!
    fetchMock.mockImplementation((path, options) =>
      path === '/api/v1/portfolios'
        ? Promise.resolve(json({}, 500))
        : original(path, options),
    )

    render(<SavedPortfolio />)
    await screen.findByRole('alert')
    await user.click(screen.getByRole('button', { name: 'Sair' }))
    expect(await screen.findByText(/Sessão encerrada/)).toBeVisible()
    expect(
      screen.getByRole('button', { name: 'Entrar com usuário fictício' }),
    ).toBeVisible()
    expect(
      screen.queryByLabelText('Nome da nova carteira'),
    ).not.toBeInTheDocument()
  })

  it.each([403, 500, 'network'])(
    'does not mistake an initial list failure (%s) for an empty wallet and can recover',
    async (failure) => {
      const user = userEvent.setup()
      const { fetchMock } = server([examplePortfolio()], true)
      const original = fetchMock.getMockImplementation()!
      let rejectFirstList = true
      fetchMock.mockImplementation(async (path, options) => {
        if (path === '/api/v1/portfolios' && rejectFirstList) {
          rejectFirstList = false
          if (failure === 'network') throw new TypeError('Network unavailable')
          return json({}, failure as number)
        }
        return original(path, options)
      })

      render(<SavedPortfolio />)
      expect(await screen.findByRole('alert')).toBeVisible()
      expect(
        screen.queryByText(/Nenhuma carteira salva ainda/),
      ).not.toBeInTheDocument()
      expect(
        screen.queryByRole('button', { name: 'Criar carteira' }),
      ).not.toBeInTheDocument()
      expect(
        screen.queryByLabelText('Nome da nova carteira'),
      ).not.toBeInTheDocument()

      await user.click(
        screen.getByRole('button', {
          name: 'Verificar sessão e tentar novamente',
        }),
      )
      expect(
        await screen.findByRole('heading', {
          name: 'Metas de Carteira fictícia',
        }),
      ).toBeVisible()
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    },
  )

  it('hides the wallet while checking a visible tab and clears it after a logout elsewhere', async () => {
    const { fetchMock, state } = server([examplePortfolio()], true)
    const visibility = vi.spyOn(document, 'visibilityState', 'get')
    const addEventListener = vi.spyOn(document, 'addEventListener')
    const original = fetchMock.getMockImplementation()!
    let finishSession: (() => void) | undefined
    render(<SavedPortfolio />)
    await screen.findByRole('heading', { name: 'Metas de Carteira fictícia' })
    await waitFor(() =>
      expect(addEventListener).toHaveBeenCalledWith(
        'visibilitychange',
        expect.any(Function),
      ),
    )

    fetchMock.mockImplementation((path, options = {}) => {
      if (path !== '/api/v1/session') return original(path, options)
      return new Promise<Response>((resolve) => {
        finishSession = () => void original(path, options).then(resolve)
      })
    })
    state.authenticated = false
    visibility.mockReturnValue('hidden')
    fireEvent(document, new Event('visibilitychange'))
    expect(
      fetchMock.mock.calls.filter(([path]) => path === '/api/v1/session'),
    ).toHaveLength(2)

    visibility.mockReturnValue('visible')
    fireEvent(document, new Event('visibilitychange'))
    await screen.findByText('Verificando sua sessão…')
    expect(screen.queryByText('Carteira fictícia')).not.toBeInTheDocument()
    expect(finishSession).toBeDefined()
    await act(async () => finishSession?.())

    expect(
      await screen.findByRole('button', {
        name: 'Entrar com usuário fictício',
      }),
    ).toBeVisible()
    expect(screen.queryByLabelText('Meta da classe 1')).not.toBeInTheDocument()
    fireEvent(document, new Event('visibilitychange'))
    expect(
      fetchMock.mock.calls.filter(([path]) => path === '/api/v1/session'),
    ).toHaveLength(3)
  })

  it('preserves an edited draft only while its portfolio is still owned', async () => {
    const user = userEvent.setup()
    const { state } = server([examplePortfolio()], true)
    const rendered = render(<SavedPortfolio />)
    const first = await screen.findByLabelText('Meta da classe 1')
    await user.clear(first)
    await user.type(first, '39')

    rendered.rerender(<SavedPortfolio active={false} />)
    rendered.rerender(<SavedPortfolio active />)
    expect(await screen.findByLabelText('Meta da classe 1')).toHaveValue('39')
    expect(screen.getByText('Alterações ainda não salvas.')).toBeVisible()

    state.portfolios = [
      { ...examplePortfolio(), id: 'different-wallet', name: 'Outra carteira' },
    ]
    rendered.rerender(<SavedPortfolio active={false} />)
    rendered.rerender(<SavedPortfolio active />)
    expect(
      await screen.findByRole('heading', { name: 'Metas de Outra carteira' }),
    ).toBeVisible()
    expect(screen.getByLabelText('Meta da classe 1')).toHaveValue('40,0000')
    expect(screen.queryByText('Carteira fictícia')).not.toBeInTheDocument()
  })

  it('waits for an in-flight save instead of aborting it to recheck session', async () => {
    const user = userEvent.setup()
    const { fetchMock } = server([examplePortfolio()], true)
    const original = fetchMock.getMockImplementation()!
    let finishSave: (() => void) | undefined
    let saveSignal: AbortSignal | null | undefined
    fetchMock.mockImplementation((path, options = {}) => {
      if (!path.endsWith('/targets')) return original(path, options)
      saveSignal = options.signal
      return new Promise<Response>((resolve) => {
        finishSave = () => void original(path, options).then(resolve)
      })
    })
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
    render(<SavedPortfolio />)
    await changeTargets(user)
    await user.click(screen.getByRole('button', { name: 'Salvar metas' }))
    await waitFor(() => expect(finishSave).toBeDefined())

    fireEvent(document, new Event('visibilitychange'))
    expect(screen.queryByText('Carteira fictícia')).not.toBeInTheDocument()
    expect(saveSignal?.aborted).toBe(false)
    expect(
      fetchMock.mock.calls.filter(([path]) => path === '/api/v1/session'),
    ).toHaveLength(2)
    await act(async () => finishSave?.())

    expect(await screen.findByLabelText('Meta da classe 1')).toHaveValue(
      '39,0000',
    )
    expect(
      screen.getByText(/Metas salvas\. Elas estarão disponíveis/),
    ).toBeVisible()
    expect(
      fetchMock.mock.calls.filter(([path]) => path === '/api/v1/session'),
    ).toHaveLength(4)
  })

  it('updates the empty allocation panel only after the first class is saved', async () => {
    const user = userEvent.setup()
    server([{ ...examplePortfolio(), targets: [] }], true)
    render(<SavedPortfolio />)
    const empty = await screen.findByText(
      'Defina classes e metas nesta carteira.',
    )
    const save = screen.getByRole('button', { name: 'Salvar metas' })
    expect(save).toBeDisabled()
    expect(screen.queryByRole('figure')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Adicionar classe' }))
    await user.type(screen.getByLabelText('Nome da classe 1'), 'Reserva')
    expect(save).toHaveAccessibleDescription(
      /soma das metas deve ser exatamente 100%/,
    )
    expect(save).toBeDisabled()
    const target = screen.getByLabelText('Meta da classe 1')
    await user.clear(target)
    await user.type(target, '100')
    expect(save).toHaveAccessibleDescription(/Metas somam 100%/)
    expect(save).toBeEnabled()
    expect(empty).toBeVisible()
    await user.click(save)
    const saved = await screen.findByRole('heading', { name: 'Reserva' })
    expect(saved.closest('li')).toHaveTextContent('Meta: 100,0000%')
    expect(empty).not.toBeInTheDocument()
    expect(screen.queryByRole('figure')).not.toBeInTheDocument()
  })

  it('focuses the new class name and associates validation with the save control', async () => {
    const user = userEvent.setup()
    server([examplePortfolio()], true)
    render(<SavedPortfolio />)
    const add = await screen.findByRole('button', { name: 'Adicionar classe' })
    add.focus()
    await user.keyboard('{Enter}')

    const name = screen.getByLabelText('Nome da classe 5')
    expect(name).toHaveFocus()
    const feedback = screen.getByRole('status', { name: 'Validação das metas' })
    expect(feedback).toHaveTextContent('Cada classe precisa de um nome')
    const save = screen.getByRole('button', { name: 'Salvar metas' })
    expect(save).toBeDisabled()
    expect(save).toHaveAccessibleDescription(/Cada classe precisa de um nome/)

    await user.type(name, 'Caixa fictício')
    expect(feedback).toHaveTextContent('Metas somam 100%')
    expect(save).toBeEnabled()
  })

  it('focuses the next class name after removal, or the previous name at the end', async () => {
    const user = userEvent.setup()
    server([examplePortfolio()], true)
    render(<SavedPortfolio />)
    const removeSecond = await screen.findByRole('button', {
      name: 'Remover classe 2',
    })
    removeSecond.focus()
    await user.keyboard('{Enter}')

    expect(screen.getByLabelText('Nome da classe 2')).toHaveValue('ETFs')
    expect(screen.getByLabelText('Nome da classe 2')).toHaveFocus()

    const removeLast = screen.getByRole('button', { name: 'Remover classe 3' })
    removeLast.focus()
    await user.keyboard(' ')
    expect(screen.getByLabelText('Nome da classe 2')).toHaveFocus()
    expect(screen.queryByLabelText('Nome da classe 3')).not.toBeInTheDocument()
  })

  describe('restoring saved classes', () => {
    const restoreStocks = () =>
      screen.getByRole('button', { name: 'Restaurar classe Ações' })

    async function removeStocks() {
      fireEvent.click(
        await screen.findByRole('button', { name: 'Remover classe 1' }),
      )
    }

    function edit(label: string, value: string) {
      fireEvent.change(screen.getByLabelText(label), { target: { value } })
    }

    it('restores the saved ID after a class-in-use rejection and submits only on explicit save', async () => {
      const user = userEvent.setup()
      const portfolio = { ...examplePortfolio(), version: 7 }
      const { fetchMock } = server([portfolio], true, [syntheticPosition])
      const original = fetchMock.getMockImplementation()!
      const writes: SaveTargetsRequest[] = []
      fetchMock.mockImplementation(async (path, options) => {
        if (path.endsWith('/targets')) {
          const body = JSON.parse(String(options?.body)) as SaveTargetsRequest
          writes.push(body)
          if (!body.targets.some(({ id }) => id === 'stocks'))
            return json({ code: 'allocation-class-in-use' }, 409)
        }
        return original(path, options)
      })
      render(<SavedPortfolio />)
      await removeStocks()
      edit('Nome da classe 1', 'FIIs locais')
      edit('Meta da classe 1', '65')
      const save = screen.getByRole('button', { name: 'Salvar metas' })
      fireEvent.click(save)
      expect(restoreStocks()).toBeDisabled()
      expect(await screen.findByRole('alert')).toHaveTextContent(
        /classes que possuem ativos/,
      )
      const restore = restoreStocks()
      restore.focus()
      await user.keyboard('{Enter}')

      const restored = screen.getByLabelText('Nome da classe 1')
      expect(restored).toHaveFocus()
      expect(restored).toHaveValue('Ações')
      expect(screen.getByLabelText('Meta da classe 1')).toHaveValue('40,0000')
      expect(screen.getByLabelText('Nome da classe 2')).toHaveValue(
        'FIIs locais',
      )
      expect(screen.getByLabelText('Meta da classe 2')).toHaveValue('65')
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      expect(restore).not.toBeInTheDocument()
      expect(writes).toHaveLength(1)
      expect(save).toBeDisabled()
      edit('Meta da classe 2', '25')
      fireEvent.click(save)
      expect(await screen.findByText(/Metas salvas\./)).toBeVisible()
      expect(writes).toHaveLength(2)
      expect(writes[1]).toEqual({
        expectedVersion: 7,
        targets: [
          portfolio.targets[0],
          { ...portfolio.targets[1], name: 'FIIs locais' },
          ...portfolio.targets.slice(2),
        ],
      })
    })

    it('preserves unrelated edits when restoring before saving after a quote shortcut', async () => {
      const first = examplePortfolio()
      const { fetchMock } = server([first], true, [syntheticPosition])
      const mounted = render(<SavedPortfolio />)
      await removeStocks()
      fireEvent.click(screen.getByRole('button', { name: 'Remover classe 1' }))
      edit('Nome da classe 1', 'ETFs locais')
      requestQuote(mounted, first.id)
      expect(
        await screen.findByLabelText('Preço da cotação (R$)'),
      ).toHaveFocus()
      fireEvent.click(
        screen.getByRole('button', { name: 'Restaurar classe FIIs' }),
      )
      expect(screen.getByLabelText('Nome da classe 1')).toHaveValue('FIIs')
      fireEvent.click(restoreStocks())
      expect(screen.getByLabelText('Nome da classe 1')).toHaveValue('Ações')
      expect(screen.getByLabelText('Nome da classe 2')).toHaveValue('FIIs')
      expect(screen.getByLabelText('Nome da classe 3')).toHaveValue(
        'ETFs locais',
      )
      expect(
        screen.queryByRole('button', { name: /Restaurar classe/ }),
      ).not.toBeInTheDocument()
      expect(
        fetchMock.mock.calls.some(([path]) => path.endsWith('/targets')),
      ).toBe(false)
    })

    it('keeps a same-name row separate and guides the user before restoring the original', async () => {
      server([examplePortfolio()], true)
      render(<SavedPortfolio />)
      await removeStocks()
      fireEvent.click(screen.getByRole('button', { name: 'Adicionar classe' }))
      edit('Nome da classe 4', '  AÇÕES  ')
      expect(restoreStocks()).toBeDisabled()
      expect(restoreStocks()).toHaveAccessibleDescription(
        /classe 4.*renomeie ou remova/i,
      )
      expect(screen.getByLabelText('Nome da classe 4')).toHaveValue('  AÇÕES  ')
      edit('Nome da classe 4', 'Reserva')
      fireEvent.click(restoreStocks())
      expect(screen.getByLabelText('Nome da classe 1')).toHaveValue('Ações')
      expect(screen.getByLabelText('Nome da classe 5')).toHaveValue('Reserva')
      expect(screen.getByLabelText('Meta da classe 5')).toHaveValue('0')
      expect(screen.getByRole('button', { name: 'Salvar metas' })).toBeEnabled()
    })

    it('requires space for the restored class at the twenty-row limit', async () => {
      const portfolio = examplePortfolio()
      for (let index = 4; index < 20; index++)
        portfolio.targets.push({
          id: `extra-${index}`,
          name: `Classe extra ${index}`,
          targetPercentage: '0.0000',
          displayOrder: index,
        })
      server([portfolio], true)
      render(<SavedPortfolio />)
      await removeStocks()
      fireEvent.click(screen.getByRole('button', { name: 'Adicionar classe' }))
      expect(restoreStocks()).toBeDisabled()
      expect(restoreStocks()).toHaveAccessibleDescription(/20 classes.*remova/i)
      fireEvent.click(screen.getByRole('button', { name: 'Remover classe 20' }))
      fireEvent.click(restoreStocks())
      expect(screen.getByLabelText('Nome da classe 1')).toHaveFocus()
      expect(screen.getAllByLabelText(/^Nome da classe /)).toHaveLength(20)
    })

    it('still permits saving the removal of an unlinked class', async () => {
      const { state } = server([examplePortfolio()], true)
      render(<SavedPortfolio />)
      await removeStocks()
      expect(restoreStocks()).toBeEnabled()
      edit('Meta da classe 1', '65')
      fireEvent.click(screen.getByRole('button', { name: 'Salvar metas' }))
      await screen.findByText(/Metas salvas\./)
      expect(state.portfolios[0]!.targets.map(({ id }) => id)).toEqual([
        'fiis',
        'etfs',
        'fixed-income',
      ])
      expect(
        screen.queryByRole('button', { name: /Restaurar classe/ }),
      ).not.toBeInTheDocument()
    })

    it('blocks a stale draft when a newer version arrives before any save attempt', async () => {
      const first = examplePortfolio()
      const { state, fetchMock } = server([first], true)
      const mounted = render(<SavedPortfolio />)
      await removeStocks()
      edit('Meta da classe 1', '65')
      expect(screen.getByRole('button', { name: 'Salvar metas' })).toBeEnabled()

      mounted.rerender(<SavedPortfolio active={false} />)
      state.portfolios = [{ ...first, version: 1 }]
      mounted.rerender(<SavedPortfolio />)
      expect(await screen.findByLabelText('Meta da classe 1')).toHaveValue('65')
      expect(restoreStocks()).toBeDisabled()
      const save = screen.getByRole('button', { name: 'Salvar metas' })
      expect(save).toBeDisabled()
      expect(save).toHaveAccessibleDescription(/metas mudaram.*recarregue/i)
      await act(async () => {
        fireEvent.submit(save.closest('form')!)
      })
      expect(
        fetchMock.mock.calls.some(([path]) => path.endsWith('/targets')),
      ).toBe(false)

      fireEvent.click(
        screen.getByRole('button', { name: 'Descartar rascunho e recarregar' }),
      )
      await screen.findByText(/Carteira recarregada/)
      expect(screen.getByLabelText('Nome da classe 1')).toHaveValue('Ações')
      edit('Nome da classe 1', 'Ações locais')
      expect(screen.getByRole('button', { name: 'Salvar metas' })).toBeEnabled()
    })

    it('does not restore from a stale version or bypass a version conflict', async () => {
      const first = examplePortfolio()
      const { state } = server([first], true, [syntheticPosition])
      state.saveStatus = 409
      const mounted = render(<SavedPortfolio />)
      await removeStocks()
      edit('Meta da classe 1', '65')
      fireEvent.click(screen.getByRole('button', { name: 'Salvar metas' }))
      expect(await screen.findByRole('alert')).toHaveTextContent(/outra sessão/)
      expect(restoreStocks()).toBeDisabled()
      state.portfolios = [{ ...first, version: 1 }]
      requestQuote(mounted, first.id)
      await screen.findByLabelText('Preço da cotação (R$)')
      expect(restoreStocks()).toBeDisabled()
      expect(
        screen.getByRole('button', { name: 'Salvar metas' }),
      ).toBeDisabled()
    })

    it.each(['portfolio', 'identity'])(
      'drops removed classes when a shortcut changes the %s',
      async (change) => {
        const first = examplePortfolio()
        const second = { ...first, id: 'wallet-2', name: 'Outra carteira' }
        const { state } = server([first, second], true, [syntheticPosition])
        vi.stubGlobal('confirm', () => true)
        const mounted = render(<SavedPortfolio />)
        await removeStocks()
        expect(restoreStocks()).toBeEnabled()
        if (change === 'identity') state.displayName = 'Outro titular'
        requestQuote(mounted, change === 'portfolio' ? second.id : first.id)
        await screen.findByLabelText('Preço da cotação (R$)')
        expect(
          screen.queryByRole('button', { name: /Restaurar classe/ }),
        ).not.toBeInTheDocument()
        expect(screen.getByLabelText('Nome da classe 1')).toHaveValue('Ações')
      },
    )
  })

  it('keeps removal disabled when only one class remains', async () => {
    server(
      [
        {
          ...examplePortfolio(),
          targets: [
            {
              id: 'stocks',
              name: 'Ações',
              targetPercentage: '100.0000',
              displayOrder: 0,
            },
          ],
        },
      ],
      true,
    )
    render(<SavedPortfolio />)

    expect(
      await screen.findByRole('button', { name: 'Remover classe 1' }),
    ).toBeDisabled()
  })

  it('does not expose the previous wallet after a session refresh whose ownership list fails', async () => {
    const user = userEvent.setup()
    const { fetchMock, state } = server([examplePortfolio()], true)
    const original = fetchMock.getMockImplementation()!
    let failList = false
    fetchMock.mockImplementation(async (path, options = {}) => {
      if (path === '/api/v1/session' && failList)
        return json({
          authenticated: true,
          displayName: 'Outra sessão fictícia',
          loginMode: 'local',
          walletAvailable: true,
        })
      if (path === '/api/v1/portfolios' && failList) return json({}, 403)
      return original(path, options)
    })
    render(<SavedPortfolio />)
    await changeTargets(user)
    state.saveStatus = 403
    await user.click(screen.getByRole('button', { name: 'Salvar metas' }))
    await screen.findByRole('alert')
    failList = true
    await user.click(
      screen.getByRole('button', {
        name: 'Verificar sessão e tentar novamente',
      }),
    )
    await waitFor(() => expect(checkSessionButton()).toBeEnabled())
    expect(
      screen.queryByRole('button', { name: 'Entrar com usuário fictício' }),
    ).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Meta da classe 1')).not.toBeInTheDocument()
    expect(
      screen.queryByRole('heading', { name: 'Metas de Carteira fictícia' }),
    ).not.toBeInTheDocument()
    expect(screen.queryByText('Outra sessão fictícia')).not.toBeInTheDocument()
  })

  it('requires an explicit discard before switching or creating a portfolio with unsaved targets', async () => {
    const user = userEvent.setup()
    const { fetchMock } = server(
      [
        examplePortfolio(),
        {
          ...examplePortfolio(),
          id: 'synthetic-portfolio-2',
          name: 'Segundo cenário',
        },
      ],
      true,
    )
    const confirm = vi.fn().mockReturnValue(false)
    vi.stubGlobal('confirm', confirm)
    render(<SavedPortfolio />)
    await changeTargets(user)
    await user.click(screen.getByRole('button', { name: /Segundo cenário/ }))
    expect(confirm).toHaveBeenCalledOnce()
    expect(screen.getByLabelText('Meta da classe 1')).toHaveValue('39')
    await user.type(
      screen.getByLabelText('Nome da nova carteira'),
      'Terceiro cenário',
    )
    await user.click(screen.getByRole('button', { name: 'Criar carteira' }))
    expect(confirm).toHaveBeenCalledTimes(2)
    expect(
      fetchMock.mock.calls.some(([, options]) => options?.method === 'POST'),
    ).toBe(false)
    confirm.mockReturnValue(true)
    await user.click(screen.getByRole('button', { name: /Segundo cenário/ }))
    expect(
      screen.getByRole('heading', { name: 'Metas de Segundo cenário' }),
    ).toBeInTheDocument()
    expect(screen.getByLabelText('Meta da classe 1')).toHaveValue('40,0000')
  })

  it('returns to login when the initial portfolio load has an expired session', async () => {
    const { fetchMock } = server([examplePortfolio()], true)
    const original = fetchMock.getMockImplementation()!
    fetchMock.mockImplementation(async (path, options = {}) =>
      path === '/api/v1/portfolios' ? json({}, 401) : original(path, options),
    )
    render(<SavedPortfolio />)
    expect(
      await screen.findByRole('button', {
        name: 'Entrar com usuário fictício',
      }),
    ).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('sessão expirou')
    expect(
      screen.queryByRole('button', { name: 'Criar carteira' }),
    ).not.toBeInTheDocument()
  })

  it('keeps the public demo honest when saved wallets are disabled', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      json({
        authenticated: false,
        loginMode: 'demo',
        walletAvailable: false,
      }),
    )
    vi.stubGlobal('fetch', fetchMock)
    render(<SavedPortfolio />)

    expect(
      await screen.findByRole('heading', {
        name: 'Explore a demonstração sem criar uma conta.',
      }),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Criar carteira' }),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole('link', { name: 'Entrar com Google' }),
    ).not.toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledOnce()
  })

  it('uses the configured Google authorization endpoint without storing tokens', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        json({
          authenticated: false,
          loginMode: 'google',
          walletAvailable: true,
        }),
      ),
    )
    render(<SavedPortfolio />)

    expect(
      await screen.findByRole('link', { name: 'Entrar com Google' }),
    ).toHaveAttribute('href', '/oauth2/authorization/google')
    expect(
      screen.queryByRole('button', { name: 'Entrar com usuário fictício' }),
    ).not.toBeInTheDocument()
  })

  async function confirmWallet(
    fetchMock: ReturnType<typeof server>['fetchMock'],
    start: () => void,
  ) {
    const original = fetchMock.getMockImplementation()!
    let reads = 0
    let finishList!: () => void
    fetchMock.mockImplementation(async (path, options) => {
      if (path === '/api/v1/portfolios' && ++reads === 2)
        await new Promise<void>((resolve) => {
          finishList = resolve
        })
      return original(path, options)
    })
    start()
    await waitFor(() => expect(finishList).toBeDefined())
    expect(screen.getByText('Verificando sua sessão…')).toBeVisible()
    expect(
      screen.queryByLabelText('Nome da nova carteira'),
    ).not.toBeInTheDocument()
    await act(async () => finishList())
  }

  it('keeps the first portfolio name after confirming an empty local wallet on return', async () => {
    const { state, fetchMock } = server([], true)
    const mounted = render(<SavedPortfolio />)
    const name = '  Primeiro cenário  '
    fireEvent.change(await screen.findByLabelText('Nome da nova carteira'), {
      target: { value: name },
    })
    mounted.rerender(<SavedPortfolio active={false} />)
    await confirmWallet(fetchMock, () =>
      mounted.rerender(<SavedPortfolio active />),
    )
    expect(await screen.findByLabelText('Nome da nova carteira')).toHaveValue(
      name,
    )
    expect(
      fetchMock.mock.calls.some(([, init]) => init?.method === 'POST'),
    ).toBe(false)

    fireEvent.click(screen.getByRole('button', { name: 'Criar carteira' }))
    await screen.findByRole('heading', { name: 'Metas de Primeiro cenário' })
    expect(state.portfolios).toMatchObject([{ name: name.trim() }])
    expect(screen.getByLabelText('Nome da nova carteira')).toHaveValue('')
  })

  it.each([
    { status: 403, existing: false, keepName: false },
    { status: 404, existing: false, keepName: false },
    { status: 503, existing: false, keepName: true },
    { status: 403, existing: true, keepName: true },
    { status: 404, existing: true, keepName: true },
  ])(
    'handles the new portfolio name on retry after HTTP $status with existing portfolio $existing',
    async ({ status, existing, keepName }) => {
      const { fetchMock } = server(existing ? [examplePortfolio()] : [], true)
      const mounted = render(<SavedPortfolio />)
      const name = 'Novo cenário'
      fireEvent.change(await screen.findByLabelText('Nome da nova carteira'), {
        target: { value: name },
      })
      mounted.rerender(<SavedPortfolio active={false} />)
      const original = fetchMock.getMockImplementation()!
      fetchMock.mockImplementation((path, options) =>
        path === '/api/v1/portfolios'
          ? Promise.resolve(json({}, status))
          : original(path, options),
      )
      mounted.rerender(<SavedPortfolio active />)
      expect(await screen.findByRole('alert')).toBeVisible()
      expect(
        screen.queryByLabelText('Nome da nova carteira'),
      ).not.toBeInTheDocument()

      fetchMock.mockImplementation(original)
      await confirmWallet(fetchMock, () =>
        fireEvent.click(checkSessionButton()),
      )
      expect(await screen.findByLabelText('Nome da nova carteira')).toHaveValue(
        keepName ? name : '',
      )
    },
  )

  it.each(['google', 'identity change', 'new portfolio'])(
    'clears the first portfolio name on return with %s',
    async (change) => {
      const { state } = server([], true)
      if (change === 'google') state.loginMode = 'google'
      const mounted = render(<SavedPortfolio />)
      fireEvent.change(await screen.findByLabelText('Nome da nova carteira'), {
        target: { value: 'Rascunho privado' },
      })
      mounted.rerender(<SavedPortfolio active={false} />)
      if (change === 'identity change') state.displayName = 'Outro titular'
      if (change === 'new portfolio') state.portfolios = [examplePortfolio()]
      mounted.rerender(<SavedPortfolio active />)
      expect(await screen.findByLabelText('Nome da nova carteira')).toHaveValue(
        '',
      )
    },
  )

  it.each(['here', 'elsewhere'])(
    'clears the first portfolio name after logging out %s and signing back in',
    async (where) => {
      const { state } = server([], true)
      const mounted = render(<SavedPortfolio />)
      fireEvent.change(await screen.findByLabelText('Nome da nova carteira'), {
        target: { value: 'Rascunho privado' },
      })
      if (where === 'here') {
        fireEvent.click(screen.getByRole('button', { name: 'Sair' }))
      } else {
        mounted.rerender(<SavedPortfolio active={false} />)
        state.authenticated = false
        mounted.rerender(<SavedPortfolio active />)
      }
      fireEvent.click(
        await screen.findByRole('button', {
          name: 'Entrar com usuário fictício',
        }),
      )
      expect(await screen.findByLabelText('Nome da nova carteira')).toHaveValue(
        '',
      )
    },
  )

  it('logs into the synthetic session, creates, saves and reloads persistent targets', async () => {
    const user = userEvent.setup()
    const { state, fetchMock } = server()
    const rendered = render(<SavedPortfolio />)

    await user.click(
      await screen.findByRole('button', {
        name: 'Entrar com usuário fictício',
      }),
    )
    await user.type(
      await screen.findByLabelText('Nome da nova carteira'),
      'Meu cenário fictício',
    )
    await user.click(screen.getByRole('button', { name: 'Criar carteira' }))
    await changeTargets(user)
    await user.click(screen.getByRole('button', { name: 'Salvar metas' }))
    expect(
      await screen.findByText(/Metas salvas\. Elas estarão disponíveis/),
    ).toBeInTheDocument()
    expect(state.portfolios[0]?.targets[0]?.targetPercentage).toBe('39.0000')
    const requests = fetchMock.mock.calls.filter(
      ([, options]) => options?.method === 'POST' || options?.method === 'PUT',
    )
    expect(requests).toHaveLength(3)
    for (const [, options] of requests) {
      expect(options?.headers).toMatchObject({
        'X-CSRF-TOKEN': 'synthetic-csrf',
      })
      expect(options?.credentials).toBe('same-origin')
    }
    expect(
      fetchMock.mock.calls.filter(([path]) => path === '/api/v1/csrf'),
    ).toHaveLength(3)
    await user.click(
      screen.getByRole('button', { name: 'Recarregar metas salvas' }),
    )
    expect(
      await screen.findByText(
        'Carteira recarregada com as metas salvas no servidor.',
      ),
    ).toBeInTheDocument()
    expect(screen.getByLabelText('Meta da classe 1')).toHaveValue('39,0000')

    rendered.unmount()
    render(<SavedPortfolio />)
    expect(await screen.findByLabelText('Meta da classe 1')).toHaveValue(
      '39,0000',
    )
    expect(
      screen.getByRole('heading', { name: 'Metas de Meu cenário fictício' }),
    ).toBeInTheDocument()
  }, 10000)

  it('requires at least one class before announcing a complete allocation', async () => {
    server([{ ...examplePortfolio(), targets: [] }], true)
    render(<SavedPortfolio />)
    const save = await screen.findByRole('button', { name: 'Salvar metas' })
    expect(save).toBeDisabled()
    expect(
      screen.getByRole('status', { name: 'Validação das metas' }),
    ).not.toHaveTextContent('100%')
    expect(save).toHaveAccessibleDescription(/entre 1 e 20 classes/)
  })

  it('preserves the draft after a conflict and reloads only on an explicit action', async () => {
    const user = userEvent.setup()
    const first = examplePortfolio()
    const { state, fetchMock } = server([first], true, [syntheticPosition])
    state.saveStatus = 409
    const mounted = render(<SavedPortfolio />)
    await changeTargets(user)
    await user.click(screen.getByRole('button', { name: 'Salvar metas' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('outra sessão')
    expect(screen.getByLabelText('Meta da classe 1')).toHaveValue('39')
    expect(screen.getByRole('button', { name: 'Salvar metas' })).toBeDisabled()
    state.portfolios = [{ ...first, version: 1 }]
    mounted.rerender(<SavedPortfolio active={false} />)
    mounted.rerender(<SavedPortfolio />)
    expect(await screen.findByLabelText('Meta da classe 1')).toHaveValue('39')
    expect(screen.getByRole('alert')).toHaveTextContent('outra sessão')
    expect(screen.getByRole('button', { name: 'Salvar metas' })).toBeDisabled()

    requestQuote(mounted, first.id)
    expect(await screen.findByLabelText('Preço da cotação (R$)')).toHaveFocus()
    expect(screen.getByLabelText('Meta da classe 1')).toHaveValue('39')
    expect(screen.getByRole('button', { name: 'Salvar metas' })).toBeDisabled()
    expect(screen.getByRole('alert')).toHaveTextContent('outra sessão')
    expect(
      screen.getByRole('status', { name: 'Validação das metas' }),
    ).not.toHaveTextContent(/pronta para salvar/)

    fetchMock.mockResolvedValueOnce(json({}, 503))
    requestQuote(mounted, first.id, 2)
    expect(await screen.findByRole('alert')).toHaveTextContent(
      /Tente novamente/,
    )
    expect(screen.queryByText(/outra sessão/)).not.toBeInTheDocument()
    await user.click(checkSessionButton())
    expect(await screen.findByLabelText('Preço da cotação (R$)')).toHaveFocus()
    expect(screen.getByLabelText('Meta da classe 1')).toHaveValue('39')
    expect(screen.getByRole('alert')).toHaveTextContent('outra sessão')
    expect(screen.getByRole('button', { name: 'Salvar metas' })).toBeDisabled()
    await user.type(screen.getByLabelText('Nome da classe 1'), ' locais')
    expect(screen.getByRole('button', { name: 'Salvar metas' })).toBeDisabled()
    expect(screen.getByRole('alert')).toHaveTextContent('outra sessão')
    await user.click(
      screen.getByRole('button', { name: 'Descartar rascunho e recarregar' }),
    )
    expect(
      await screen.findByText(
        'Carteira recarregada com as metas salvas no servidor.',
      ),
    ).toBeInTheDocument()
    expect(screen.getByLabelText('Meta da classe 1')).toHaveValue('40,0000')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it.each(['portfolio', 'identity'])(
    'drops a target conflict when the quote shortcut changes the %s',
    async (change) => {
      const first = examplePortfolio()
      const second = { ...first, id: 'wallet-2', name: 'Outra carteira' }
      const { state } = server([first, second], true, [syntheticPosition])
      state.saveStatus = 409
      vi.stubGlobal('confirm', () => true)
      const mounted = render(<SavedPortfolio />)
      const user = userEvent.setup()
      await changeTargets(user)
      await user.click(screen.getByRole('button', { name: 'Salvar metas' }))
      expect(await screen.findByRole('alert')).toHaveTextContent('outra sessão')

      if (change === 'identity') state.displayName = 'Outro titular'
      requestQuote(mounted, change === 'portfolio' ? second.id : first.id)
      await screen.findByLabelText('Preço da cotação (R$)')
      expect(screen.getByLabelText('Meta da classe 1')).toHaveValue('40,0000')
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      await changeTargets(user)
      expect(screen.getByRole('button', { name: 'Salvar metas' })).toBeEnabled()
    },
  )

  it('reports a failed reload without unlocking the stale target draft', async () => {
    const { state, fetchMock } = server([examplePortfolio()], true)
    state.saveStatus = 409
    render(<SavedPortfolio />)
    await changeTargets(userEvent.setup())
    fireEvent.click(screen.getByRole('button', { name: 'Salvar metas' }))
    await screen.findByText(/outra sessão/)
    fetchMock.mockResolvedValueOnce(json({}, 503))
    fireEvent.click(
      screen.getByRole('button', { name: 'Descartar rascunho e recarregar' }),
    )
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Tente novamente',
    )
    expect(screen.getByRole('button', { name: 'Salvar metas' })).toBeDisabled()
    fireEvent.click(checkSessionButton())
    expect(await screen.findByLabelText('Meta da classe 1')).toHaveValue('39')
    expect(screen.getByRole('alert')).toHaveTextContent('outra sessão')
    expect(screen.getByRole('button', { name: 'Salvar metas' })).toBeDisabled()
  })

  it('allows correcting a class in use without treating its 409 as a target version conflict', async () => {
    const { fetchMock } = server([examplePortfolio()], true)
    const original = fetchMock.getMockImplementation()!
    fetchMock.mockImplementation(async (path, options) =>
      path.endsWith('/targets')
        ? json({ code: 'allocation-class-in-use' }, 409)
        : original(path, options),
    )
    render(<SavedPortfolio />)
    await changeTargets(userEvent.setup())
    fireEvent.click(screen.getByRole('button', { name: 'Salvar metas' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      /classes que possuem ativos/,
    )
    fireEvent.change(screen.getByLabelText('Nome da classe 1'), {
      target: { value: 'Classe corrigida' },
    })
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Salvar metas' })).toBeEnabled()
  })

  it('handles session expiration and clears private data before a new login', async () => {
    const user = userEvent.setup()
    const { state } = server([examplePortfolio()], true)
    state.saveStatus = 401
    render(<SavedPortfolio />)
    await changeTargets(user)
    await user.click(screen.getByRole('button', { name: 'Salvar metas' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('sessão expirou')
    expect(screen.queryByLabelText('Meta da classe 1')).not.toBeInTheDocument()
    await user.click(
      screen.getByRole('button', { name: 'Entrar com usuário fictício' }),
    )
    expect(await screen.findByLabelText('Meta da classe 1')).toHaveValue(
      '40,0000',
    )
    expect(
      screen.getByText('Metas sincronizadas com a carteira salva.'),
    ).toBeInTheDocument()
  })

  it('shows an authorization failure without accepting a save or exposing backend details', async () => {
    const user = userEvent.setup()
    const { state } = server([examplePortfolio()], true)
    state.saveStatus = 403
    render(<SavedPortfolio />)
    await changeTargets(user)
    await user.click(screen.getByRole('button', { name: 'Salvar metas' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Não foi possível autorizar',
    )
    expect(screen.getByLabelText('Meta da classe 1')).toHaveValue('39')
    expect(state.portfolios[0]?.targets[0]?.targetPercentage).toBe('40.0000')
    expect(
      screen.queryByText(/Metas salvas\. Elas estarão disponíveis/),
    ).not.toBeInTheDocument()
  })

  it('aborts an in-flight save on logout and rejects its late response', async () => {
    const user = userEvent.setup()
    const { fetchMock } = server([examplePortfolio()], true)
    let resolveSave: ((response: Response) => void) | undefined
    let saveSignal: AbortSignal | null | undefined
    const original = fetchMock.getMockImplementation()!
    fetchMock.mockImplementation(async (path, options = {}) => {
      if (path.endsWith('/targets')) {
        saveSignal = options.signal
        return new Promise<Response>((resolve) => {
          resolveSave = resolve
        })
      }
      return original(path, options)
    })
    render(<SavedPortfolio />)
    await changeTargets(user)
    await user.click(screen.getByRole('button', { name: 'Salvar metas' }))
    await waitFor(() => expect(resolveSave).toBeDefined())
    await user.click(screen.getByRole('button', { name: 'Sair' }))

    expect(saveSignal?.aborted).toBe(true)
    await act(async () => {
      resolveSave?.(json(examplePortfolio()))
    })
    expect(await screen.findByText(/Sessão encerrada/)).toBeInTheDocument()
    expect(screen.queryByLabelText('Meta da classe 1')).not.toBeInTheDocument()
    expect(
      screen.queryByText(/Metas salvas\. Elas estarão disponíveis/),
    ).not.toBeInTheDocument()
  })

  it('offers a logout retry instead of claiming a failed logout succeeded', async () => {
    const user = userEvent.setup()
    const { fetchMock } = server([examplePortfolio()], true)
    const original = fetchMock.getMockImplementation()!
    let failLogout = true
    fetchMock.mockImplementation(async (path, options = {}) => {
      if (path === '/api/v1/logout' && failLogout) return json({}, 503)
      return original(path, options)
    })
    render(<SavedPortfolio />)
    await screen.findByLabelText('Meta da classe 1')
    await user.click(screen.getByRole('button', { name: 'Sair' }))

    expect(
      await screen.findByRole('button', {
        name: 'Tentar encerrar sessão novamente',
      }),
    ).toBeInTheDocument()
    expect(screen.queryByText(/Sessão encerrada/)).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Meta da classe 1')).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Entrar com usuário fictício' }),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', {
        name: 'Verificar sessão e tentar novamente',
      }),
    ).not.toBeInTheDocument()
    failLogout = false
    await user.click(
      screen.getByRole('button', { name: 'Tentar encerrar sessão novamente' }),
    )
    expect(await screen.findByText(/Sessão encerrada/)).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Entrar com usuário fictício' }),
    ).toBeInTheDocument()
  })
})

const syntheticPosition = {
  assetId: 'synthetic-asset',
  name: 'Ativo da primeira carteira',
  code: null,
  allocationClassId: 'stocks',
  allocationClassName: 'Ações',
  quantity: '3.0000000000',
  totalCost: '62.00',
  averagePrice: '20.66666667',
  latestQuote: null,
  marketValue: null,
  unrealizedResult: null,
}
const tradeDate = '2026-11-10'
const purchaseResponse = {
  id: 'synthetic-purchase',
  assetId: syntheticPosition.assetId,
  tradeDate,
  quantity: '3.0000000000',
  unitPrice: '20.00000000',
  fee: '2.00',
  grossCost: '62.00',
  createdAt: '2026-11-11T00:00:00Z',
}

async function draftPurchase() {
  await screen.findByRole('option', {
    name: `${syntheticPosition.name} · ${syntheticPosition.allocationClassName}`,
  })
  for (const [label, value] of [
    ['Ativo da compra', syntheticPosition.assetId],
    ['Data da compra', tradeDate],
    ['Quantidade', '3'],
    ['Preço unitário (R$)', '20'],
    ['Taxa (R$)', '2'],
  ] as const) {
    fireEvent.change(screen.getByLabelText(label), { target: { value } })
  }
}

function checkSessionButton() {
  return screen.getByRole('button', {
    name: 'Verificar sessão e tentar novamente',
  })
}

describe('private holdings lifecycle', () => {
  it('isolates a numeric warning by confirmed portfolio and drops it on identity change', async () => {
    const first = examplePortfolio()
    const second = { ...first, id: 'wallet-2', name: 'Outra carteira' }
    const { state, fetchMock } = server([first, second], true, [
      syntheticPosition,
    ])
    const original = fetchMock.getMockImplementation()!
    fetchMock.mockImplementation((path, options) =>
      path.endsWith('/purchases')
        ? Promise.resolve(
            json({ code: 'invalid-holdings-request', field: 'fee' }, 400),
          )
        : original(path, options),
    )
    const mounted = render(<SavedPortfolio />)
    await draftPurchase()
    fireEvent.change(screen.getByLabelText('Taxa (R$)'), {
      target: { value: '0,001' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Registrar compra' }))
    await screen.findByText(/até 2 casas decimais/)

    fireEvent.click(screen.getByRole('button', { name: /Outra carteira/ }))
    await screen.findByText(syntheticPosition.name)
    expect(screen.getByLabelText('Taxa (R$)')).toHaveValue('')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Carteira fictícia/ }))
    await screen.findByText(syntheticPosition.name)
    expect(screen.getByLabelText('Taxa (R$)')).toHaveValue('0,001')
    expect(screen.getByRole('alert')).toHaveTextContent(/até 2 casas decimais/)

    state.displayName = 'Outro titular fictício'
    mounted.rerender(<SavedPortfolio active={false} />)
    mounted.rerender(<SavedPortfolio active />)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    await screen.findByText(syntheticPosition.name)
    expect(screen.getByLabelText('Taxa (R$)')).toHaveValue('')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it.each(['session mismatch', 'transient failure'] as const)(
    'restores only the appropriate drafts after %s during holdings access verification',
    async (outcome) => {
      const portfolio = examplePortfolio()
      const { fetchMock } = server([portfolio], true)
      const original = fetchMock.getMockImplementation()!
      const attempts: Array<string | null> = []
      let checkingAccess = false
      let sessionReadsDuringCheck = 0
      const session = (displayName: string) =>
        json({
          authenticated: true,
          displayName,
          walletAvailable: true,
          loginMode: 'local',
        })
      fetchMock.mockImplementation(async (path, options) => {
        if (path === '/api/v1/session') {
          if (checkingAccess && ++sessionReadsDuringCheck === 2) {
            return outcome === 'session mismatch'
              ? session('Titular B')
              : json({}, 503)
          }
          return session('Titular A')
        }
        if (path.endsWith('/positions'))
          return json({ positions: [syntheticPosition] })
        if (path.endsWith('/purchases')) {
          attempts.push(new Headers(options?.headers).get('Idempotency-Key'))
          if (attempts.length === 1)
            throw new TypeError('Simulated lost purchase response')
          if (attempts.length === 2) {
            checkingAccess = true
            return json({}, 404)
          }
          return json(purchaseResponse, 200)
        }
        return original(path, options)
      })
      render(<SavedPortfolio />)
      await draftPurchase()
      expect(screen.getByText('Titular A')).toBeVisible()
      const submitPurchase = () =>
        fireEvent.click(
          screen.getByRole('button', { name: 'Registrar compra' }),
        )
      submitPurchase()
      expect(await screen.findByRole('alert')).toHaveTextContent(
        /conectar à API/,
      )
      fireEvent.change(screen.getByLabelText('Nome da classe 1'), {
        target: { value: 'Meta não salva de A' },
      })
      fireEvent.change(screen.getByLabelText('Nome do ativo'), {
        target: { value: 'Ativo não salvo de A' },
      })
      submitPurchase()
      expect(await screen.findByRole('alert')).toHaveTextContent(
        outcome === 'session mismatch'
          ? /sessão mudou durante a verificação/
          : /Tente novamente/,
      )
      expect(attempts).toEqual([
        expect.stringMatching(/^[a-f\d-]{36}$/i),
        attempts[0],
      ])
      expect(screen.queryByLabelText('Quantidade')).not.toBeInTheDocument()
      expect(
        screen.queryByLabelText('Nome da classe 1'),
      ).not.toBeInTheDocument()
      expect(screen.queryByText(/Titular A|Titular B/)).not.toBeInTheDocument()

      checkingAccess = false
      fireEvent.click(checkSessionButton())
      await screen.findByRole('option', {
        name: `${syntheticPosition.name} · ${syntheticPosition.allocationClassName}`,
      })
      expect(screen.getByText('Titular A')).toBeVisible()
      if (outcome === 'session mismatch') {
        expect(screen.getByLabelText('Nome da classe 1')).toHaveValue('Ações')
        expect(screen.getByLabelText('Nome do ativo')).toHaveValue('')
        expect(screen.getByLabelText('Quantidade')).toHaveValue('')
        await draftPurchase()
      } else {
        expect(screen.getByLabelText('Nome da classe 1')).toHaveValue(
          'Meta não salva de A',
        )
        expect(screen.getByLabelText('Nome do ativo')).toHaveValue(
          'Ativo não salvo de A',
        )
        expect(screen.getByLabelText('Quantidade')).toHaveValue('3')
      }
      submitPurchase()
      expect(await screen.findByText(/Compra registrada/)).toBeVisible()
      expect(attempts[2]).toMatch(/^[a-f\d-]{36}$/i)
      if (outcome === 'session mismatch')
        expect(attempts[2]).not.toBe(attempts[0])
      else expect(attempts[2]).toBe(attempts[0])
    },
  )

  it.each(['stable', 'changed', 'unavailable'] as const)(
    'gates the new wallet and identity until the session after the list is %s',
    async (afterList) => {
      const first = examplePortfolio()
      const next = {
        ...first,
        id: 'next-account-wallet',
        name: 'Carteira de outro titular',
      }
      const { fetchMock, state } = server([first], true)
      const original = fetchMock.getMockImplementation()!
      const identity = (displayName: string) =>
        json({
          authenticated: true,
          displayName,
          loginMode: 'local',
          walletAvailable: true,
        })
      let checking = false
      let listRequested = false
      let finishSession!: (value: Response) => void
      fetchMock.mockImplementation(async (path, options) => {
        if (path === '/api/v1/session') {
          if (!checking) return identity('Titular anterior')
          if (!listRequested) return identity('Titular atual')
          return new Promise<Response>((resolve) => {
            finishSession = resolve
          })
        }
        if (path === '/api/v1/portfolios' && checking) listRequested = true
        if (path === `/api/v1/portfolios/${first.id}/positions`)
          return json({ positions: [syntheticPosition] })
        if (path.endsWith('/purchases')) {
          checking = true
          state.portfolios = [next]
          return json({}, 404)
        }
        return original(path, options)
      })
      render(<SavedPortfolio />)
      await draftPurchase()
      expect(screen.getByText('Titular anterior')).toBeVisible()
      fireEvent.change(screen.getByLabelText('Nome da nova carteira'), {
        target: { value: 'Rascunho privado anterior' },
      })
      fireEvent.click(screen.getByRole('button', { name: 'Registrar compra' }))
      await waitFor(() => expect(listRequested).toBe(true))
      expect(
        screen.queryByRole('heading', {
          name: 'Metas de Carteira de outro titular',
        }),
      ).not.toBeInTheDocument()
      expect(
        screen.getByRole('button', { name: 'Criar carteira' }),
      ).toBeDisabled()
      expect(screen.queryByText('Titular anterior')).not.toBeInTheDocument()
      await waitFor(() => expect(finishSession).toBeDefined())
      await act(async () => {
        finishSession(
          afterList === 'unavailable'
            ? json({}, 503)
            : identity(
                afterList === 'stable' ? 'Titular atual' : 'Terceiro titular',
              ),
        )
      })
      if (afterList === 'stable') {
        expect(
          await screen.findByRole('heading', {
            name: 'Metas de Carteira de outro titular',
          }),
        ).toBeVisible()
        expect(screen.getByText('Titular atual')).toBeVisible()
        expect(screen.queryByText('Titular anterior')).not.toBeInTheDocument()
        expect(
          screen.queryByRole('button', { name: /Carteira fictícia/ }),
        ).not.toBeInTheDocument()
        expect(screen.getByLabelText('Nome da nova carteira')).toBeEnabled()
        expect(screen.getByLabelText('Nome da nova carteira')).toHaveValue('')
        expect(screen.getByLabelText('Quantidade')).toHaveValue('')
      } else {
        expect(checkSessionButton()).toBeEnabled()
        expect(
          screen.queryByLabelText('Nome da nova carteira'),
        ).not.toBeInTheDocument()
        expect(
          screen.queryByText(/Titular atual|Titular anterior|Terceiro titular/),
        ).not.toBeInTheDocument()
        expect(
          screen.queryByRole('button', {
            name: /Carteira fictícia|Carteira de outro titular/,
          }),
        ).not.toBeInTheDocument()
      }
    },
  )

  it('hides both homonymous accounts when ownership changes during session recheck', async () => {
    const first = examplePortfolio()
    const second = {
      ...first,
      id: 'wallet-other-owner',
      name: 'Carteira de outro titular',
    }
    const { fetchMock } = server([first], true)
    const original = fetchMock.getMockImplementation()!
    let checking = false
    let listReads = 0
    const sameName = () =>
      json({
        authenticated: true,
        displayName: 'Investidor homônimo',
        loginMode: 'google',
        walletAvailable: true,
      })
    fetchMock.mockImplementation(async (path, options) => {
      if (path === '/api/v1/session') return sameName()
      if (path === '/api/v1/portfolios' && checking)
        return json({ portfolios: ++listReads === 1 ? [first] : [second] })
      return original(path, options)
    })
    const mounted = render(<SavedPortfolio active />)
    await screen.findByRole('heading', { name: 'Metas de Carteira fictícia' })
    fireEvent.change(screen.getByLabelText('Nome da nova carteira'), {
      target: { value: 'Rascunho do titular anterior' },
    })

    checking = true
    mounted.rerender(<SavedPortfolio active={false} />)
    mounted.rerender(<SavedPortfolio active />)

    expect(await screen.findByRole('alert')).toHaveTextContent(
      /sessão mudou durante a verificação/,
    )
    expect(listReads).toBe(2)
    expect(screen.queryByText('Carteira fictícia')).not.toBeInTheDocument()
    expect(
      screen.queryByText('Carteira de outro titular'),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByText('Rascunho do titular anterior'),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByLabelText('Nome da nova carteira'),
    ).not.toBeInTheDocument()
  })

  it('replaces the entire authorized list and drops absent drafts after a child POST 404', async () => {
    const first = examplePortfolio()
    const second = {
      ...first,
      id: 'second-old-wallet',
      name: 'Outra carteira privada anterior',
    }
    const current = {
      ...first,
      id: 'current-wallet',
      name: 'Carteira da sessão atual',
    }
    const { state, fetchMock } = server([first, second], true)
    const original = fetchMock.getMockImplementation()!
    fetchMock.mockImplementation(async (path, options) => {
      if (path === `/api/v1/portfolios/${first.id}/positions`)
        return json({ positions: [syntheticPosition] })
      if (path.endsWith('/purchases')) {
        state.portfolios = [current]
        return json({}, 404)
      }
      return original(path, options)
    })
    render(<SavedPortfolio />)
    fireEvent.click(
      await screen.findByRole('button', {
        name: /Outra carteira privada anterior/,
      }),
    )
    fireEvent.change(screen.getByLabelText('Nome do ativo'), {
      target: { value: 'Rascunho privado anterior' },
    })
    fireEvent.click(screen.getByRole('button', { name: /Carteira fictícia/ }))
    await draftPurchase()
    fireEvent.change(screen.getByLabelText('Nome da classe 1'), {
      target: { value: 'Meta privada anterior' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Registrar compra' }))
    expect(
      await screen.findByRole('heading', {
        name: 'Metas de Carteira da sessão atual',
      }),
    ).toBeVisible()
    expect(
      screen.queryByRole('button', {
        name: /Carteira fictícia|Outra carteira privada anterior/,
      }),
    ).not.toBeInTheDocument()
    expect(screen.queryByText('R$ 62,00')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Nome da classe 1')).toHaveValue('Ações')
    expect(screen.getByLabelText('Quantidade')).toHaveValue('')
    state.portfolios = [current, first, second]
    fireEvent.click(checkSessionButton())
    fireEvent.click(
      await screen.findByRole('button', {
        name: /Outra carteira privada anterior/,
      }),
    )
    expect(screen.getByLabelText('Nome do ativo')).toHaveValue('')
    fireEvent.click(screen.getByRole('button', { name: /Carteira fictícia/ }))
    expect(screen.getByLabelText('Quantidade')).toHaveValue('')
  })

  it('preserves a target edit made while the holdings POST is pending before its 404 recheck', async () => {
    const { fetchMock, state } = server([examplePortfolio()], true)
    const original = fetchMock.getMockImplementation()!
    let finishPurchase!: (response: Response) => void
    fetchMock.mockImplementation(async (path, options) => {
      if (path.endsWith('/positions'))
        return json({ positions: [syntheticPosition] })
      if (path.endsWith('/purchases'))
        return new Promise<Response>((resolve) => {
          finishPurchase = resolve
        })
      return original(path, options)
    })
    render(<SavedPortfolio />)
    await draftPurchase()
    fireEvent.click(screen.getByRole('button', { name: 'Registrar compra' }))
    await waitFor(() => expect(finishPurchase).toBeDefined())
    fireEvent.change(screen.getByLabelText('Nome da classe 1'), {
      target: { value: 'Editei durante o envio' },
    })
    state.portfolios = [{ ...examplePortfolio(), version: 1 }]
    await act(async () => finishPurchase(json({}, 404)))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      /ativo da compra não está disponível/,
    )
    expect(screen.getByLabelText('Nome da classe 1')).toHaveValue(
      'Editei durante o envio',
    )
  })

  it('does not restore a wallet whose positions became unavailable while the access list was pending', async () => {
    const first = examplePortfolio()
    const created = { ...first, id: 'created-wallet', name: 'Carteira criada' }
    const current = {
      ...first,
      id: 'current-wallet',
      name: 'Carteira acessível',
    }
    const { fetchMock } = server([first], true)
    const original = fetchMock.getMockImplementation()!
    let finishPurchase!: (response: Response) => void
    let finishCreation!: (response: Response) => void
    let finishPositions!: (response: Response) => void
    const finishLists: Array<(response: Response) => void> = []
    let checking = false
    fetchMock.mockImplementation(async (path, options) => {
      if (path.endsWith('/purchases'))
        return new Promise<Response>((resolve) => {
          finishPurchase = resolve
        })
      if (path === '/api/v1/portfolios' && options?.method === 'POST')
        return new Promise<Response>((resolve) => {
          finishCreation = resolve
        })
      if (path === '/api/v1/portfolios' && checking)
        return new Promise<Response>((resolve) => {
          finishLists.push(resolve)
        })
      if (path === `/api/v1/portfolios/${first.id}/positions`)
        return json({ positions: [syntheticPosition] })
      if (path === `/api/v1/portfolios/${created.id}/positions`)
        return new Promise<Response>((resolve) => {
          finishPositions = resolve
        })
      return original(path, options)
    })
    render(<SavedPortfolio />)
    await draftPurchase()
    fireEvent.click(screen.getByRole('button', { name: 'Registrar compra' }))
    await waitFor(() => expect(finishPurchase).toBeDefined())
    fireEvent.change(screen.getByLabelText('Nome da nova carteira'), {
      target: { value: created.name },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Criar carteira' }))
    await waitFor(() => expect(finishCreation).toBeDefined())
    checking = true
    await act(async () => finishPurchase(json({}, 404)))
    await act(async () => finishCreation(json(created, 201)))
    await waitFor(() => expect(finishLists).toHaveLength(1))
    expect(
      screen.getByRole('heading', { name: 'Metas de Carteira criada' }),
    ).toBeVisible()
    await act(async () => finishPositions(json({}, 404)))
    expect(
      screen.queryByRole('button', { name: /Carteira criada/ }),
    ).not.toBeInTheDocument()
    await act(async () =>
      finishLists[0](json({ portfolios: [created, current] })),
    )
    await waitFor(() => expect(finishLists).toHaveLength(2))
    await act(async () =>
      finishLists[1](json({ portfolios: [created, current] })),
    )
    expect(
      screen.getByRole('heading', { name: 'Metas de Carteira acessível' }),
    ).toBeVisible()
    expect(
      screen.queryByRole('button', {
        name: /Carteira criada|Carteira fictícia/,
      }),
    ).not.toBeInTheDocument()
  })

  it.each(['GET', 'POST'] as const)(
    'keeps a pending portfolio creation and reconciles A after a holdings %s 404',
    async (method) => {
      const portfolioA = examplePortfolio()
      const portfolioB = {
        ...examplePortfolio(),
        id: 'synthetic-wallet-b',
        name: 'Carteira B',
      }
      const { fetchMock, state } = server([portfolioA], true)
      const original = fetchMock.getMockImplementation()!
      let finishCreation!: () => void
      let creationSignal: AbortSignal | null | undefined
      let finishHoldings!: (value: Response) => void
      let stopLoadingA = false
      fetchMock.mockImplementation(async (path, options = {}) => {
        if (path === '/api/v1/portfolios' && options.method === 'POST') {
          creationSignal = options.signal
          return new Promise<Response>((resolve) => {
            finishCreation = () => {
              state.portfolios.push(portfolioB)
              resolve(json(portfolioB, 201))
            }
          })
        }
        if (path === '/api/v1/portfolios/synthetic-portfolio-1/positions') {
          if (!stopLoadingA) return json({ positions: [syntheticPosition] })
          return new Promise<Response>((resolve) => {
            finishHoldings = resolve
          })
        }
        if (path.endsWith('/purchases'))
          return new Promise<Response>((resolve) => {
            finishHoldings = resolve
          })
        return original(path, options)
      })
      render(<SavedPortfolio />)
      await draftPurchase()
      if (method === 'GET') {
        stopLoadingA = true
        fireEvent.click(
          screen.getByRole('button', { name: 'Recarregar posições' }),
        )
      } else {
        fireEvent.click(
          screen.getByRole('button', { name: 'Registrar compra' }),
        )
      }
      await waitFor(() => expect(finishHoldings).toBeDefined())
      fireEvent.change(screen.getByLabelText('Nome da nova carteira'), {
        target: { value: portfolioB.name },
      })
      fireEvent.click(screen.getByRole('button', { name: 'Criar carteira' }))
      await waitFor(() => expect(finishCreation).toBeDefined())
      state.portfolios = []
      await act(async () => finishHoldings(json({}, 404)))
      const listCalls = () =>
        fetchMock.mock.calls.filter(
          ([url, options]) =>
            url === '/api/v1/portfolios' && options?.method !== 'POST',
        )
      expect(creationSignal?.aborted).toBe(false)
      expect(listCalls()).toHaveLength(2)

      await act(async () => finishCreation())
      expect(
        await screen.findByText(/Carteira criada com metas iniciais/),
      ).toBeVisible()
      expect(
        screen.getByRole('heading', { name: 'Metas de Carteira B' }),
      ).toBeVisible()
      if (method === 'POST') {
        await waitFor(() => expect(listCalls()).toHaveLength(4))
      }
      expect(
        screen.queryByRole('button', { name: /Carteira fictícia/ }),
      ).not.toBeInTheDocument()
      expect(screen.queryByText('R$ 62,00')).not.toBeInTheDocument()
      expect(screen.getByLabelText('Quantidade')).toHaveValue('')
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    },
  )

  it('does not restore A after a late successful target save and a confirmed GET positions 404', async () => {
    const portfolioA = examplePortfolio()
    const { fetchMock } = server([portfolioA], true)
    const original = fetchMock.getMockImplementation()!
    let finishSave!: (value: Response) => void
    let saveSignal: AbortSignal | null | undefined
    let finishPositions!: (value: Response) => void
    let reloading = false
    fetchMock.mockImplementation(async (path, options = {}) => {
      if (path.endsWith('/positions')) {
        if (!reloading) return json({ positions: [syntheticPosition] })
        return new Promise<Response>((resolve) => {
          finishPositions = resolve
        })
      }
      if (path.endsWith('/targets')) {
        saveSignal = options.signal
        return new Promise<Response>((resolve) => {
          finishSave = resolve
        })
      }
      return original(path, options)
    })
    render(<SavedPortfolio />)
    await screen.findByText('R$ 62,00')
    fireEvent.change(screen.getByLabelText('Nome da classe 1'), {
      target: { value: 'Nome não salvo' },
    })
    reloading = true
    fireEvent.click(screen.getByRole('button', { name: 'Recarregar posições' }))
    await waitFor(() => expect(finishPositions).toBeDefined())
    fireEvent.click(screen.getByRole('button', { name: 'Salvar metas' }))
    await waitFor(() => expect(finishSave).toBeDefined())
    await act(async () => finishPositions(json({}, 404)))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      /carteira não está disponível/,
    )
    expect(saveSignal?.aborted).toBe(false)
    await act(async () => finishSave(json({ ...portfolioA, version: 1 })))
    expect(
      screen.queryByRole('heading', { name: 'Metas de Carteira fictícia' }),
    ).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Nome da classe 1')).not.toBeInTheDocument()
  })

  it('keeps the purchase attempt when a session recheck fails with 503 and offers only a retry', async () => {
    const { fetchMock } = server([examplePortfolio()], true)
    const original = fetchMock.getMockImplementation()!
    const keys: Array<string | null> = []
    let failSession = false
    fetchMock.mockImplementation(async (path, options = {}) => {
      if (path === '/api/v1/session' && failSession) return json({}, 503)
      if (path.endsWith('/positions'))
        return json({ positions: [syntheticPosition] })
      if (path.endsWith('/purchases')) {
        keys.push(new Headers(options.headers).get('Idempotency-Key'))
        if (keys.length === 1) throw new TypeError('Simulated lost response')
        return json(purchaseResponse, 200)
      }
      return original(path, options)
    })
    const rendered = render(<SavedPortfolio />)
    await draftPurchase()
    const submit = () =>
      fireEvent.click(screen.getByRole('button', { name: 'Registrar compra' }))
    submit()
    expect(await screen.findByRole('alert')).toHaveTextContent(/conectar à API/)
    failSession = true
    rendered.rerender(<SavedPortfolio active={false} />)
    rendered.rerender(<SavedPortfolio active />)
    expect(await screen.findByRole('alert')).toHaveTextContent(
      /Tente novamente/,
    )
    expect(checkSessionButton()).toBeEnabled()
    expect(
      screen.queryByRole('button', { name: 'Entrar com usuário fictício' }),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Sair' }),
    ).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Quantidade')).not.toBeInTheDocument()
    failSession = false
    fireEvent.click(checkSessionButton())
    await screen.findByRole('option', {
      name: `${syntheticPosition.name} · ${syntheticPosition.allocationClassName}`,
    })
    expect(screen.getByLabelText('Quantidade')).toHaveValue('3')
    submit()
    expect(await screen.findByText(/Compra registrada/)).toBeVisible()
    expect(keys).toEqual([expect.stringMatching(/^[a-f\d-]{36}$/i), keys[0]])
  })

  it('removes an inaccessible wallet after GET positions 404 and clears both drafts', async () => {
    const { fetchMock } = server([examplePortfolio()], true)
    const original = fetchMock.getMockImplementation()!
    let lostPortfolio = false
    fetchMock.mockImplementation(async (path, options = {}) => {
      if (path.endsWith('/positions')) {
        if (lostPortfolio) return json({}, 404)
        return json({ positions: [syntheticPosition] })
      }
      return original(path, options)
    })
    render(<SavedPortfolio />)
    await draftPurchase()
    fireEvent.change(screen.getByLabelText('Nome da classe 1'), {
      target: { value: 'Nome não salvo' },
    })
    lostPortfolio = true
    fireEvent.click(screen.getByRole('button', { name: 'Recarregar posições' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      /carteira não está disponível/,
    )
    expect(
      screen.queryByRole('button', { name: /Carteira fictícia/ }),
    ).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Nome da classe 1')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Quantidade')).not.toBeInTheDocument()
    expect(screen.queryByText('R$ 62,00')).not.toBeInTheDocument()
    lostPortfolio = false
    fireEvent.click(checkSessionButton())
    await screen.findByRole('option', {
      name: `${syntheticPosition.name} · ${syntheticPosition.allocationClassName}`,
    })
    expect(screen.getByLabelText('Nome da classe 1')).toHaveValue('Ações')
    expect(screen.getByLabelText('Quantidade')).toHaveValue('')
  })

  it.each(['purchase', 'asset'] as const)(
    'rechecks access on a %s POST 404 and retains drafts when only the child is missing',
    async (kind) => {
      const { fetchMock } = server([examplePortfolio()], true)
      const original = fetchMock.getMockImplementation()!
      let staleAssets = true
      fetchMock.mockImplementation(async (path, options = {}) => {
        if (path.endsWith('/positions'))
          return json({ positions: staleAssets ? [syntheticPosition] : [] })
        if (path.endsWith('/purchases') || path.endsWith('/assets')) {
          staleAssets = false
          return json({}, 404)
        }
        return original(path, options)
      })
      render(<SavedPortfolio />)
      await draftPurchase()
      fireEvent.change(screen.getByLabelText('Nome da classe 1'), {
        target: { value: 'Nome não salvo' },
      })
      fireEvent.change(screen.getByLabelText('Nome do ativo'), {
        target: { value: 'Ativo não salvo' },
      })
      fireEvent.change(screen.getByLabelText('Classe do ativo'), {
        target: { value: 'stocks' },
      })
      fireEvent.click(
        screen.getByRole('button', {
          name: kind === 'purchase' ? 'Registrar compra' : 'Cadastrar ativo',
        }),
      )
      expect(await screen.findByRole('alert')).toHaveTextContent(
        kind === 'purchase'
          ? /ativo da compra não está disponível/
          : /classe do ativo não está disponível/,
      )
      expect(
        await screen.findByText('Nenhum ativo cadastrado nesta carteira.'),
      ).toBeVisible()
      expect(
        fetchMock.mock.calls.filter(([path]) => path === '/api/v1/portfolios'),
      ).toHaveLength(4)
      expect(
        screen.getByRole('heading', { name: 'Metas de Carteira fictícia' }),
      ).toBeVisible()
      expect(screen.getByLabelText('Nome da classe 1')).toHaveValue(
        'Nome não salvo',
      )
      expect(screen.getByLabelText('Nome do ativo')).toHaveValue(
        'Ativo não salvo',
      )
      expect(screen.getByLabelText('Quantidade')).toHaveValue('3')
    },
  )

  it('clears an inaccessible wallet and both drafts when POST 404 is followed by a list without the wallet', async () => {
    const { fetchMock, state } = server([examplePortfolio()], true)
    const original = fetchMock.getMockImplementation()!
    fetchMock.mockImplementation(async (path, options = {}) => {
      if (path.endsWith('/positions'))
        return json({ positions: [syntheticPosition] })
      if (path.endsWith('/purchases')) {
        state.portfolios = []
        return json({}, 404)
      }
      return original(path, options)
    })
    render(<SavedPortfolio />)
    await draftPurchase()
    fireEvent.change(screen.getByLabelText('Nome da classe 1'), {
      target: { value: 'Nome não salvo' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Registrar compra' }))
    expect(
      await screen.findByText(/Nenhuma carteira salva ainda/),
    ).toBeVisible()
    expect(screen.queryByLabelText('Nome da classe 1')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Quantidade')).not.toBeInTheDocument()
    expect(screen.queryByText('R$ 62,00')).not.toBeInTheDocument()
    state.portfolios = [examplePortfolio()]
    fireEvent.click(checkSessionButton())
    await screen.findByRole('option', {
      name: `${syntheticPosition.name} · ${syntheticPosition.allocationClassName}`,
    })
    expect(screen.getByLabelText('Nome da classe 1')).toHaveValue('Ações')
    expect(screen.getByLabelText('Quantidade')).toHaveValue('')
  })

  it('blocks wallet writes during POST 404 revalidation and aborts a stale verification on logout', async () => {
    const { fetchMock, state } = server([examplePortfolio()], true)
    const original = fetchMock.getMockImplementation()!
    let finishCheck!: (value: Response) => void
    let checkSignal: AbortSignal | null | undefined
    let finishPositions!: (value: Response) => void
    let positionsSignal: AbortSignal | null | undefined
    let checking = false
    let reloadPositions = false
    fetchMock.mockImplementation(async (path, options = {}) => {
      if (path === '/api/v1/portfolios' && checking) {
        checkSignal = options.signal
        return new Promise<Response>((resolve) => {
          finishCheck = resolve
        })
      }
      if (path.endsWith('/positions')) {
        if (!reloadPositions) return json({ positions: [syntheticPosition] })
        positionsSignal = options.signal
        return new Promise<Response>((resolve) => {
          finishPositions = resolve
        })
      }
      if (path.endsWith('/purchases')) {
        checking = true
        return json({}, 404)
      }
      return original(path, options)
    })
    render(<SavedPortfolio />)
    await draftPurchase()
    fireEvent.change(screen.getByLabelText('Nome da nova carteira'), {
      target: { value: 'Outra carteira' },
    })
    fireEvent.change(screen.getByLabelText('Nome da classe 1'), {
      target: { value: 'Nome não salvo' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Registrar compra' }))
    reloadPositions = true
    fireEvent.click(screen.getByRole('button', { name: 'Recarregar posições' }))
    await waitFor(() => expect(finishCheck).toBeDefined())
    expect(positionsSignal?.aborted).toBe(true)
    expect(
      screen.getByRole('button', { name: 'Registrar compra' }),
    ).toBeDisabled()
    expect(
      screen.getByRole('button', { name: 'Cadastrar ativo' }),
    ).toBeDisabled()
    expect(
      screen.getByRole('button', { name: 'Criar carteira' }),
    ).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Salvar metas' })).toBeDisabled()
    const logout = screen.getByRole('button', { name: 'Sair' })
    await act(async () =>
      finishPositions(
        json({
          positions: [{ ...syntheticPosition, name: 'Resposta atrasada' }],
        }),
      ),
    )
    expect(screen.queryByText('Resposta atrasada')).not.toBeInTheDocument()
    fireEvent.click(logout)
    expect(checkSignal?.aborted).toBe(true)
    await act(async () =>
      finishCheck(json({ portfolios: [examplePortfolio()] })),
    )
    expect(await screen.findByText(/Sessão encerrada/)).toBeVisible()
    expect(screen.queryByLabelText('Quantidade')).not.toBeInTheDocument()
    expect(state.authenticated).toBe(false)
  })

  it('keeps the same purchase key and prevents edits after an uncertain response and remount', async () => {
    const { fetchMock } = server([examplePortfolio()], true)
    const original = fetchMock.getMockImplementation()!
    const attempts: Array<{
      key: string | null
      body: BodyInit | null | undefined
    }> = []
    fetchMock.mockImplementation(async (path, options = {}) => {
      if (path.endsWith('/positions'))
        return json({ positions: [syntheticPosition] })
      if (path.endsWith('/purchases')) {
        attempts.push({
          key: new Headers(options.headers).get('Idempotency-Key'),
          body: options.body,
        })
        if (attempts.length === 1)
          throw new TypeError('Simulated lost response')
        if (attempts.length === 2) return json({}, 503)
        return json(
          { ...purchaseResponse, quantity: '4.0000000000', grossCost: '82.00' },
          201,
        )
      }
      return original(path, options)
    })
    const rendered = render(<SavedPortfolio />)
    await draftPurchase()
    const submit = () =>
      fireEvent.click(screen.getByRole('button', { name: 'Registrar compra' }))
    submit()
    expect(await screen.findByRole('alert')).toHaveTextContent(/conectar à API/)
    rendered.rerender(<SavedPortfolio active={false} />)
    rendered.rerender(<SavedPortfolio active />)
    expect(screen.queryByLabelText('Quantidade')).not.toBeInTheDocument()
    expect(await screen.findByLabelText('Quantidade')).toHaveValue('3')
    await screen.findByRole('option', {
      name: `${syntheticPosition.name} · ${syntheticPosition.allocationClassName}`,
    })
    submit()
    expect(await screen.findByRole('alert')).toHaveTextContent(
      /Tente novamente/,
    )
    expect(attempts[1]).toEqual(attempts[0])
    expect(attempts[0]?.key).toMatch(/^[a-f\d-]{36}$/i)
    expect(screen.getByLabelText('Quantidade')).toBeDisabled()
    submit()
    expect(await screen.findByText(/Compra registrada/)).toBeVisible()
    expect(attempts[2]?.key).toEqual(attempts[0]?.key)
    expect(JSON.parse(String(attempts[2]?.body))).toMatchObject({
      quantity: '3',
    })
  })

  it('never shows A’s positions or draft under B and discards a late A refresh', async () => {
    const { fetchMock } = server(
      [
        examplePortfolio(),
        {
          ...examplePortfolio(),
          id: 'synthetic-other-wallet',
          name: 'Segunda carteira',
        },
      ],
      true,
    )
    const original = fetchMock.getMockImplementation()!
    let newFirst!: (value: Response) => void
    let newSecond!: (value: Response) => void
    let reloadFirst = false
    let firstSignal: AbortSignal | null | undefined
    fetchMock.mockImplementation(async (path, options = {}) => {
      if (path === '/api/v1/portfolios/synthetic-portfolio-1/positions') {
        if (!reloadFirst) return json({ positions: [syntheticPosition] })
        firstSignal = options.signal
        return new Promise<Response>((resolve) => {
          newFirst = resolve
        })
      }
      if (path === '/api/v1/portfolios/synthetic-other-wallet/positions')
        return new Promise<Response>((resolve) => {
          newSecond = resolve
        })
      return original(path, options)
    })
    render(<SavedPortfolio />)
    await draftPurchase()
    expect(screen.getByText('R$ 62,00')).toBeVisible()
    reloadFirst = true
    fireEvent.click(screen.getByRole('button', { name: 'Recarregar posições' }))
    fireEvent.click(screen.getByRole('button', { name: /Segunda carteira/ }))
    expect(
      screen.getByRole('heading', { name: 'Metas de Segunda carteira' }),
    ).toBeVisible()
    expect(screen.getByText('Carregando posições…')).toBeVisible()
    expect(screen.queryByText('R$ 62,00')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Quantidade')).toHaveValue('')
    expect(firstSignal?.aborted).toBe(true)
    await act(async () => newFirst(json({ positions: [syntheticPosition] })))
    expect(screen.queryByText(syntheticPosition.name)).not.toBeInTheDocument()
    await act(async () => newSecond(json({ positions: [] })))
    expect(
      await screen.findByText('Nenhum ativo cadastrado nesta carteira.'),
    ).toBeVisible()
    reloadFirst = false
    fireEvent.click(screen.getByRole('button', { name: /Carteira fictícia/ }))
    expect(await screen.findByText('R$ 62,00')).toBeVisible()
    expect(screen.getByLabelText('Quantidade')).toHaveValue('3')
  })

  it('clears the class photograph on wallet switch and logout', async () => {
    const first = examplePortfolio()
    const second = {
      ...first,
      id: 'synthetic-other-wallet',
      name: 'Segunda carteira',
    }
    const { fetchMock } = server([first, second], true)
    const original = fetchMock.getMockImplementation()!
    let finishSecond!: (value: Response) => void
    const snapshot = (portfolio: Portfolio, positionName: string) => ({
      totalUnrealizedResult: portfolio.id === first.id ? '-0.99' : '-0.50',
      portfolioId: portfolio.id,
      portfolioName: portfolio.name,
      portfolioVersion: portfolio.version,
      currency: 'BRL',
      capturedAt: '2026-11-11T12:00:00Z',
      totalAmount: '0.01',
      classes: portfolio.targets.map((target, index) => ({
        classId: target.id,
        name: target.name,
        displayOrder: target.displayOrder,
        targetPercentage: target.targetPercentage,
        currentAmount: index === 0 ? '0.01' : '0.00',
        unrealizedResult:
          index === 0
            ? portfolio.id === first.id
              ? '-0.99'
              : '-0.50'
            : '0.00',
        currentPercentage: index === 0 ? '100.0000' : '0.0000',
        deviationPercentagePoints:
          index === 0 ? '60.0000' : `-${target.targetPercentage}`,
        complete: true,
        positions:
          index === 0
            ? [
                {
                  assetId: `${portfolio.id}-asset`,
                  name: positionName,
                  code: null,
                  quantity: '1',
                  marketValue: '0.01',
                  unrealizedResult:
                    portfolio.id === first.id ? '-0.99' : '-0.50',
                  missingQuote: false,
                  quotedAt: '2026-11-10T12:00:00Z',
                  source: 'MANUAL',
                },
              ]
            : [],
      })),
    })
    fetchMock.mockImplementation(async (path, options) => {
      if (path === `/api/v1/portfolios/${first.id}/simulation-snapshot`)
        return json(snapshot(first, 'Ativo privado A'))
      if (path === `/api/v1/portfolios/${second.id}/simulation-snapshot`)
        return new Promise<Response>((resolve) => {
          finishSecond = resolve
        })
      return original(path, options)
    })
    render(<SavedPortfolio />)
    expect(await screen.findByText('Ativo privado A')).toBeVisible()
    expect(screen.getAllByRole('figure')).toHaveLength(4)
    expect(
      screen.getByRole('button', {
        name: /^Atualizar cotação de Ativo privado A/,
      }),
    ).toBeVisible()
    expect(
      screen.getByText(/Resultado não realizado estimado das posições:/),
    ).toHaveTextContent('R$ -0,99')
    fireEvent.click(screen.getByRole('button', { name: /Segunda carteira/ }))
    expect(screen.queryByText('Ativo privado A')).not.toBeInTheDocument()
    expect(screen.queryByRole('figure')).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', {
        name: /^Atualizar cotação de Ativo privado A/,
      }),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByText(/Resultado não realizado estimado das posições:/),
    ).not.toBeInTheDocument()
    await waitFor(() => expect(finishSecond).toBeDefined())
    await act(async () =>
      finishSecond(json(snapshot(second, 'Ativo privado B'))),
    )
    expect(await screen.findByText('Ativo privado B')).toBeVisible()
    expect(screen.getAllByRole('figure')).toHaveLength(4)
    expect(
      screen.getByRole('button', {
        name: /^Atualizar cotação de Ativo privado B/,
      }),
    ).toBeVisible()
    expect(
      screen.getByText(/Resultado não realizado estimado das posições:/),
    ).toHaveTextContent('R$ -0,50')
    fireEvent.click(screen.getByRole('button', { name: 'Sair' }))
    await waitFor(() =>
      expect(screen.queryByText('Ativo privado B')).not.toBeInTheDocument(),
    )
    expect(screen.queryByRole('figure')).not.toBeInTheDocument()
    expect(
      screen.queryByRole('navigation', { name: 'Atalhos da carteira' }),
    ).not.toBeInTheDocument()
  })

  it('aborts a pending purchase on logout and clears its fields and key before a new login', async () => {
    const { fetchMock } = server([examplePortfolio()], true)
    const original = fetchMock.getMockImplementation()!
    let finishFirst!: (value: Response) => void
    let firstSignal: AbortSignal | null | undefined
    const keys: Array<string | null> = []
    fetchMock.mockImplementation(async (path, options = {}) => {
      if (path.endsWith('/positions'))
        return json({ positions: [syntheticPosition] })
      if (path.endsWith('/purchases')) {
        keys.push(new Headers(options.headers).get('Idempotency-Key'))
        if (keys.length === 1) {
          firstSignal = options.signal
          return new Promise<Response>((resolve) => {
            finishFirst = resolve
          })
        }
        return json(purchaseResponse, 201)
      }
      return original(path, options)
    })
    render(<SavedPortfolio />)
    await draftPurchase()
    fireEvent.click(screen.getByRole('button', { name: 'Registrar compra' }))
    await waitFor(() => expect(finishFirst).toBeDefined())
    fireEvent.click(screen.getByRole('button', { name: 'Sair' }))
    expect(firstSignal?.aborted).toBe(true)
    await act(async () => finishFirst(json(purchaseResponse, 201)))
    expect(await screen.findByText(/Sessão encerrada/)).toBeVisible()
    expect(screen.queryByText('R$ 62,00')).not.toBeInTheDocument()
    fireEvent.click(
      screen.getByRole('button', { name: 'Entrar com usuário fictício' }),
    )
    expect(await screen.findByLabelText('Quantidade')).toHaveValue('')
    expect(screen.queryByText(/Compra registrada/)).not.toBeInTheDocument()
    await draftPurchase()
    fireEvent.click(screen.getByRole('button', { name: 'Registrar compra' }))
    expect(await screen.findByText(/Compra registrada/)).toBeVisible()
    expect(keys[1]).not.toBe(keys[0])
  })
})
