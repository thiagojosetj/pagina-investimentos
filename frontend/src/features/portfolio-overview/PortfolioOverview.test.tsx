import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PortfolioOverview } from './PortfolioOverview'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('PortfolioOverview', () => {
  it('shows a clearly synthetic portfolio with fixed income and cash', () => {
    render(
      <PortfolioOverview
        onExploreAssets={vi.fn()}
        onOpenSimulator={vi.fn()}
        onUseDemoPortfolio={vi.fn()}
      />,
    )

    expect(screen.getByText('Fixture sintética')).toBeInTheDocument()
    expect(screen.getByText('R$ 60.000,00')).toBeInTheDocument()
    expect(screen.getByText('Título público — exemplo')).toBeInTheDocument()
    expect(screen.getByText('CDB Banco Modelo — exemplo')).toBeInTheDocument()
    expect(screen.getByText('Caixa disponível — exemplo')).toBeInTheDocument()
    expect(
      screen.getByRole('table', { name: 'Posições demonstrativas' }),
    ).toBeInTheDocument()
    expect(
      screen.getByText(/sem persistência, cotações, rentabilidade/i),
    ).toBeInTheDocument()
  })

  it('shows position allocations with a decimal comma and both decimal places', () => {
    render(
      <PortfolioOverview
        onExploreAssets={vi.fn()}
        onOpenSimulator={vi.fn()}
        onUseDemoPortfolio={vi.fn()}
      />,
    )

    expect(screen.getByRole('row', { name: /SYN-STK-01/ })).toHaveTextContent(
      '23,33%',
    )
    expect(screen.getByRole('row', { name: /SYN-CASH/ })).toHaveTextContent(
      '5,00%',
    )
  })

  it('localizes category percentages and chart labels while keeping valid CSS widths', () => {
    render(
      <PortfolioOverview
        onExploreAssets={vi.fn()}
        onOpenSimulator={vi.fn()}
        onUseDemoPortfolio={vi.fn()}
      />,
    )

    expect(screen.getByText('40,00%')).toBeInTheDocument()
    expect(screen.getByText('meta 35,00%')).toBeInTheDocument()
    expect(screen.getByText('+5,00 p.p.')).toBeInTheDocument()
    expect(screen.getByTitle('Ações: 40,00%')).toHaveStyle({ width: '40%' })
    expect(
      screen.getByRole('img', {
        name: 'Composição sintética da carteira por categoria',
      }),
    ).toHaveAccessibleDescription(/Ações: 40,00%.*Caixa: 5,00%/)
  })

  it('filters the visible items by category without requesting external data', async () => {
    const user = userEvent.setup()
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    render(
      <PortfolioOverview
        onExploreAssets={vi.fn()}
        onOpenSimulator={vi.fn()}
        onUseDemoPortfolio={vi.fn()}
      />,
    )

    await user.click(screen.getByRole('button', { name: 'Renda fixa' }))

    expect(screen.getByText('Título público — exemplo')).toBeInTheDocument()
    expect(screen.getByText('CDB Banco Modelo — exemplo')).toBeInTheDocument()
    expect(
      screen.queryByText('Empresa Horizonte — exemplo'),
    ).not.toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Mostrando 2 itens.')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('opens the simulator from the allocation context', async () => {
    const user = userEvent.setup()
    const onOpenSimulator = vi.fn()
    render(
      <PortfolioOverview
        onExploreAssets={vi.fn()}
        onOpenSimulator={onOpenSimulator}
        onUseDemoPortfolio={vi.fn()}
      />,
    )

    await user.click(screen.getByRole('button', { name: /Abrir simulador/ }))

    expect(onOpenSimulator).toHaveBeenCalledOnce()
  })

  it('starts the separate demonstration simulation only after an explicit click', async () => {
    const user = userEvent.setup()
    const onOpenSimulator = vi.fn()
    const onUseDemoPortfolio = vi.fn()
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    render(
      <PortfolioOverview
        onExploreAssets={vi.fn()}
        onOpenSimulator={onOpenSimulator}
        onUseDemoPortfolio={onUseDemoPortfolio}
      />,
    )

    expect(onUseDemoPortfolio).not.toHaveBeenCalled()
    await user.click(
      screen.getByRole('button', { name: 'Simular esta demonstração' }),
    )

    expect(onUseDemoPortfolio).toHaveBeenCalledOnce()
    expect(onOpenSimulator).not.toHaveBeenCalled()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('opens only investment categories in the asset explorer and explains why cash is excluded', async () => {
    const user = userEvent.setup()
    const onExploreAssets = vi.fn()
    render(
      <PortfolioOverview
        onExploreAssets={onExploreAssets}
        onOpenSimulator={vi.fn()}
        onUseDemoPortfolio={vi.fn()}
      />,
    )

    await user.click(
      screen.getByRole('button', { name: 'Explorar todos os ativos' }),
    )
    expect(onExploreAssets).toHaveBeenLastCalledWith('all')

    await user.click(screen.getByRole('button', { name: 'FIIs' }))
    await user.click(
      screen.getByRole('button', { name: 'Explorar ativos de FIIs' }),
    )
    expect(onExploreAssets).toHaveBeenLastCalledWith('real-estate-funds')

    await user.click(screen.getByRole('button', { name: 'Caixa' }))
    expect(
      screen.queryByRole('button', { name: /Explorar ativos/i }),
    ).not.toBeInTheDocument()
    expect(screen.getByText(/Caixa.*não.*ativo/i)).toBeInTheDocument()
    expect(onExploreAssets).toHaveBeenCalledTimes(2)
  })
})
