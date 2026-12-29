import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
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
  it('loads quotes on demand and returns focus to the toggle when paging in either direction', async () => {
    const user = userEvent.setup()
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
    const toggle = screen.getByRole('button', {
      name: 'Ver cotações de Ativo A',
    })
    const scrollIntoView = vi.fn()
    toggle.scrollIntoView = scrollIntoView
    await user.click(toggle)
    expect(scrollIntoView).not.toHaveBeenCalled()
    expect(await screen.findByText(/10,12345678/)).toBeInTheDocument()
    expect(screen.getByText(/Referência/)).toBeInTheDocument()
    expect(screen.getByText(/Recebida/)).toBeInTheDocument()
    const focus = vi.spyOn(toggle, 'focus')
    await user.tab()
    expect(
      screen.getByRole('button', {
        name: 'Próxima página de cotações de Ativo A',
      }),
    ).toHaveFocus()
    await user.keyboard('{Enter}')
    expect(read).toHaveBeenLastCalledWith(
      'wallet-1',
      'asset-1',
      1,
      expect.any(AbortSignal),
    )
    expect(await screen.findByText('Página 2')).toBeVisible()
    expect(toggle).toHaveFocus()
    expect(toggle).toHaveAccessibleName('Ocultar cotações de Ativo A')
    expect(focus).toHaveBeenCalledWith({ preventScroll: true })
    expect(scrollIntoView).toHaveBeenCalledExactlyOnceWith({
      behavior: 'instant',
      block: 'center',
      inline: 'nearest',
    })

    await user.tab()
    expect(
      screen.getByRole('button', {
        name: 'Página anterior de cotações de Ativo A',
      }),
    ).toHaveFocus()
    await user.keyboard(' ')
    expect(await screen.findByText('Página 1')).toBeVisible()
    expect(toggle).toHaveFocus()
    expect(scrollIntoView).toHaveBeenCalledTimes(2)
    await user.keyboard('{Enter}')
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(scrollIntoView).toHaveBeenCalledTimes(2)
  })

  it.each(['open', 'closed'])(
    'respects focus moved to another asset when a delayed page arrives with its history %s',
    async (state) => {
      const user = userEvent.setup()
      read.mockResolvedValueOnce({
        quotes: [quote],
        page: 0,
        size: 20,
        hasMore: true,
      })
      let finishPage!: () => void
      read.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finishPage = () =>
              resolve({
                quotes: [{ ...quote, id: 'quote-2' }],
                page: 1,
                size: 20,
                hasMore: false,
              })
          }),
      )
      render(
        <>
          <QuoteHistory
            portfolioId="wallet-1"
            assetId="asset-1"
            name="Ativo A"
            onSessionExpired={vi.fn()}
          />
          <QuoteHistory
            portfolioId="wallet-1"
            assetId="asset-2"
            name="Ativo B"
            onSessionExpired={vi.fn()}
          />
        </>,
      )
      const toggleA = screen.getByRole('button', {
        name: 'Ver cotações de Ativo A',
      })
      const toggleB = screen.getByRole('button', {
        name: 'Ver cotações de Ativo B',
      })
      const scrollIntoView = vi.fn()
      toggleA.scrollIntoView = scrollIntoView
      await user.click(toggleA)
      await user.tab()
      await user.keyboard('{Enter}')
      expect(screen.getByRole('status')).toHaveTextContent(
        'Carregando cotações',
      )
      expect(toggleA).toHaveFocus()
      expect(scrollIntoView).toHaveBeenCalledOnce()
      if (state === 'closed') await user.keyboard('{Enter}')
      expect(read.mock.calls[1]![3].aborted).toBe(state === 'closed')
      await user.tab()
      expect(toggleB).toHaveFocus()

      await act(async () => finishPage())
      if (state === 'closed')
        expect(screen.queryByText('Página 2')).not.toBeInTheDocument()
      else expect(screen.getByText('Página 2')).toBeVisible()
      expect(toggleB).toHaveFocus()
      expect(scrollIntoView).toHaveBeenCalledOnce()
    },
  )

  it('retries errors, shows empty state and keeps the latest 401 callback without refetch', async () => {
    const user = userEvent.setup()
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
    const toggle = screen.getByRole('button', {
      name: 'Ver cotações de Ativo A',
    })
    const scrollIntoView = vi.fn()
    toggle.scrollIntoView = scrollIntoView
    await user.click(toggle)
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Falha temporária',
    )
    expect(scrollIntoView).not.toHaveBeenCalled()
    await user.tab()
    expect(
      screen.getByRole('button', {
        name: 'Tentar novamente as cotações de Ativo A',
      }),
    ).toHaveFocus()
    await user.keyboard('{Enter}')
    expect(
      await screen.findByText('Nenhuma cotação registrada para este ativo.'),
    ).toBeInTheDocument()
    expect(toggle).toHaveFocus()
    expect(scrollIntoView).toHaveBeenCalledExactlyOnceWith({
      behavior: 'instant',
      block: 'center',
      inline: 'nearest',
    })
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
