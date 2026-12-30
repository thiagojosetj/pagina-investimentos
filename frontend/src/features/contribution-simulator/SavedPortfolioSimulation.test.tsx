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
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ContributionSimulator } from './ContributionSimulator'
import { simulateContribution } from './api'
import { createDemoSimulationPreset } from '../portfolio-overview/demoPortfolio'
import {
  WalletApiError,
  readPortfolios,
  readSession,
  readSimulationSnapshot,
} from '../saved-portfolio/api'
import type {
  PortfolioSimulationSnapshot,
  SavedPortfolio,
} from '../saved-portfolio/contracts'

vi.mock('./api', () => ({ simulateContribution: vi.fn() }))
vi.mock('../saved-portfolio/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../saved-portfolio/api')>()),
  readPortfolios: vi.fn(),
  readSession: vi.fn(),
  readSimulationSnapshot: vi.fn(),
}))

const firstSnapshot: PortfolioSimulationSnapshot = {
  portfolioId: 'portfolio-one',
  portfolioName: 'Carteira fictícia',
  portfolioVersion: 1,
  currency: 'BRL',
  capturedAt: '2026-12-01T12:00:00Z',
  totalAmount: '0.02',
  totalUnrealizedResult: '-1.98',
  classes: [
    {
      classId: 'class-one',
      name: 'Ações',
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
      classId: 'class-two',
      name: 'Fundos',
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

const portfolio = (id: string): SavedPortfolio => ({
  id,
  name: 'Carteira fictícia',
  currency: 'BRL',
  version: 1,
  createdAt: '2026-12-01T12:00:00Z',
  updatedAt: '2026-12-01T12:00:00Z',
  targets: [],
})

beforeEach(() => {
  vi.mocked(readSession).mockResolvedValue({
    authenticated: true,
    walletAvailable: true,
    loginMode: 'local',
  })
  vi.mocked(readPortfolios).mockResolvedValue([
    {
      id: 'portfolio-one',
      name: 'Carteira fictícia',
      currency: 'BRL',
      version: 1,
      createdAt: '2026-12-01T12:00:00Z',
      updatedAt: '2026-12-01T12:00:00Z',
      targets: [],
    },
  ])
  vi.mocked(readSimulationSnapshot).mockResolvedValue(firstSnapshot)
})

afterEach(() => {
  cleanup()
  vi.resetAllMocks()
})

async function choosePortfolio(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'Usar minha carteira' }))
  await screen.findByLabelText('Carteira salva')
  await user.selectOptions(
    screen.getByLabelText('Carteira salva'),
    'portfolio-one',
  )
  await screen.findByText(/Fotografia de Carteira fictícia/)
}

describe('simulator with saved portfolio', () => {
  async function startPendingWalletEntry(route: 'selector' | 'shortcut') {
    const user = userEvent.setup()
    let resolve!: (value: SavedPortfolio[]) => void
    let reject!: (error: Error) => void
    const list = new Promise<SavedPortfolio[]>((accept, fail) => {
      resolve = accept
      reject = fail
    })
    vi.mocked(readPortfolios).mockReturnValueOnce(list)
    const { rerender } = render(<ContributionSimulator />)
    const contribution = screen.getByLabelText('Quanto você quer aportar?')
    const sales = screen.getByRole('switch', { name: /Incluir vendas/ })
    fireEvent.change(contribution, { target: { value: '987,65' } })
    fireEvent.click(sales)
    const request =
      route === 'shortcut' ? { version: 1, portfolioId: 'portfolio-one' } : null
    if (request) {
      rerender(<ContributionSimulator portfolioRequest={request} />)
    } else {
      await user.click(
        screen.getByRole('button', { name: 'Usar minha carteira' }),
      )
    }
    await screen.findByText('Consultando a carteira…')
    const submit = screen.getByRole('button', { name: 'Simular distribuição' })
    return {
      user,
      contribution,
      sales,
      submit,
      resolve,
      reject,
      rerender,
      request,
    }
  }

  it.each(['selector', 'shortcut'] as const)(
    'locks the manual draft during pending wallet entry via the %s',
    async (route) => {
      const { user, contribution, sales, submit, resolve } =
        await startPendingWalletEntry(route)
      await user.type(contribution, '432,10')
      await user.click(sales)
      expect(contribution).toHaveValue('987,65')
      expect(sales).toBeChecked()
      expect(contribution).toBeDisabled()
      expect(sales).toBeDisabled()
      expect(screen.getByLabelText('Nome da classe 1')).toBeDisabled()
      expect(screen.getByLabelText('Valor atual de Ações')).toBeDisabled()
      expect(screen.getByLabelText('Meta percentual de Ações')).toBeDisabled()
      expect(
        screen.getByRole('button', { name: 'Remover Ações' }),
      ).toBeDisabled()
      expect(
        screen.getByRole('button', { name: 'Adicionar classe' }),
      ).toBeDisabled()
      expect(
        screen.getByRole('button', { name: 'Restaurar exemplo' }),
      ).toBeDisabled()
      expect(submit).toBeDisabled()
      await act(async () => resolve([portfolio('portfolio-one')]))
      if (route === 'selector') {
        await user.selectOptions(
          await screen.findByLabelText('Carteira salva'),
          'portfolio-one',
        )
      }
      await screen.findByText(/Fotografia de Carteira fictícia/)
      expect(submit).toBeEnabled()
      await user.click(
        screen.getByRole('button', { name: 'Voltar ao modo manual' }),
      )
      expect(contribution).toBeEnabled()
      expect(contribution).toHaveValue('987,65')
      expect(sales).toBeChecked()
      expect(simulateContribution).not.toHaveBeenCalled()
    },
  )

  it('blocks click, Enter and direct form submission during pending wallet entry', async () => {
    const { user, submit, reject, contribution, sales } =
      await startPendingWalletEntry('selector')
    await user.click(submit)
    await user.type(screen.getByLabelText('Nome da classe 1'), '{Enter}')
    fireEvent.submit(submit.closest('form')!)
    expect(simulateContribution).not.toHaveBeenCalled()
    reject(new WalletApiError(503, 'Falha na lista.'))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Falha na lista.',
    )
    expect(contribution).toBeEnabled()
    expect(sales).toBeEnabled()
    expect(submit).toBeEnabled()
    expect(screen.getByLabelText('Nome da classe 1')).toBeEnabled()
    expect(
      screen.getByRole('button', { name: 'Restaurar exemplo' }),
    ).toBeEnabled()
    await user.clear(contribution)
    await user.type(contribution, '432,10')
    vi.mocked(simulateContribution).mockResolvedValueOnce({
      method: 'TARGET_CLASS_REBALANCING_WITH_SIMULATED_SALES_V1',
      currency: 'BRL',
      currentTotal: '10000.00',
      contribution: '432.10',
      projectedTotal: '10432.10',
      includeSales: true,
      allocations: [],
      disclaimer: 'Simulação fictícia.',
    })
    await user.click(submit)
    expect(await screen.findByText('Equalização por classe')).toBeVisible()
    expect(simulateContribution).toHaveBeenCalledOnce()
    expect(vi.mocked(simulateContribution).mock.calls[0]?.[0]).toMatchObject({
      contribution: '432.10',
      includeSales: true,
    })
  })

  it.each(['selector', 'shortcut'] as const)(
    'cancels pending wallet entry via the %s and ignores a late list after returning',
    async (route) => {
      const { user, contribution, resolve, rerender, request } =
        await startPendingWalletEntry(route)
      const signal = vi.mocked(readPortfolios).mock.calls[0]?.[0]
      rerender(
        <ContributionSimulator active={false} portfolioRequest={request} />,
      )
      rerender(<ContributionSimulator active portfolioRequest={request} />)
      expect(signal?.aborted).toBe(true)
      expect(
        screen.queryByText('Consultando a carteira…'),
      ).not.toBeInTheDocument()
      await user.clear(contribution)
      await user.type(contribution, '432,10')
      await act(async () => resolve([portfolio('portfolio-one')]))
      expect(screen.queryByLabelText('Carteira salva')).not.toBeInTheDocument()
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      expect(readSimulationSnapshot).not.toHaveBeenCalled()
      expect(contribution).toHaveValue('432,10')
      await choosePortfolio(user)
      await user.click(
        screen.getByRole('button', { name: 'Voltar ao modo manual' }),
      )
      expect(contribution).toHaveValue('432,10')
    },
  )

  it('opens the requested portfolio with a new snapshot and keeps the manual draft', async () => {
    const user = userEvent.setup()
    const { rerender } = render(<ContributionSimulator active />)
    await user.clear(screen.getByLabelText('Quanto você quer aportar?'))
    await user.type(
      screen.getByLabelText('Quanto você quer aportar?'),
      '350,00',
    )

    rerender(
      <ContributionSimulator
        active
        portfolioRequest={{ version: 1, portfolioId: 'portfolio-one' }}
      />,
    )

    expect(
      await screen.findByText(/Fotografia de Carteira fictícia/),
    ).toBeVisible()
    expect(screen.getByLabelText('Carteira salva')).toHaveValue('portfolio-one')
    expect(readSession).toHaveBeenCalled()
    expect(readPortfolios).toHaveBeenCalled()
    expect(readSimulationSnapshot).toHaveBeenCalledWith(
      'portfolio-one',
      expect.any(AbortSignal),
    )
    expect(simulateContribution).not.toHaveBeenCalled()

    await user.click(
      screen.getByRole('button', { name: 'Voltar ao modo manual' }),
    )
    expect(screen.getByLabelText('Quanto você quer aportar?')).toHaveValue(
      '350,00',
    )
  })

  it('does not fetch a requested portfolio absent from the authorized list', async () => {
    render(
      <ContributionSimulator
        portfolioRequest={{ version: 1, portfolioId: 'other-user' }}
      />,
    )

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Carteira não disponível',
    )
    expect(readSimulationSnapshot).not.toHaveBeenCalled()
    expect(simulateContribution).not.toHaveBeenCalled()
  })

  it('replaces the first portfolio when the shortcut requests another one', async () => {
    vi.mocked(readPortfolios).mockResolvedValue([
      {
        id: 'portfolio-one',
        name: 'Primeira',
        currency: 'BRL',
        version: 1,
        createdAt: '',
        updatedAt: '',
        targets: [],
      },
      {
        id: 'portfolio-two',
        name: 'Segunda',
        currency: 'BRL',
        version: 1,
        createdAt: '',
        updatedAt: '',
        targets: [],
      },
    ])
    vi.mocked(readSimulationSnapshot).mockImplementation(async (portfolioId) =>
      portfolioId === 'portfolio-two'
        ? {
            ...firstSnapshot,
            portfolioId,
            portfolioName: 'Segunda',
            totalAmount: '9.00',
            classes: [
              { ...firstSnapshot.classes[0]!, currentAmount: '9.00' },
              firstSnapshot.classes[1]!,
            ],
          }
        : firstSnapshot,
    )
    const { rerender } = render(
      <ContributionSimulator
        portfolioRequest={{ version: 1, portfolioId: 'portfolio-one' }}
      />,
    )
    expect(
      await screen.findByText(/Fotografia de Carteira fictícia/),
    ).toBeVisible()

    rerender(
      <ContributionSimulator
        portfolioRequest={{ version: 2, portfolioId: 'portfolio-two' }}
      />,
    )
    expect(await screen.findByText(/Fotografia de Segunda/)).toBeVisible()
    expect(
      screen.queryByText(/Fotografia de Carteira fictícia/),
    ).not.toBeInTheDocument()
    expect(screen.getByLabelText('Carteira salva')).toHaveValue('portfolio-two')
    expect(screen.getByLabelText('Valor atual de Ações')).toHaveValue('9,00')
    expect(simulateContribution).not.toHaveBeenCalled()
  })

  it('clears a prior snapshot when the new shortcut loses the session', async () => {
    const { rerender } = render(
      <ContributionSimulator
        portfolioRequest={{ version: 1, portfolioId: 'portfolio-one' }}
      />,
    )
    expect(
      await screen.findByText(/Fotografia de Carteira fictícia/),
    ).toBeVisible()
    vi.mocked(readSession).mockResolvedValue({
      authenticated: false,
      walletAvailable: true,
      loginMode: 'local',
    })

    rerender(
      <ContributionSimulator
        portfolioRequest={{ version: 2, portfolioId: 'portfolio-one' }}
      />,
    )
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Entre na aba Carteira',
    )
    expect(
      screen.queryByText(/Fotografia de Carteira fictícia/),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole('option', { name: 'Carteira fictícia' }),
    ).not.toBeInTheDocument()
    expect(simulateContribution).not.toHaveBeenCalled()
  })

  it('hides the prior portfolio when its access disappears', async () => {
    const { rerender } = render(
      <ContributionSimulator
        portfolioRequest={{ version: 1, portfolioId: 'portfolio-one' }}
      />,
    )
    expect(
      await screen.findByText(/Fotografia de Carteira fictícia/),
    ).toBeVisible()
    vi.mocked(readPortfolios).mockResolvedValue([])
    const snapshotReads = vi.mocked(readSimulationSnapshot).mock.calls.length

    rerender(
      <ContributionSimulator
        portfolioRequest={{ version: 2, portfolioId: 'portfolio-one' }}
      />,
    )
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Carteira não disponível',
    )
    expect(
      screen.queryByRole('option', { name: 'Carteira fictícia' }),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByText(/Fotografia de Carteira fictícia/),
    ).not.toBeInTheDocument()
    expect(readSimulationSnapshot).toHaveBeenCalledTimes(snapshotReads)
    expect(simulateContribution).not.toHaveBeenCalled()
  })

  async function tryWalletWithoutSession(walletAvailable: boolean) {
    const user = userEvent.setup()
    vi.mocked(readSession).mockResolvedValueOnce({
      authenticated: false,
      walletAvailable,
      loginMode: walletAvailable ? 'local' : 'demo',
    })
    render(<ContributionSimulator />)
    const contribution = screen.getByLabelText('Quanto você quer aportar?')
    fireEvent.change(contribution, { target: { value: '432,10' } })
    await user.click(screen.getByRole('switch', { name: /Incluir vendas/ }))
    await user.click(
      screen.getByRole('button', { name: 'Usar minha carteira' }),
    )
    const warning = await screen.findByRole('alert')
    expect(readPortfolios).not.toHaveBeenCalled()
    expect(readSimulationSnapshot).not.toHaveBeenCalled()
    expect(simulateContribution).not.toHaveBeenCalled()
    return { user, warning, contribution }
  }

  it('explains wallet availability in the demo and preserves the draft for retry', async () => {
    const { user, warning, contribution } = await tryWalletWithoutSession(false)
    expect(warning).toHaveTextContent(/carteiras salvas.*indisponíveis/i)
    expect(warning).toHaveTextContent(/simular manualmente/i)
    expect(warning).not.toHaveTextContent(/entre|login/i)
    expect(contribution).toHaveValue('432,10')
    expect(screen.getByRole('switch', { name: /Incluir vendas/ })).toBeChecked()

    await choosePortfolio(user)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    await user.click(
      screen.getByRole('button', { name: 'Voltar ao modo manual' }),
    )
    expect(screen.getByLabelText('Quanto você quer aportar?')).toHaveValue(
      '432,10',
    )
    expect(screen.getByRole('switch', { name: /Incluir vendas/ })).toBeChecked()
  })

  it('shows the sign-in wallet warning only when available and clears it on example reset', async () => {
    const { user, warning, contribution } = await tryWalletWithoutSession(true)
    expect(warning).toHaveTextContent('Entre na aba Carteira')
    await user.click(screen.getByRole('button', { name: 'Restaurar exemplo' }))
    expect(contribution).toHaveValue('2000,00')
    expect(
      screen.getByRole('switch', { name: /Incluir vendas/ }),
    ).not.toBeChecked()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it.each(['result', 'error'])(
    'clears the wallet warning across tabs without refreshing or losing the manual %s',
    async (outcome) => {
      const user = userEvent.setup()
      const { rerender } = render(<ContributionSimulator active />)
      const contribution = screen.getByLabelText('Quanto você quer aportar?')
      fireEvent.change(contribution, { target: { value: '432,10' } })
      await user.click(screen.getByRole('switch', { name: /Incluir vendas/ }))
      if (outcome === 'result') {
        vi.mocked(simulateContribution).mockResolvedValueOnce({
          method: 'TARGET_CLASS_REBALANCING_WITH_SIMULATED_SALES_V1',
          currency: 'BRL',
          currentTotal: '10000.00',
          contribution: '432.10',
          projectedTotal: '10432.10',
          includeSales: true,
          allocations: [],
          disclaimer: 'Simulação fictícia.',
        })
      } else {
        vi.mocked(simulateContribution).mockRejectedValueOnce(
          new Error('Falha na simulação manual.'),
        )
      }
      await user.click(
        screen.getByRole('button', { name: 'Simular distribuição' }),
      )
      const manualFeedback = await screen.findByText(
        outcome === 'result'
          ? 'Equalização por classe'
          : 'Falha na simulação manual.',
      )
      vi.mocked(readSession).mockResolvedValueOnce({
        authenticated: false,
        walletAvailable: true,
        loginMode: 'local',
      })
      await user.click(
        screen.getByRole('button', { name: 'Usar minha carteira' }),
      )
      expect(await screen.findByText(/Entre na aba Carteira/)).toBeVisible()

      rerender(<ContributionSimulator active={false} />)
      rerender(<ContributionSimulator active />)

      expect(
        screen.queryByText(/Entre na aba Carteira/),
      ).not.toBeInTheDocument()
      expect(manualFeedback).toBeVisible()
      expect(contribution).toHaveValue('432,10')
      expect(
        screen.getByRole('switch', { name: /Incluir vendas/ }),
      ).toBeChecked()
      expect(simulateContribution).toHaveBeenCalledOnce()
      expect(readSession).toHaveBeenCalledOnce()
      expect(readPortfolios).not.toHaveBeenCalled()
      expect(readSimulationSnapshot).not.toHaveBeenCalled()
      await choosePortfolio(user)
    },
  )

  it('clears the wallet warning when simulating the manual draft', async () => {
    const { user } = await tryWalletWithoutSession(false)
    vi.mocked(simulateContribution).mockResolvedValueOnce({
      method: 'TARGET_CLASS_REBALANCING_WITH_SIMULATED_SALES_V1',
      currency: 'BRL',
      currentTotal: '10000.00',
      contribution: '432.10',
      projectedTotal: '10432.10',
      includeSales: true,
      allocations: [],
      disclaimer: 'Simulação fictícia.',
    })
    await user.click(
      screen.getByRole('button', { name: 'Simular distribuição' }),
    )
    expect(await screen.findByText('Equalização por classe')).toBeVisible()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(vi.mocked(simulateContribution).mock.calls[0]?.[0]).toMatchObject({
      contribution: '432.10',
      includeSales: true,
    })
  })

  it('replaces the wallet warning with the current manual simulation error', async () => {
    const { user } = await tryWalletWithoutSession(false)
    vi.mocked(simulateContribution).mockRejectedValueOnce(
      new Error('Falha na simulação manual.'),
    )
    await user.click(
      screen.getByRole('button', { name: 'Simular distribuição' }),
    )
    expect(await screen.findByText('Falha na simulação manual.')).toBeVisible()
    expect(screen.getAllByRole('alert')).toHaveLength(1)
  })

  function expectNoWalletAllocations() {
    expect(
      screen.queryAllByLabelText(
        /^(Nome da classe|Valor atual de|Meta percentual de) /,
      ),
    ).toHaveLength(0)
    expect(screen.queryByText(/Soma das metas/)).not.toBeInTheDocument()
    expect(
      screen.queryByText(/Metas (in)?válidas|Meta inválida/),
    ).not.toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Simular distribuição' }),
    ).toBeDisabled()
  }

  it('shows an empty wallet without sending a simulation', async () => {
    const user = userEvent.setup()
    vi.mocked(readPortfolios).mockResolvedValue([])
    render(<ContributionSimulator />)

    await user.click(
      screen.getByRole('button', { name: 'Usar minha carteira' }),
    )

    expect(
      await screen.findByText(/Crie uma carteira na aba Carteira/),
    ).toBeInTheDocument()
    expectNoWalletAllocations()
    expect(readSimulationSnapshot).not.toHaveBeenCalled()
    expect(simulateContribution).not.toHaveBeenCalled()
  })

  it.each(['manual', 'demo'])(
    'keeps the %s draft separate from the unselected wallet and restores its source',
    async (source) => {
      const user = userEvent.setup()
      vi.mocked(readPortfolios).mockResolvedValue([
        portfolio('portfolio-one'),
        { ...portfolio('portfolio-two'), name: 'Segunda carteira' },
      ])
      render(
        <ContributionSimulator
          initialPreset={
            source === 'demo' ? createDemoSimulationPreset() : undefined
          }
        />,
      )
      const contribution = screen.getByLabelText('Quanto você quer aportar?')
      const sales = screen.getByRole('switch', { name: /Incluir vendas/ })
      fireEvent.change(screen.getByLabelText('Nome da classe 1'), {
        target: { value: 'Classe fictícia' },
      })
      fireEvent.change(
        screen.getByLabelText('Valor atual de Classe fictícia'),
        {
          target: { value: '875,43' },
        },
      )
      fireEvent.change(
        screen.getByLabelText('Meta percentual de Classe fictícia'),
        {
          target: { value: '31,25' },
        },
      )
      fireEvent.change(contribution, { target: { value: '432,10' } })
      await user.click(sales)
      await user.click(
        screen.getByRole('button', { name: 'Usar minha carteira' }),
      )

      expect(await screen.findByLabelText('Carteira salva')).toHaveValue('')
      expect(
        screen.getByRole('option', { name: 'Segunda carteira' }),
      ).toBeInTheDocument()
      expectNoWalletAllocations()
      expect(screen.queryByText(/caixa hipotético/)).not.toBeInTheDocument()
      expect(contribution).toHaveValue('432,10')
      expect(sales).toBeChecked()
      expect(readSimulationSnapshot).not.toHaveBeenCalled()

      await user.click(
        screen.getByRole('button', { name: 'Voltar ao modo manual' }),
      )
      expect(screen.getByLabelText('Nome da classe 1')).toHaveValue(
        'Classe fictícia',
      )
      expect(
        screen.getByLabelText('Valor atual de Classe fictícia'),
      ).toHaveValue('875,43')
      expect(
        screen.getByLabelText('Meta percentual de Classe fictícia'),
      ).toHaveValue('31,25')
      expect(screen.getByText(/Soma das metas/)).toHaveTextContent(
        source === 'demo' ? '96,25%' : '91,25%',
      )
      if (source === 'demo') {
        expect(screen.getByText(/caixa hipotético/)).toBeVisible()
        expect(screen.getByLabelText('Valor atual de Caixa')).toHaveValue(
          '3000,00',
        )
      } else {
        expect(screen.queryByText(/caixa hipotético/)).not.toBeInTheDocument()
      }
      expect(contribution).toHaveValue('432,10')
      expect(sales).toBeChecked()
      expect(simulateContribution).not.toHaveBeenCalled()
    },
  )

  it('removes the snapshot and target summary when deselecting a saved portfolio', async () => {
    const user = userEvent.setup()
    render(<ContributionSimulator />)
    await choosePortfolio(user)
    expect(screen.getAllByLabelText(/^Nome da classe /)).toHaveLength(2)
    expect(screen.getByLabelText('Meta percentual de Fundos')).toHaveValue(
      '40,0000',
    )
    expect(screen.getByText(/Soma das metas/)).toHaveTextContent('100,00%')
    await user.selectOptions(screen.getByLabelText('Carteira salva'), '')
    expect(
      screen.queryByText(/Fotografia de Carteira fictícia/),
    ).not.toBeInTheDocument()
    expectNoWalletAllocations()
    expect(readSimulationSnapshot).toHaveBeenCalledOnce()
    expect(simulateContribution).not.toHaveBeenCalled()
  })

  it('shows guidance without a target summary for a snapshot with no classes', async () => {
    const user = userEvent.setup()
    vi.mocked(readSimulationSnapshot).mockResolvedValueOnce({
      ...firstSnapshot,
      classes: [],
      totalAmount: '0.00',
      totalUnrealizedResult: '0.00',
    })
    render(<ContributionSimulator />)
    await choosePortfolio(user)
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Defina as classes e metas',
    )
    expectNoWalletAllocations()
  })

  it('loads rounded class values without simulating and restores the manual draft', async () => {
    const user = userEvent.setup()
    render(<ContributionSimulator />)
    await user.clear(screen.getByLabelText('Quanto você quer aportar?'))
    await user.type(
      screen.getByLabelText('Quanto você quer aportar?'),
      '350,00',
    )

    await choosePortfolio(user)

    expect(screen.getByLabelText('Valor atual de Ações')).toHaveValue('0,02')
    expect(screen.getByLabelText('Valor atual de Fundos')).toHaveValue('0,00')
    expect(screen.getAllByText(/fonte MANUAL/)).toHaveLength(2)
    expect(simulateContribution).not.toHaveBeenCalled()

    await user.click(
      screen.getByRole('button', { name: 'Voltar ao modo manual' }),
    )
    expect(screen.getByLabelText('Valor atual de Ações')).toHaveValue('4800,00')
    expect(screen.getByLabelText('Quanto você quer aportar?')).toHaveValue(
      '350,00',
    )
    expect(
      screen.queryByText(/Fotografia de Carteira fictícia/),
    ).not.toBeInTheDocument()
  })

  it.each([
    ['Café', 'Cafe\u0301'],
    ['Fundo Azul', 'Fundo Azul'],
    ['Fundo  Azul', 'Fundo Azul'],
  ])(
    'distinguishes matching snapshot labels for %s and %s as each price becomes available',
    async (firstName, secondName) => {
      const user = userEvent.setup()
      const onQuoteMissing = vi.fn()
      const stocks = firstSnapshot.classes[0]!
      const priced = { ...stocks.positions[0]!, name: firstName }
      const pending = {
        ...priced,
        marketValue: null,
        unrealizedResult: null,
        missingQuote: true,
        quotedAt: null,
        source: null,
      }
      const second = { ...pending, assetId: 'asset-two', name: secondName }
      const coded = { ...priced, assetId: 'asset-three', code: 'ZXQA4' }
      function snapshot(first: typeof priced) {
        return {
          ...firstSnapshot,
          totalAmount: null,
          totalUnrealizedResult: null,
          classes: [
            {
              ...stocks,
              currentAmount: null,
              unrealizedResult: null,
              complete: false,
              positions: [first, second, coded],
            },
            firstSnapshot.classes[1]!,
          ],
        }
      }
      vi.mocked(readSimulationSnapshot)
        .mockResolvedValueOnce(snapshot(pending))
        .mockResolvedValueOnce(snapshot(priced))
      render(<ContributionSimulator onQuoteMissing={onQuoteMissing} />)
      await choosePortfolio(user)

      async function checkPending(asset: typeof priced) {
        const note = within(screen.getByRole('note'))
        const label = `${asset.name} · Ações · Referência ${asset.assetId}`
        expect(note.getByRole('alert').textContent).toBe(
          `Lance uma cotação para ${label} na aba Carteira antes de simular.`,
        )
        const button = note.getByRole('button')
        expect(button.textContent).toBe(
          `Lançar cotação de ${label} na Carteira`,
        )
        expect(
          screen.getByRole('button', { name: 'Simular distribuição' }),
        ).toBeDisabled()
        await user.click(button)
        expect(onQuoteMissing).toHaveBeenLastCalledWith(
          'portfolio-one',
          asset.assetId,
        )
      }

      const rows = within(screen.getByRole('note')).getAllByRole('listitem')
      expect(rows[0]!.textContent).toBe(
        `Ações · ${firstName} · Referência asset-one: sem avaliação`,
      )
      expect(rows[1]!.textContent).toBe(
        `Ações · ${secondName} · Referência asset-two: sem avaliação`,
      )
      expect(rows[2]!.textContent).toContain(
        `Ações · ${firstName} · ZXQA4: R$ 0,01 · fonte MANUAL · cotação de`,
      )
      expect(rows[2]!.querySelector('time')).toHaveAttribute(
        'datetime',
        priced.quotedAt,
      )
      await checkPending(pending)
      await user.click(
        screen.getByRole('button', { name: 'Atualizar fotografia' }),
      )
      await screen.findByText(/Referência asset-one: R\$ 0,01/)
      await checkPending(second)
      expect(onQuoteMissing).toHaveBeenCalledTimes(2)
      expect(simulateContribution).not.toHaveBeenCalled()
    },
  )

  it.each([
    ['list', 'FIIs · Renda', 'ZXQA5', true],
    ['quote', 'ZXQA5 · FIIs', 'Renda', true],
    ['cross-format only', 'Renda · ZXQA5', 'FIIs', false],
  ] as const)(
    'checks composed snapshot labels separately for a %s match',
    async (_, className, assetName, needsReference) => {
      const user = userEvent.setup()
      const onQuoteMissing = vi.fn()
      const first = firstSnapshot.classes[0]!
      const priced = { ...first.positions[0]!, name: 'Renda', code: 'ZXQA5' }
      const pending = {
        ...first.positions[1]!,
        name: assetName,
        marketValue: null,
        unrealizedResult: null,
        missingQuote: true,
        quotedAt: null,
        source: null,
      }
      vi.mocked(readSimulationSnapshot).mockResolvedValueOnce({
        ...firstSnapshot,
        totalAmount: null,
        totalUnrealizedResult: null,
        classes: [
          { ...first, name: 'FIIs', positions: [priced] },
          {
            ...firstSnapshot.classes[1]!,
            name: className,
            currentAmount: null,
            unrealizedResult: null,
            complete: false,
            positions: [pending],
          },
        ],
      })
      render(<ContributionSimulator onQuoteMissing={onQuoteMissing} />)
      await choosePortfolio(user)
      const note = within(screen.getByRole('note'))
      const rows = note.getAllByRole('listitem')
      const firstId = needsReference ? ' · Referência asset-one' : ''
      const secondId = needsReference ? ' · Referência asset-two' : ''
      expect(rows[0]).toHaveTextContent(
        `FIIs · Renda · ZXQA5${firstId}: R$ 0,01`,
      )
      expect(rows[1]).toHaveTextContent(
        `${className} · ${assetName}${secondId}: sem avaliação`,
      )
      const quoteLabel = `${assetName} · ${className}${secondId}`
      expect(note.getByRole('alert')).toHaveTextContent(
        `Lance uma cotação para ${quoteLabel} na aba Carteira`,
      )
      await user.click(
        note.getByRole('button', {
          name: `Lançar cotação de ${quoteLabel} na Carteira`,
        }),
      )
      expect(onQuoteMissing).toHaveBeenCalledExactlyOnceWith(
        'portfolio-one',
        'asset-two',
      )
    },
  )

  it('uses distinct codes and classes without unnecessary references in the snapshot', async () => {
    const user = userEvent.setup()
    const onQuoteMissing = vi.fn()
    const stocks = firstSnapshot.classes[0]!
    const priced = { ...stocks.positions[0]!, name: 'Café', code: 'ZXQA4' }
    const pending = {
      ...priced,
      assetId: 'fund',
      marketValue: null,
      unrealizedResult: null,
      missingQuote: true,
      quotedAt: null,
      source: null,
    }
    vi.mocked(readSimulationSnapshot).mockResolvedValueOnce({
      ...firstSnapshot,
      totalAmount: null,
      totalUnrealizedResult: null,
      classes: [
        {
          ...stocks,
          positions: [priced, { ...priced, assetId: 'other', code: 'ZXQB4' }],
        },
        {
          ...firstSnapshot.classes[1]!,
          currentAmount: null,
          unrealizedResult: null,
          complete: false,
          positions: [pending],
        },
      ],
    })
    render(<ContributionSimulator onQuoteMissing={onQuoteMissing} />)
    await choosePortfolio(user)
    const note = screen.getByRole('note')
    expect(note).not.toHaveTextContent('Referência')
    expect(note).toHaveTextContent('Ações · Café · ZXQA4: R$ 0,01')
    expect(note).toHaveTextContent('Ações · Café · ZXQB4: R$ 0,01')
    expect(note).toHaveTextContent('Fundos · Café · ZXQA4: sem avaliação')
    expect(within(note).getByRole('alert')).toHaveTextContent(
      'Lance uma cotação para Café · ZXQA4 · Fundos na aba Carteira',
    )
    await user.click(
      within(note).getByRole('button', {
        name: 'Lançar cotação de Café · ZXQA4 · Fundos na Carteira',
      }),
    )
    expect(onQuoteMissing).toHaveBeenCalledExactlyOnceWith(
      'portfolio-one',
      'fund',
    )
  })

  async function leaveForMissingQuote(manualSales = false) {
    const user = userEvent.setup()
    const onQuoteMissing = vi.fn()
    vi.mocked(readSimulationSnapshot).mockResolvedValueOnce({
      ...firstSnapshot,
      totalAmount: null,
      totalUnrealizedResult: null,
      classes: [
        {
          ...firstSnapshot.classes[0]!,
          complete: false,
          currentAmount: null,
          unrealizedResult: null,
          positions: [
            {
              ...firstSnapshot.classes[0]!.positions[0]!,
              name: 'Ativo sem cotação',
              marketValue: null,
              unrealizedResult: null,
              missingQuote: true,
              quotedAt: null,
              source: null,
            },
          ],
        },
        firstSnapshot.classes[1]!,
      ],
    })
    const mounted = render(
      <ContributionSimulator onQuoteMissing={onQuoteMissing} />,
    )
    const contribution = screen.getByLabelText('Quanto você quer aportar?')
    const sales = screen.getByRole('switch', { name: /Incluir vendas/ })
    if (manualSales) fireEvent.click(sales)
    fireEvent.click(screen.getByRole('button', { name: 'Usar minha carteira' }))
    fireEvent.change(await screen.findByLabelText('Carteira salva'), {
      target: { value: 'portfolio-one' },
    })

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Lance uma cotação para Ativo sem cotação',
    )
    expect(
      screen.getByRole('button', { name: 'Simular distribuição' }),
    ).toBeDisabled()
    expect(simulateContribution).not.toHaveBeenCalled()
    fireEvent.change(contribution, { target: { value: '345,00' } })
    fireEvent.click(sales)
    fireEvent.click(
      screen.getByRole('button', {
        name: /Lançar cotação de Ativo sem cotação/i,
      }),
    )
    expect(onQuoteMissing).toHaveBeenCalledWith('portfolio-one', 'asset-one')
    expect(simulateContribution).not.toHaveBeenCalled()
    mounted.rerender(
      <ContributionSimulator active={false} onQuoteMissing={onQuoteMissing} />,
    )
    await waitFor(() =>
      expect(
        screen.queryByText(/Fotografia de Carteira fictícia/),
      ).not.toBeInTheDocument(),
    )
    let version = 0
    function openPortfolio(portfolioId = 'portfolio-one') {
      mounted.rerender(
        <ContributionSimulator
          portfolioRequest={{ version: ++version, portfolioId }}
          onQuoteMissing={onQuoteMissing}
        />,
      )
    }
    return {
      user,
      contribution,
      sales,
      openPortfolio,
      rerender: mounted.rerender,
    }
  }

  it.each([
    { route: 'shortcut', manualSales: false },
    { route: 'selector', manualSales: true },
  ])(
    'restores both choices after a missing quote via the $route without changing the manual draft',
    async ({ route, manualSales }) => {
      const { user, contribution, sales, openPortfolio, rerender } =
        await leaveForMissingQuote(manualSales)
      if (route === 'shortcut') {
        openPortfolio()
        await screen.findByText(/Fotografia de Carteira fictícia/)
      } else {
        rerender(<ContributionSimulator />)
        await choosePortfolio(user)
      }
      expect(contribution).toHaveValue('345,00')
      expect(sales).toHaveProperty('checked', !manualSales)
      expect(readSimulationSnapshot).toHaveBeenCalledTimes(2)
      expect(simulateContribution).not.toHaveBeenCalled()
      await user.click(
        screen.getByRole('button', { name: 'Voltar ao modo manual' }),
      )
      expect(contribution).toHaveValue('2000,00')
      expect(sales).toHaveProperty('checked', manualSales)
    },
  )

  it('keeps later edits on visibility changes after returning through the quote selector', async () => {
    const { user, contribution, sales, rerender } = await leaveForMissingQuote()
    rerender(<ContributionSimulator />)
    await choosePortfolio(user)
    await user.clear(contribution)
    await user.type(contribution, '777,00')
    await user.click(sales)
    const visibility = vi
      .spyOn(document, 'visibilityState', 'get')
      .mockReturnValue('visible')
    try {
      fireEvent(document, new Event('visibilitychange'))
      await screen.findByText(/Fotografia de Carteira fictícia/)
      expect(contribution).toHaveValue('777,00')
      expect(sales).not.toBeChecked()
    } finally {
      visibility.mockRestore()
    }
  })

  it('restores the quote draft only after a failed snapshot is successfully retried', async () => {
    const { user, contribution, sales, openPortfolio } =
      await leaveForMissingQuote()
    vi.mocked(readSimulationSnapshot).mockRejectedValueOnce(
      new WalletApiError(503, 'Tente novamente.'),
    )
    openPortfolio()
    await screen.findByRole('alert')
    expect(contribution).toHaveValue('2000,00')
    expect(sales).not.toBeChecked()
    await user.click(
      screen.getByRole('button', { name: 'Atualizar fotografia' }),
    )
    await screen.findByText(/Fotografia de Carteira fictícia/)
    expect(contribution).toHaveValue('345,00')
    expect(sales).toBeChecked()
  })

  it('clears the wallet warning across tabs but preserves pending quote choices and new failures', async () => {
    const { contribution, sales, openPortfolio, rerender } =
      await leaveForMissingQuote()
    vi.mocked(readPortfolios)
      .mockRejectedValueOnce(new WalletApiError(503, 'Primeira falha.'))
      .mockRejectedValueOnce(new WalletApiError(503, 'Nova falha.'))
    openPortfolio()
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Primeira falha.',
    )

    rerender(<ContributionSimulator active={false} />)
    rerender(<ContributionSimulator active />)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()

    openPortfolio()
    expect(await screen.findByRole('alert')).toHaveTextContent('Nova falha.')
    openPortfolio()
    await screen.findByText(/Fotografia de Carteira fictícia/)
    expect(contribution).toHaveValue('345,00')
    expect(sales).toBeChecked()
  })

  it('discards the quote draft if another portfolio is chosen first', async () => {
    const { contribution, sales, openPortfolio } = await leaveForMissingQuote()
    vi.mocked(readPortfolios).mockResolvedValue([
      portfolio('portfolio-one'),
      portfolio('portfolio-two'),
    ])
    vi.mocked(readSimulationSnapshot).mockResolvedValueOnce({
      ...firstSnapshot,
      portfolioId: 'portfolio-two',
      portfolioName: 'Segunda',
    })
    openPortfolio('portfolio-two')
    await screen.findByText(/Fotografia de Segunda/)
    expect(contribution).toHaveValue('2000,00')
    expect(sales).not.toBeChecked()
    openPortfolio()
    await screen.findByText(/Fotografia de Carteira fictícia/)
    expect(contribution).toHaveValue('2000,00')
    expect(sales).not.toBeChecked()
  })

  it.each([
    { edits: 'none', expected: '345,00' },
    { edits: 'both choices', expected: '777,00' },
    { edits: 'contribution only', expected: '777,00' },
    { edits: 'sales only', expected: '2000,00' },
  ])(
    'keeps quote choices out of another portfolio (edits before retry: $edits)',
    async ({ edits, expected }) => {
      const { user, contribution, sales, openPortfolio } =
        await leaveForMissingQuote()
      const retry = edits !== 'none'
      vi.mocked(readPortfolios).mockResolvedValue([
        portfolio('portfolio-one'),
        portfolio('portfolio-two'),
      ])
      if (retry) {
        vi.mocked(readSimulationSnapshot).mockRejectedValueOnce(
          new WalletApiError(503, 'Tente novamente.'),
        )
      }
      openPortfolio()
      if (retry) {
        await screen.findByRole('alert')
        expect(screen.getByLabelText('Carteira salva')).toHaveValue(
          'portfolio-one',
        )
        if (edits === 'both choices' || edits === 'contribution only') {
          fireEvent.change(contribution, { target: { value: '777,00' } })
        }
        if (edits !== 'contribution only') await user.click(sales)
        await user.click(
          screen.getByRole('button', { name: 'Atualizar fotografia' }),
        )
      }
      await screen.findByText(/Fotografia de Carteira fictícia/)
      expect(contribution).toHaveValue(expected)
      expect(sales).toHaveProperty('checked', edits !== 'contribution only')
      vi.mocked(readSimulationSnapshot).mockResolvedValueOnce({
        ...firstSnapshot,
        portfolioId: 'portfolio-two',
        portfolioName: 'Segunda',
      })
      await user.selectOptions(
        screen.getByLabelText('Carteira salva'),
        'portfolio-two',
      )
      await screen.findByText(/Fotografia de Segunda/)
      expect(contribution).toHaveValue('2000,00')
      expect(sales).not.toBeChecked()
    },
  )

  it.each(['contribution', 'sales'])(
    'respects a newer %s edit before retrying a quote return',
    async (field) => {
      const { user, contribution, sales, openPortfolio } =
        await leaveForMissingQuote()
      vi.mocked(readPortfolios).mockRejectedValueOnce(
        new WalletApiError(503, 'Tente novamente.'),
      )
      openPortfolio()
      await screen.findByRole('alert')
      if (field === 'contribution') {
        await user.clear(contribution)
        await user.type(contribution, '777,00')
      } else {
        await user.click(sales)
      }
      openPortfolio()
      await screen.findByText(/Fotografia de Carteira fictícia/)
      expect(contribution).toHaveValue(
        field === 'contribution' ? '777,00' : '2000,00',
      )
      expect(sales).toHaveProperty('checked', field === 'sales')
    },
  )

  it.each(['session', 'ownership', 'forbidden', 'mismatched snapshot'])(
    'discards a pending quote draft on lost access: %s',
    async (reason) => {
      const { contribution, sales, openPortfolio } =
        await leaveForMissingQuote()
      if (reason === 'session') {
        vi.mocked(readSession).mockResolvedValueOnce({
          authenticated: false,
          walletAvailable: true,
          loginMode: 'local',
        })
      } else if (reason === 'ownership') {
        vi.mocked(readPortfolios)
          .mockResolvedValueOnce([])
          .mockResolvedValueOnce([])
      } else if (reason === 'forbidden') {
        vi.mocked(readPortfolios).mockRejectedValueOnce(
          new WalletApiError(403, 'Sem acesso'),
        )
      } else {
        vi.mocked(readSimulationSnapshot).mockResolvedValueOnce({
          ...firstSnapshot,
          portfolioId: 'portfolio-other',
        })
      }
      openPortfolio()
      await screen.findByRole('alert')
      openPortfolio()
      await screen.findByText(/Fotografia de Carteira fictícia/)
      expect(contribution).toHaveValue('2000,00')
      expect(sales).not.toBeChecked()
    },
  )

  it('ignores a cancelled quote return and its late snapshot', async () => {
    const { user, contribution, sales, openPortfolio, rerender } =
      await leaveForMissingQuote()
    let resolve!: (value: PortfolioSimulationSnapshot) => void
    vi.mocked(readSimulationSnapshot).mockImplementationOnce(
      () =>
        new Promise((finish) => {
          resolve = finish
        }),
    )
    rerender(<ContributionSimulator />)
    await user.click(
      screen.getByRole('button', { name: 'Usar minha carteira' }),
    )
    await user.selectOptions(
      await screen.findByLabelText('Carteira salva'),
      'portfolio-one',
    )
    await user.click(
      screen.getByRole('button', { name: 'Voltar ao modo manual' }),
    )
    await act(async () => resolve(firstSnapshot))
    expect(
      screen.queryByText(/Fotografia de Carteira fictícia/),
    ).not.toBeInTheDocument()
    openPortfolio()
    await screen.findByText(/Fotografia de Carteira fictícia/)
    expect(contribution).toHaveValue('2000,00')
    expect(sales).not.toBeChecked()
  })

  it('refreshes the selected snapshot and removes private data when leaving the view', async () => {
    const user = userEvent.setup()
    const { rerender } = render(<ContributionSimulator active />)
    await choosePortfolio(user)
    vi.mocked(readSimulationSnapshot).mockResolvedValue({
      ...firstSnapshot,
      capturedAt: '2026-12-02T12:00:00Z',
      totalAmount: '1.02',
      classes: [
        { ...firstSnapshot.classes[0]!, currentAmount: '1.02' },
        firstSnapshot.classes[1]!,
      ],
    })

    await user.click(
      screen.getByRole('button', { name: 'Atualizar fotografia' }),
    )
    await waitFor(() =>
      expect(screen.getByLabelText('Valor atual de Ações')).toHaveValue('1,02'),
    )
    rerender(<ContributionSimulator active={false} />)
    await waitFor(() =>
      expect(
        screen.queryByText(/Fotografia de Carteira fictícia/),
      ).not.toBeInTheDocument(),
    )
  })

  it('replaces the entire snapshot when selecting another owned portfolio', async () => {
    const user = userEvent.setup()
    vi.mocked(readPortfolios).mockResolvedValue([
      {
        id: 'portfolio-one',
        name: 'Carteira fictícia',
        currency: 'BRL',
        version: 1,
        createdAt: '2026-12-01T12:00:00Z',
        updatedAt: '2026-12-01T12:00:00Z',
        targets: [],
      },
      {
        id: 'portfolio-two',
        name: 'Outra carteira fictícia',
        currency: 'BRL',
        version: 1,
        createdAt: '2026-12-01T12:00:00Z',
        updatedAt: '2026-12-01T12:00:00Z',
        targets: [],
      },
    ])
    vi.mocked(readSimulationSnapshot).mockImplementation(async (id) =>
      id === 'portfolio-one'
        ? firstSnapshot
        : {
            ...firstSnapshot,
            portfolioId: 'portfolio-two',
            portfolioName: 'Outra carteira fictícia',
            totalAmount: '9.00',
            classes: [
              {
                ...firstSnapshot.classes[0]!,
                name: 'Títulos',
                currentAmount: '9.00',
                positions: [],
              },
            ],
          },
    )
    render(<ContributionSimulator />)
    await choosePortfolio(user)

    await user.selectOptions(
      screen.getByLabelText('Carteira salva'),
      'portfolio-two',
    )

    await screen.findByText(/Fotografia de Outra carteira fictícia/)
    expect(screen.getByLabelText('Valor atual de Títulos')).toHaveValue('9,00')
    expect(
      screen.queryByLabelText('Valor atual de Ações'),
    ).not.toBeInTheDocument()
  })

  it('hides old positions immediately during a portfolio switch and after a failed load', async () => {
    const user = userEvent.setup()
    vi.mocked(readPortfolios).mockResolvedValue([
      {
        id: 'portfolio-one',
        name: 'Carteira fictícia',
        currency: 'BRL',
        version: 1,
        createdAt: '2026-12-01T12:00:00Z',
        updatedAt: '2026-12-01T12:00:00Z',
        targets: [],
      },
      {
        id: 'portfolio-two',
        name: 'Outra carteira fictícia',
        currency: 'BRL',
        version: 1,
        createdAt: '2026-12-01T12:00:00Z',
        updatedAt: '2026-12-01T12:00:00Z',
        targets: [],
      },
    ])
    let rejectSecond!: (error: Error) => void
    vi.mocked(readSimulationSnapshot).mockImplementation((id) =>
      id === 'portfolio-one'
        ? Promise.resolve(firstSnapshot)
        : new Promise((_, reject) => {
            rejectSecond = reject
          }),
    )
    render(<ContributionSimulator />)
    await choosePortfolio(user)

    await user.selectOptions(
      screen.getByLabelText('Carteira salva'),
      'portfolio-two',
    )
    expect(
      screen.queryByLabelText('Valor atual de Ações'),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByText(/Fotografia de Carteira fictícia/),
    ).not.toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Simular distribuição' }),
    ).toBeDisabled()

    rejectSecond(new Error('Falha de rede fictícia'))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Falha de rede fictícia',
    )
    expectNoWalletAllocations()
    expect(
      screen.queryByLabelText('Valor atual de Ações'),
    ).not.toBeInTheDocument()
    expect(screen.getByLabelText('Carteira salva')).toHaveValue('portfolio-two')
  })

  it('clears every private value and restores the manual draft on 401 during refresh', async () => {
    const user = userEvent.setup()
    render(<ContributionSimulator />)
    await choosePortfolio(user)
    vi.mocked(readSimulationSnapshot).mockRejectedValue(
      new WalletApiError(401, 'Sua sessão expirou.'),
    )

    await user.click(
      screen.getByRole('button', { name: 'Atualizar fotografia' }),
    )

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Sua sessão expirou.',
    )
    expect(screen.getByLabelText('Valor atual de Ações')).toHaveValue('4800,00')
    expect(screen.queryByLabelText('Carteira salva')).not.toBeInTheDocument()
    expect(
      screen.queryByText(/Fotografia de Carteira fictícia/),
    ).not.toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Simular distribuição' }),
    ).toBeEnabled()
  })

  it('clears private values if the session ends before submit', async () => {
    const user = userEvent.setup()
    const authenticated = {
      authenticated: true,
      walletAvailable: true,
      loginMode: 'local' as const,
    }
    for (let read = 0; read < 4; read += 1)
      vi.mocked(readSession).mockResolvedValueOnce(authenticated)
    vi.mocked(readSession).mockResolvedValueOnce({
      ...authenticated,
      authenticated: false,
    })
    render(<ContributionSimulator />)
    await choosePortfolio(user)

    await user.click(
      screen.getByRole('button', { name: 'Simular distribuição' }),
    )

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Sua sessão mudou',
    )
    expect(screen.getByLabelText('Valor atual de Ações')).toHaveValue('4800,00')
    expect(screen.queryByLabelText('Carteira salva')).not.toBeInTheDocument()
    expect(
      screen.queryByText(/Fotografia de Carteira fictícia/),
    ).not.toBeInTheDocument()
    expect(simulateContribution).not.toHaveBeenCalled()
  })

  it('does not list a previous homonymous account when ownership changes during entry', async () => {
    const user = userEvent.setup()
    vi.mocked(readSession).mockResolvedValue({
      authenticated: true,
      displayName: 'Investidor homônimo',
      walletAvailable: true,
      loginMode: 'google',
    })
    vi.mocked(readPortfolios)
      .mockResolvedValueOnce([portfolio('portfolio-one')])
      .mockResolvedValueOnce([portfolio('portfolio-other-owner')])
    render(<ContributionSimulator />)

    await user.click(
      screen.getByRole('button', { name: 'Usar minha carteira' }),
    )

    expect(await screen.findByRole('alert')).toHaveTextContent(
      /sessão mudou durante a verificação/,
    )
    expect(screen.queryByLabelText('Carteira salva')).not.toBeInTheDocument()
    expect(readSimulationSnapshot).not.toHaveBeenCalled()
  })

  it('rejects a snapshot returned across homonymous accounts', async () => {
    const user = userEvent.setup()
    vi.mocked(readSession).mockResolvedValue({
      authenticated: true,
      displayName: 'Investidor homônimo',
      walletAvailable: true,
      loginMode: 'google',
    })
    vi.mocked(readPortfolios)
      .mockResolvedValueOnce([portfolio('portfolio-one')])
      .mockResolvedValueOnce([portfolio('portfolio-one')])
      .mockResolvedValueOnce([portfolio('portfolio-one')])
      .mockResolvedValueOnce([portfolio('portfolio-other-owner')])
    render(<ContributionSimulator />)

    await user.click(
      screen.getByRole('button', { name: 'Usar minha carteira' }),
    )
    await screen.findByLabelText('Carteira salva')
    await user.selectOptions(
      screen.getByLabelText('Carteira salva'),
      'portfolio-one',
    )

    expect(await screen.findByRole('alert')).toHaveTextContent(
      /sessão mudou durante a verificação/,
    )
    expect(
      screen.queryByText(/Fotografia de Carteira fictícia/),
    ).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Carteira salva')).not.toBeInTheDocument()
  })

  it('does not show a calculation result after ownership switches', async () => {
    const user = userEvent.setup()
    vi.mocked(readSession).mockResolvedValue({
      authenticated: true,
      displayName: 'Investidor homônimo',
      walletAvailable: true,
      loginMode: 'google',
    })
    vi.mocked(readPortfolios).mockImplementation(async () => {
      const call = vi.mocked(readPortfolios).mock.calls.length
      return [portfolio(call >= 8 ? 'portfolio-other-owner' : 'portfolio-one')]
    })
    vi.mocked(simulateContribution).mockResolvedValue({
      method: 'PROPORTIONAL_MONETARY_DEFICIT_V1',
      currency: 'BRL',
      currentTotal: '0.02',
      contribution: '2000.00',
      projectedTotal: '2000.02',
      includeSales: false,
      allocations: [],
      disclaimer: 'Simulação fictícia.',
    })
    render(<ContributionSimulator />)
    await choosePortfolio(user)

    await user.click(
      screen.getByRole('button', { name: 'Simular distribuição' }),
    )

    expect(await screen.findByRole('alert')).toHaveTextContent(
      /sessão mudou durante a verificação/,
    )
    expect(simulateContribution).toHaveBeenCalledOnce()
    expect(screen.queryByText('R$ 2.000,02')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Carteira salva')).not.toBeInTheDocument()
  })

  it('hides a saved snapshot when the tab returns under another homonymous account', async () => {
    const user = userEvent.setup()
    const visibility = vi.spyOn(document, 'visibilityState', 'get')
    visibility.mockReturnValue('visible')
    render(<ContributionSimulator active />)
    await choosePortfolio(user)
    expect(screen.getByLabelText('Valor atual de Ações')).toHaveValue('0,02')
    vi.mocked(readPortfolios).mockResolvedValue([
      portfolio('portfolio-other-owner'),
    ])

    visibility.mockReturnValue('hidden')
    fireEvent(document, new Event('visibilitychange'))
    visibility.mockReturnValue('visible')
    fireEvent(document, new Event('visibilitychange'))

    expect(
      screen.queryByText(/Fotografia de Carteira fictícia/),
    ).not.toBeInTheDocument()
    await screen.findByRole('alert')
    expect(
      screen.queryByRole('option', { name: 'Carteira fictícia' }),
    ).not.toBeInTheDocument()
    visibility.mockRestore()
  })

  it('offers retry after a visibility refresh fails and keeps the contribution', async () => {
    const user = userEvent.setup()
    const visibility = vi.spyOn(document, 'visibilityState', 'get')
    visibility.mockReturnValue('visible')
    render(<ContributionSimulator active />)
    await choosePortfolio(user)
    await user.clear(screen.getByLabelText('Quanto você quer aportar?'))
    await user.type(screen.getByLabelText('Quanto você quer aportar?'), '1234')
    vi.mocked(readPortfolios).mockRejectedValueOnce(
      new Error('Falha temporária'),
    )

    fireEvent(document, new Event('visibilitychange'))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Falha temporária',
    )
    expect(
      screen.queryByText(/Crie uma carteira na aba Carteira/),
    ).not.toBeInTheDocument()
    expect(screen.getByLabelText('Quanto você quer aportar?')).toHaveValue(
      '1234',
    )
    await user.click(
      screen.getByRole('button', { name: 'Tentar consultar carteiras' }),
    )
    expect(
      await screen.findByRole('option', { name: 'Carteira fictícia' }),
    ).toBeInTheDocument()
    expect(screen.getByLabelText('Quanto você quer aportar?')).toHaveValue(
      '1234,00',
    )
    visibility.mockRestore()
  })

  it('preserves a valid snapshot after a calculation failure for retry', async () => {
    const user = userEvent.setup()
    vi.mocked(simulateContribution).mockRejectedValue(
      new Error('API temporariamente indisponível'),
    )
    render(<ContributionSimulator />)
    await choosePortfolio(user)

    await user.click(
      screen.getByRole('button', { name: 'Simular distribuição' }),
    )

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'API temporariamente indisponível',
    )
    expect(screen.getByLabelText('Valor atual de Ações')).toHaveValue('0,02')
    expect(
      screen.getByText(/Fotografia de Carteira fictícia/),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Simular distribuição' }),
    ).toBeEnabled()
  })

  it('uses the existing class simulation request only after submit', async () => {
    const user = userEvent.setup()
    vi.mocked(simulateContribution).mockResolvedValue({
      method: 'PROPORTIONAL_MONETARY_DEFICIT_V1',
      currency: 'BRL',
      currentTotal: '0.02',
      contribution: '2000.00',
      projectedTotal: '2000.02',
      includeSales: false,
      allocations: [],
      disclaimer: 'Simulação fictícia.',
    })
    render(<ContributionSimulator />)
    await choosePortfolio(user)

    await user.click(
      screen.getByRole('button', { name: 'Simular distribuição' }),
    )

    expect(await screen.findByText('R$ 2.000,02')).toBeVisible()
    expect(
      screen.getByText('Valor de mercado das posições').nextElementSibling,
    ).toHaveTextContent('R$ 0,02')
    expect(screen.getByText('+ R$ 2.000,00')).toBeVisible()
    expect(screen.queryByText(/patrimônio|caixa/i)).not.toBeInTheDocument()
    expect(simulateContribution).toHaveBeenCalledOnce()
    expect(vi.mocked(simulateContribution).mock.calls[0]![0]).toMatchObject({
      currency: 'BRL',
      contribution: '2000.00',
      includeSales: false,
      allocations: [
        {
          classId: 'class-one',
          currentAmount: '0.02',
          targetPercentage: '60.0000',
        },
        {
          classId: 'class-two',
          currentAmount: '0.00',
          targetPercentage: '40.0000',
        },
      ],
    })
  })

  it('describes sales using position values only until returning to manual mode', async () => {
    const user = userEvent.setup()
    const sales = {
      method: 'TARGET_CLASS_REBALANCING_WITH_SIMULATED_SALES_V1',
      currency: 'BRL' as const,
      contribution: '2000.00',
      includeSales: true,
      allocations: [],
      disclaimer: 'Simulação fictícia.',
    }
    vi.mocked(simulateContribution)
      .mockResolvedValueOnce({
        ...sales,
        currentTotal: '0.02',
        projectedTotal: '2000.02',
      })
      .mockResolvedValueOnce({
        ...sales,
        currentTotal: '10000.00',
        projectedTotal: '12000.00',
      })
    render(<ContributionSimulator />)
    await user.click(screen.getByRole('switch', { name: /Incluir vendas/ }))
    await choosePortfolio(user)

    const submit = screen.getByRole('button', { name: 'Simular distribuição' })
    await user.click(submit)
    expect(await screen.findByText('R$ 2.000,02')).toBeVisible()
    expect(screen.getByText(/As vendas apenas redistribuem/)).toHaveTextContent(
      'As vendas apenas redistribuem o valor das posições entre classes.',
    )
    expect(screen.getByText('Valor de mercado das posições')).toBeVisible()
    expect(screen.queryByText(/patrimônio|caixa/i)).not.toBeInTheDocument()

    await user.click(
      screen.getByRole('button', { name: 'Voltar ao modo manual' }),
    )
    expect(screen.queryByText('R$ 2.000,02')).not.toBeInTheDocument()
    await user.click(submit)
    expect(await screen.findByText('R$ 12.000,00')).toBeVisible()
    expect(screen.getByText('Patrimônio atual')).toBeVisible()
    expect(screen.getByText(/As vendas apenas redistribuem/)).toHaveTextContent(
      'As vendas apenas redistribuem o patrimônio entre classes.',
    )
  })

  it('identifies an oversized class total without sending it to the calculation API', async () => {
    const user = userEvent.setup()
    vi.mocked(readSimulationSnapshot).mockResolvedValue({
      ...firstSnapshot,
      totalAmount: '1000000000000000.00',
      classes: [
        { ...firstSnapshot.classes[0]!, currentAmount: '1000000000000000.00' },
        firstSnapshot.classes[1]!,
      ],
    })
    render(<ContributionSimulator />)
    await choosePortfolio(user)

    expect(screen.getByRole('alert')).toHaveTextContent(
      'O valor de Ações excede o limite',
    )
    expect(
      screen.getByRole('button', { name: 'Simular distribuição' }),
    ).toBeDisabled()
    expect(simulateContribution).not.toHaveBeenCalled()
  })
})
