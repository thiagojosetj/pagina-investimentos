import {
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'

beforeEach(() => {
  vi.stubGlobal('scrollTo', vi.fn())
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  window.localStorage.clear()
  window.history.replaceState(null, '', '/')
  document.documentElement.removeAttribute('data-theme')
  document.documentElement.style.removeProperty('color-scheme')
})

describe('App', () => {
  it.each(['success', 'failed'])(
    'opens the wallet on Google return %s and removes the one-time marker',
    async (result) => {
      window.history.replaceState(null, '', `/?login=${result}&preview=1`)
      vi.stubGlobal(
        'fetch',
        vi.fn().mockResolvedValue(
          Response.json({
            authenticated: false,
            loginMode: 'google',
            walletAvailable: true,
          }),
        ),
      )
      render(<App />)
      expect(screen.getByRole('button', { name: 'Carteira' })).toHaveAttribute(
        'aria-current',
        'page',
      )
      expect(
        await screen.findByRole('link', { name: 'Entrar com Google' }),
      ).toBeVisible()
      expect(window.location.search).toBe('?preview=1')
      const alert = screen.queryByText(/Não foi possível entrar com o Google/)
      if (result === 'failed') expect(alert).toHaveAttribute('role', 'alert')
      else expect(alert).not.toBeInTheDocument()
    },
  )

  it('loads the saved-wallet session only after explicit navigation and preserves the view across tabs', async () => {
    const user = userEvent.setup()
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          authenticated: false,
          loginMode: 'demo',
          walletAvailable: false,
        }),
        { status: 200 },
      ),
    )
    vi.stubGlobal('fetch', fetchMock)
    render(<App />)

    expect(fetchMock).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Carteira' }))
    expect(
      await screen.findByRole('heading', {
        name: 'Explore a demonstração sem criar uma conta.',
      }),
    ).toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledOnce()
    await user.click(screen.getByRole('button', { name: 'Ativos' }))
    await user.click(screen.getByRole('button', { name: 'Carteira' }))
    expect(
      screen.getByRole('heading', {
        name: 'Explore a demonstração sem criar uma conta.',
      }),
    ).toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledOnce()
  }, 10000)

  it('rechecks an authenticated session before showing the wallet on return', async () => {
    const user = userEvent.setup()
    let authenticated = true
    const fetchMock = vi.fn(async (path: string) =>
      path === '/api/v1/session'
        ? Response.json({
            authenticated,
            displayName: authenticated ? 'Titular fictício' : null,
            loginMode: 'local',
            walletAvailable: true,
          })
        : Response.json({ portfolios: [] }),
    )
    vi.stubGlobal('fetch', fetchMock)
    render(<App />)
    await user.click(screen.getByRole('button', { name: 'Carteira' }))
    expect(await screen.findByText('Titular fictício')).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Ativos' }))
    authenticated = false
    await user.click(screen.getByRole('button', { name: 'Carteira' }))

    expect(screen.queryByText('Titular fictício')).not.toBeInTheDocument()
    expect(
      await screen.findByRole('button', {
        name: 'Entrar com usuário fictício',
      }),
    ).toBeVisible()
    expect(
      fetchMock.mock.calls.filter(([path]) => path === '/api/v1/session'),
    ).toHaveLength(3)
  })

  it('opens with the portfolio overview and navigates to the simulator', async () => {
    const user = userEvent.setup()
    render(<App />)

    expect(
      screen.getByRole('heading', {
        name: 'Sua carteira, organizada em um só lugar.',
      }),
    ).toBeInTheDocument()
    expect(screen.getByText('Dados sintéticos')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Simulador' }))

    expect(screen.getByText('Módulo inicial')).toBeInTheDocument()
    expect(
      screen.getByText(/primeiro módulo de uma plataforma de carteira/i),
    ).toBeInTheDocument()
    expect(
      screen.getByText(/registrar compras, vendas e cotações manuais/i),
    ).toHaveTextContent(
      'Uma fotografia da carteira salva pode preencher a simulação por classe.',
    )
    expect(screen.getByText(/use apenas valores fictícios/i)).toHaveTextContent(
      'as entradas são enviadas à API para o cálculo',
    )
    await waitFor(() => expect(screen.getByRole('main')).toHaveFocus())
  })

  it('opens the asset explorer without API calls and exposes only the active page', async () => {
    const user = userEvent.setup()
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    render(<App />)

    expect(
      within(screen.getByRole('navigation', { name: 'Navegação principal' }))
        .getAllByRole('button')
        .map((button) => button.textContent),
    ).toEqual(['Visão geral', 'Ativos', 'Simulador', 'Carteira'])
    expect(screen.getByRole('button', { name: 'Visão geral' })).toHaveAttribute(
      'aria-current',
      'page',
    )
    await user.click(screen.getByRole('button', { name: 'Ativos' }))

    expect(screen.getByRole('button', { name: 'Ativos' })).toHaveAttribute(
      'aria-current',
      'page',
    )
    expect(
      screen.getByRole('button', { name: 'Visão geral' }),
    ).not.toHaveAttribute('aria-current')
    expect(
      screen.getByRole('button', { name: 'Simulador' }),
    ).not.toHaveAttribute('aria-current')
    expect(
      screen.getByRole('heading', {
        name: 'Explore os ativos da demonstração.',
      }),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('heading', {
        name: 'Sua carteira, organizada em um só lugar.',
      }),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByLabelText('Quanto você quer aportar?'),
    ).not.toBeVisible()
    expect(fetchMock).not.toHaveBeenCalled()
    await waitFor(() => expect(screen.getByRole('main')).toHaveFocus())
  })

  it('preserves asset filters across views without replacing the simulator draft', async () => {
    const user = userEvent.setup()
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    render(<App />)

    await user.click(screen.getByRole('button', { name: 'Simulador' }))
    const contribution = screen.getByLabelText('Quanto você quer aportar?')
    await user.clear(contribution)
    await user.type(contribution, '1234,00')
    await user.click(screen.getByRole('button', { name: 'Ativos' }))
    await user.click(screen.getByRole('button', { name: 'FIIs' }))
    await user.type(screen.getByLabelText('Buscar ativos'), 'SYN-FII')

    await user.click(screen.getByRole('button', { name: 'Visão geral' }))
    await user.click(screen.getByRole('button', { name: 'Ativos' }))

    expect(screen.getByLabelText('Buscar ativos')).toHaveValue('SYN-FII')
    expect(screen.getByRole('button', { name: 'FIIs' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )

    await user.click(screen.getByRole('button', { name: 'Simulador' }))
    expect(screen.getByLabelText('Quanto você quer aportar?')).toHaveValue(
      '1234,00',
    )
    expect(screen.getAllByRole('group')).toHaveLength(4)
    expect(screen.getByLabelText('Valor atual de Ações')).toHaveValue('4800,00')
    await user.click(screen.getByRole('button', { name: 'Ativos' }))
    expect(screen.getByLabelText('Buscar ativos')).toHaveValue('SYN-FII')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('keeps asset details across views and refocuses them only on explicit activation', async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.click(screen.getByRole('button', { name: 'Ativos' }))
    const trigger = screen.getByRole('button', {
      name: 'Ver detalhes de SYN-FII-01',
    })
    const heading = screen.getByRole('heading', { name: 'Detalhes do ativo' })
    const scrollIntoView = vi.fn()
    heading.scrollIntoView = scrollIntoView
    await user.click(trigger)
    expect(heading).toHaveFocus()

    await user.click(screen.getByRole('button', { name: 'Visão geral' }))
    await user.click(screen.getByRole('button', { name: 'Ativos' }))
    expect(screen.getByRole('main')).toHaveFocus()
    expect(trigger).toHaveAttribute('aria-expanded', 'true')
    expect(scrollIntoView).toHaveBeenCalledTimes(1)

    trigger.focus()
    await user.keyboard('{Enter}')
    expect(heading).toHaveFocus()
    expect(scrollIntoView).toHaveBeenCalledTimes(2)
  })

  it('opens assets for the overview category and resets asset filters only on explicit transfer', async () => {
    const user = userEvent.setup()
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    render(<App />)

    await user.click(screen.getByRole('button', { name: 'Ativos' }))
    await user.click(screen.getByRole('button', { name: 'Ações' }))
    await user.type(screen.getByLabelText('Buscar ativos'), 'SYN-STK-01')
    await user.click(
      screen.getByRole('button', { name: 'Ver detalhes de SYN-STK-01' }),
    )
    expect(
      screen.getByRole('region', { name: 'Detalhes do ativo' }),
    ).toHaveTextContent('Empresa Horizonte — exemplo')

    await user.click(screen.getByRole('button', { name: 'Visão geral' }))
    await user.click(screen.getByRole('button', { name: 'FIIs' }))
    await user.click(
      screen.getByRole('button', { name: 'Explorar ativos de FIIs' }),
    )

    expect(screen.getByRole('button', { name: 'Ativos' })).toHaveAttribute(
      'aria-current',
      'page',
    )
    expect(screen.getByLabelText('Buscar ativos')).toHaveValue('')
    expect(screen.getByRole('button', { name: 'FIIs' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(screen.getByRole('status')).toHaveTextContent(
      'Mostrando 2 de 7 ativos.',
    )
    expect(
      screen.getByRole('region', { name: 'Detalhes do ativo' }),
    ).toHaveTextContent('Um ativo, uma visão mais próxima.')

    await user.type(screen.getByLabelText('Buscar ativos'), 'SYN-FII-02')
    await user.click(screen.getByRole('button', { name: 'Visão geral' }))
    await user.click(screen.getByRole('button', { name: 'Ativos' }))
    expect(screen.getByLabelText('Buscar ativos')).toHaveValue('SYN-FII-02')
    expect(screen.getByRole('button', { name: 'FIIs' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )

    await user.click(screen.getByRole('button', { name: 'Visão geral' }))
    await user.click(screen.getByRole('button', { name: 'Todos' }))
    await user.click(
      screen.getByRole('button', { name: 'Explorar todos os ativos' }),
    )
    expect(screen.getByLabelText('Buscar ativos')).toHaveValue('')
    expect(screen.getByRole('button', { name: 'Todos' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(screen.getByRole('status')).toHaveTextContent(
      'Mostrando 7 de 7 ativos.',
    )
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('preserves the simulator draft and result when switching views', async () => {
    const user = userEvent.setup()
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            method: 'PROPORTIONAL_MONETARY_DEFICIT_V1',
            currency: 'BRL',
            currentTotal: '10000.00',
            contribution: '2500.00',
            projectedTotal: '12500.00',
            allocations: [
              {
                classId: 'stocks',
                name: 'Ações',
                currentAmount: '4800.00',
                currentPercentage: '48.0000',
                targetPercentage: '40.0000',
                targetAmount: '5000.00',
                monetaryDeficit: '200.00',
                suggestedContribution: '200.00',
                projectedAmount: '5000.00',
                projectedPercentage: '40.0000',
              },
              {
                classId: 'real-estate-funds',
                name: 'FIIs',
                currentAmount: '1800.00',
                currentPercentage: '18.0000',
                targetPercentage: '25.0000',
                targetAmount: '3125.00',
                monetaryDeficit: '1325.00',
                suggestedContribution: '1325.00',
                projectedAmount: '3125.00',
                projectedPercentage: '25.0000',
              },
              {
                classId: 'etfs',
                name: 'ETFs',
                currentAmount: '1400.00',
                currentPercentage: '14.0000',
                targetPercentage: '15.0000',
                targetAmount: '1875.00',
                monetaryDeficit: '475.00',
                suggestedContribution: '475.00',
                projectedAmount: '1875.00',
                projectedPercentage: '15.0000',
              },
              {
                classId: 'fixed-income',
                name: 'Renda fixa',
                currentAmount: '2000.00',
                currentPercentage: '20.0000',
                targetPercentage: '20.0000',
                targetAmount: '2500.00',
                monetaryDeficit: '500.00',
                suggestedContribution: '500.00',
                projectedAmount: '2500.00',
                projectedPercentage: '20.0000',
              },
            ],
            disclaimer: 'Simulação educacional.',
          }),
          {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          },
        ),
      ),
    )
    render(<App />)

    await user.click(screen.getByRole('button', { name: 'Simulador' }))
    const contribution = screen.getByLabelText('Quanto você quer aportar?')
    await user.clear(contribution)
    await user.type(contribution, '2500,00')
    await user.click(
      screen.getByRole('button', { name: 'Simular distribuição' }),
    )
    expect(
      await screen.findByRole('heading', {
        name: 'Distribuição do novo aporte',
      }),
    ).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Ativos' }))
    await user.type(screen.getByLabelText('Buscar ativos'), 'SYN-FII')
    await user.click(screen.getByRole('button', { name: 'Visão geral' }))
    await user.click(screen.getByRole('button', { name: 'Simulador' }))

    expect(screen.getByLabelText('Quanto você quer aportar?')).toHaveValue(
      '2500,00',
    )
    expect(
      screen.getByRole('heading', { name: 'Distribuição do novo aporte' }),
    ).toBeInTheDocument()
  })

  it('uses the synthetic overview as an explicit five-class simulation draft and resets only on another transfer', async () => {
    const user = userEvent.setup()
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          method: 'PROPORTIONAL_MONETARY_DEFICIT_V1',
          currency: 'BRL',
          currentTotal: '60000.00',
          contribution: '2000.00',
          projectedTotal: '62000.00',
          allocations: [],
          disclaimer: 'Simulação educacional.',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    )
    vi.stubGlobal('fetch', fetchMock)
    render(<App />)

    expect(fetchMock).not.toHaveBeenCalled()
    await user.click(
      screen.getByRole('button', { name: 'Simular esta demonstração' }),
    )

    expect(
      screen.getByText(
        /valores sintéticos da visão geral, incluindo caixa hipotético/i,
      ),
    ).toBeInTheDocument()
    expect(screen.getAllByRole('group')).toHaveLength(5)
    expect(screen.getByLabelText('Valor atual de Ações')).toHaveValue(
      '24000,00',
    )
    expect(screen.getByLabelText('Valor atual de FIIs')).toHaveValue('12000,00')
    expect(screen.getByLabelText('Valor atual de ETFs')).toHaveValue('9000,00')
    expect(screen.getByLabelText('Valor atual de Renda fixa')).toHaveValue(
      '12000,00',
    )
    expect(screen.getByLabelText('Valor atual de Caixa')).toHaveValue('3000,00')
    expect(screen.getByLabelText('Meta percentual de Caixa')).toHaveValue(
      '5,00',
    )
    expect(fetchMock).not.toHaveBeenCalled()

    await user.click(
      screen.getByRole('button', { name: 'Simular distribuição' }),
    )

    expect(
      await screen.findByRole('heading', {
        name: 'Distribuição do novo aporte',
      }),
    ).toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledOnce()
    const requestOptions = fetchMock.mock.calls[0]?.[1] as RequestInit
    const requestBody = JSON.parse(requestOptions.body as string) as {
      contribution: string
      allocations: Array<{
        classId: string
        currentAmount: string
        targetPercentage: string
      }>
    }
    expect(requestBody.contribution).toBe('2000.00')
    expect(requestBody.allocations).toHaveLength(5)
    expect(requestBody.allocations).toContainEqual(
      expect.objectContaining({
        classId: 'cash',
        currentAmount: '3000.00',
        targetPercentage: '5.00',
      }),
    )

    await user.click(screen.getByRole('button', { name: 'Visão geral' }))
    await user.click(screen.getByRole('button', { name: 'Simulador' }))
    expect(
      screen.getByRole('heading', { name: 'Distribuição do novo aporte' }),
    ).toBeInTheDocument()
    expect(screen.getByLabelText('Valor atual de Caixa')).toHaveValue('3000,00')

    await user.click(screen.getByRole('button', { name: 'Visão geral' }))
    await user.click(
      screen.getByRole('button', { name: 'Simular esta demonstração' }),
    )
    expect(
      screen.queryByRole('heading', { name: 'Distribuição do novo aporte' }),
    ).not.toBeInTheDocument()
    expect(screen.getByLabelText('Valor atual de Caixa')).toHaveValue('3000,00')
    expect(fetchMock).toHaveBeenCalledOnce()
  })

  it.each([false, true])(
    'opens every page at the document top with reduced motion set to %s',
    async (reducedMotion) => {
      const user = userEvent.setup()
      const scrollTo = vi.mocked(window.scrollTo)
      vi.stubGlobal(
        'matchMedia',
        vi.fn((query: string) => ({
          matches:
            query === '(prefers-reduced-motion: reduce)' && reducedMotion,
        })),
      )
      render(<App />)

      for (const page of ['Ativos', 'Simulador', 'Visão geral']) {
        scrollTo.mockClear()
        await user.click(screen.getByRole('button', { name: page }))

        await waitFor(() =>
          expect(scrollTo).toHaveBeenCalledWith({
            top: 0,
            left: 0,
            behavior: 'instant',
          }),
        )
        expect(screen.getByRole('main')).toHaveFocus()
      }
    },
  )

  it('switches color theme and persists the visual preference', async () => {
    const user = userEvent.setup()
    vi.stubGlobal(
      'matchMedia',
      vi.fn(() => ({ matches: false })),
    )

    render(<App />)

    expect(document.documentElement).toHaveAttribute('data-theme', 'light')
    await user.click(screen.getByRole('button', { name: 'Ativar modo escuro' }))

    expect(document.documentElement).toHaveAttribute('data-theme', 'dark')
    expect(window.localStorage.getItem('portfolio-planner-theme')).toBe('dark')
    expect(
      screen.getByRole('button', { name: 'Ativar modo claro' }),
    ).toBeInTheDocument()
  })

  it('restores a previously saved color theme', () => {
    window.localStorage.setItem('portfolio-planner-theme', 'dark')
    vi.stubGlobal(
      'matchMedia',
      vi.fn(() => ({ matches: false })),
    )

    render(<App />)

    expect(document.documentElement).toHaveAttribute('data-theme', 'dark')
    expect(
      screen.getByRole('button', { name: 'Ativar modo claro' }),
    ).toBeInTheDocument()
  })

  it('uses the system color theme when no preference was saved', () => {
    const matchMedia = vi.fn((query: string) => ({
      matches: query === '(prefers-color-scheme: dark)',
    }))
    vi.stubGlobal('matchMedia', matchMedia)

    render(<App />)

    expect(matchMedia).toHaveBeenCalledWith('(prefers-color-scheme: dark)')
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark')
  })
})
