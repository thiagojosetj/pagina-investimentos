import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { QuoteHistory } from './QuoteHistory'
import { readQuoteHistory, WalletApiError } from './api'

vi.mock('./api', async (original) => ({
  ...(await original<typeof import('./api')>()),
  readQuoteHistory: vi.fn(),
}))

const read = vi.mocked(readQuoteHistory)
const quote = {
  id: 'quote-1',
  assetId: 'asset-1',
  unitPrice: '10.12345678',
  quotedAt: '2026-11-29T18:00:00Z',
  receivedAt: '2026-11-30T02:59:59Z',
  source: 'MANUAL' as const,
  currency: 'BRL' as const,
}

afterEach(() => {
  cleanup()
  vi.resetAllMocks()
})

describe('quote history', () => {
  it('opens lazily, pages and shows price, reference and receipt', async () => {
    read.mockImplementation(async (_portfolio, _asset, page) => ({
      quotes: page === 0 ? [quote] : [{ ...quote, id: 'quote-2' }],
      page,
      size: 20,
      hasMore: page === 0,
    }))
    render(
      <QuoteHistory
        portfolioId="wallet-1"
        assetId="asset-1"
        name="Ativo A"
        onSessionExpired={vi.fn()}
      />,
    )
    expect(read).not.toHaveBeenCalled()
    fireEvent.click(
      screen.getByRole('button', { name: 'Ver cotações de Ativo A' }),
    )
    expect(await screen.findByText(/10,12345678/)).toBeInTheDocument()
    expect(screen.getByText(/Referência/)).toBeInTheDocument()
    expect(screen.getByText(/Recebida/)).toBeInTheDocument()
    fireEvent.click(
      screen.getByRole('button', {
        name: 'Próxima página de cotações de Ativo A',
      }),
    )
    expect(read).toHaveBeenLastCalledWith(
      'wallet-1',
      'asset-1',
      1,
      expect.any(AbortSignal),
    )
  })

  it('retries errors, shows empty state and keeps the latest 401 callback without refetch', async () => {
    read
      .mockRejectedValueOnce(new WalletApiError(500, 'Falha temporária'))
      .mockResolvedValueOnce({ quotes: [], page: 0, size: 20, hasMore: false })
    const view = render(
      <QuoteHistory
        portfolioId="wallet-1"
        assetId="asset-1"
        name="Ativo A"
        onSessionExpired={vi.fn()}
      />,
    )
    fireEvent.click(
      screen.getByRole('button', { name: 'Ver cotações de Ativo A' }),
    )
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Falha temporária',
    )
    fireEvent.click(
      screen.getByRole('button', {
        name: 'Tentar novamente as cotações de Ativo A',
      }),
    )
    expect(
      await screen.findByText('Nenhuma cotação registrada para este ativo.'),
    ).toBeInTheDocument()
    const first = vi.fn(),
      latest = vi.fn()
    read.mockImplementationOnce(
      () =>
        new Promise((_resolve, reject) => {
          rejectRequest = reject
        }),
    )
    let rejectRequest!: (error: unknown) => void
    view.rerender(
      <QuoteHistory
        key="wallet-2"
        portfolioId="wallet-2"
        assetId="asset-1"
        name="Ativo A"
        onSessionExpired={first}
      />,
    )
    fireEvent.click(
      screen.getByRole('button', { name: 'Ver cotações de Ativo A' }),
    )
    view.rerender(
      <QuoteHistory
        key="wallet-2"
        portfolioId="wallet-2"
        assetId="asset-1"
        name="Ativo A"
        onSessionExpired={latest}
      />,
    )
    expect(read).toHaveBeenCalledTimes(3)
    await act(async () =>
      rejectRequest(new WalletApiError(401, 'Sessão expirada')),
    )
    expect(first).not.toHaveBeenCalled()
    expect(latest).toHaveBeenCalledOnce()
  })
})
