import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { MovementHistory } from './MovementHistory'
import { readMovements, WalletApiError } from './api'

vi.mock('./api', async (original) => ({
  ...(await original<typeof import('./api')>()),
  readMovements: vi.fn(),
}))

const read = vi.mocked(readMovements)
const movement = {
  id: 'movement-1',
  assetId: 'asset-1',
  type: 'PURCHASE' as const,
  tradeDate: '2026-11-29',
  quantity: '2.0000000000',
  unitPrice: '10.00000000',
  fee: '1.00',
  grossAmount: '21.00',
  realizedResult: null,
  createdAt: '2026-11-30T02:59:59Z',
}

afterEach(() => {
  cleanup()
  vi.resetAllMocks()
})

describe('movement history', () => {
  it('shows a neutral label for a sale with zero result', async () => {
    read.mockResolvedValue({
      movements: [{ ...movement, type: 'SALE', realizedResult: '0.00' }],
      page: 0,
      size: 20,
      hasMore: false,
    })
    render(
      <MovementHistory
        portfolioId="wallet-1"
        assetId="asset-1"
        name="Ativo"
        onSessionExpired={vi.fn()}
      />,
    )
    fireEvent.click(
      screen.getByRole('button', { name: 'Ver movimentações de Ativo' }),
    )
    expect(
      await screen.findByText(/Resultado realizado educacional: R\$ 0,00/),
    ).toBeInTheDocument()
    expect(screen.queryByText(/ganho de R\$ 0,00/)).not.toBeInTheDocument()
  })

  it('loads only when opened and pages without mixing assets', async () => {
    read.mockImplementation(async (_portfolio, _asset, page) => ({
      movements:
        page === 0
          ? [movement]
          : [
              {
                ...movement,
                id: 'movement-2',
                type: 'SALE',
                realizedResult: '-3.20',
              },
            ],
      page,
      size: 20,
      hasMore: page === 0,
    }))
    const onSessionExpired = vi.fn()
    const view = render(
      <MovementHistory
        portfolioId="wallet-1"
        assetId="asset-1"
        name="Ativo"
        onSessionExpired={onSessionExpired}
      />,
    )
    expect(read).not.toHaveBeenCalled()
    fireEvent.click(
      screen.getByRole('button', { name: 'Ver movimentações de Ativo' }),
    )
    expect(screen.getByRole('status')).toHaveTextContent(
      'Carregando movimentações',
    )
    expect(await screen.findByText(/Custo bruto R\$ 21,00/)).toBeInTheDocument()
    fireEvent.click(
      screen.getByRole('button', { name: 'Próxima página de Ativo' }),
    )
    expect(
      await screen.findByText(/Receita bruta R\$ 21,00/),
    ).toBeInTheDocument()
    expect(
      screen.getByText(/Resultado realizado educacional: prejuízo de R\$ 3,20/),
    ).toBeInTheDocument()
    expect(read).toHaveBeenLastCalledWith(
      'wallet-1',
      'asset-1',
      1,
      expect.any(AbortSignal),
    )
    view.rerender(
      <MovementHistory
        key="wallet-2"
        portfolioId="wallet-2"
        assetId="asset-1"
        name="Ativo"
        onSessionExpired={onSessionExpired}
      />,
    )
    expect(
      screen.getByRole('button', { name: 'Ver movimentações de Ativo' }),
    ).toBeInTheDocument()
    expect(read).toHaveBeenCalledTimes(2)
  })

  it('shows empty state and allows retry after error', async () => {
    read
      .mockRejectedValueOnce(new WalletApiError(500, 'Falha temporária'))
      .mockResolvedValueOnce({
        movements: [],
        page: 0,
        size: 20,
        hasMore: false,
      })
    render(
      <MovementHistory
        portfolioId="wallet-1"
        assetId="asset-1"
        name="Ativo"
        onSessionExpired={vi.fn()}
      />,
    )
    fireEvent.click(
      screen.getByRole('button', { name: 'Ver movimentações de Ativo' }),
    )
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Falha temporária',
    )
    fireEvent.click(
      screen.getByRole('button', {
        name: 'Tentar novamente o histórico de Ativo',
      }),
    )
    expect(
      await screen.findByText(
        'Nenhuma movimentação registrada para este ativo.',
      ),
    ).toBeInTheDocument()
    await waitFor(() => expect(read).toHaveBeenCalledTimes(2))
  })

  it('keeps one request when parent callback changes and sends 401 to its latest version', async () => {
    let rejectRequest!: (error: unknown) => void
    read.mockImplementation(
      () =>
        new Promise((_resolve, reject) => {
          rejectRequest = reject
        }),
    )
    const first = vi.fn()
    const latest = vi.fn()
    const view = render(
      <MovementHistory
        portfolioId="wallet-1"
        assetId="asset-1"
        name="Ativo"
        onSessionExpired={first}
      />,
    )
    fireEvent.click(
      screen.getByRole('button', { name: 'Ver movimentações de Ativo' }),
    )
    expect(read).toHaveBeenCalledTimes(1)
    view.rerender(
      <MovementHistory
        portfolioId="wallet-1"
        assetId="asset-1"
        name="Ativo"
        onSessionExpired={latest}
      />,
    )
    expect(read).toHaveBeenCalledTimes(1)
    await act(async () =>
      rejectRequest(new WalletApiError(401, 'Sessão expirada')),
    )
    expect(first).not.toHaveBeenCalled()
    expect(latest).toHaveBeenCalledOnce()
  })

  it('names paging controls for each open asset', async () => {
    read.mockImplementation(async (_portfolio, assetId) => ({
      movements: [{ ...movement, id: assetId, assetId }],
      page: 0,
      size: 20,
      hasMore: true,
    }))
    render(
      <>
        <MovementHistory
          portfolioId="wallet-1"
          assetId="asset-1"
          name="Ativo A"
          onSessionExpired={vi.fn()}
        />
        <MovementHistory
          portfolioId="wallet-1"
          assetId="asset-2"
          name="Ativo B"
          onSessionExpired={vi.fn()}
        />
      </>,
    )
    fireEvent.click(
      screen.getByRole('button', { name: 'Ver movimentações de Ativo A' }),
    )
    fireEvent.click(
      screen.getByRole('button', { name: 'Ver movimentações de Ativo B' }),
    )
    expect(
      await screen.findByRole('button', { name: 'Próxima página de Ativo A' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Próxima página de Ativo B' }),
    ).toBeInTheDocument()
  })
})
