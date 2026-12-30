import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AssetExplorer } from './AssetExplorer'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('AssetExplorer', () => {
  it('opens a synthetic asset page without selecting an asset or requesting data', () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    render(<AssetExplorer />)

    expect(
      screen.getByRole('heading', {
        name: 'Explore os ativos da demonstração.',
      }),
    ).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent(
      'Mostrando 7 de 7 ativos.',
    )
    expect(screen.getByText('R$ 57.000,00')).toBeInTheDocument()
    expect(screen.getByText('R$ 60.000,00')).toBeInTheDocument()
    expect(screen.getByText('Referência fixa: 02/09/2026')).toBeInTheDocument()
    expect(
      screen.getAllByRole('button', { name: /Ver detalhes de/ }),
    ).toHaveLength(7)
    expect(screen.queryByText('SYN-CASH')).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Caixa' }),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Fechar detalhes' }),
    ).not.toBeInTheDocument()
    expect(
      screen.getByText('Um ativo, uma visão mais próxima.'),
    ).toBeInTheDocument()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('combines accent-insensitive search with category filtering and preserves input focus', async () => {
    const user = userEvent.setup()
    render(<AssetExplorer />)
    const search = screen.getByRole('searchbox', { name: 'Buscar ativos' })

    await user.click(screen.getByRole('button', { name: 'FIIs' }))
    await user.type(search, ' V E R T I C E ')

    expect(search).toHaveFocus()
    expect(screen.getByRole('status')).toHaveTextContent(
      'Mostrando 1 de 7 ativos.',
    )
    expect(screen.getByText('SYN-FII-02')).toBeInTheDocument()
    expect(screen.queryByText('SYN-FII-01')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'FIIs' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
  })

  it('shows honest details and restores focus to the triggering button when closing', async () => {
    const user = userEvent.setup()
    render(<AssetExplorer />)
    const trigger = screen.getByRole('button', {
      name: 'Ver detalhes de SYN-FII-01',
    })

    await user.click(trigger)
    const details = screen.getByRole('region', {
      name: 'Detalhes do ativo',
    })
    expect(trigger).toHaveAttribute('aria-expanded', 'true')
    expect(
      within(details).getByRole('heading', { name: 'Detalhes do ativo' }),
    ).toHaveFocus()
    expect(
      within(details).getByText('Fundo Mosaico — exemplo'),
    ).toBeInTheDocument()
    expect(within(details).getByText('R$ 7.000,00')).toBeInTheDocument()
    expect(within(details).getByText('11,67%')).toBeInTheDocument()
    expect(within(details).getByText('02/09/2026')).toBeInTheDocument()
    expect(
      within(details).getByText(/não contém quantidade, preço unitário/),
    ).toBeInTheDocument()
    expect(
      within(details).getByText(/Participação predefinida sobre R\$ 60.000,00/),
    ).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    await user.click(
      within(details).getByRole('button', { name: 'Fechar detalhes' }),
    )
    expect(trigger).toHaveFocus()
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
    expect(
      within(details).getByText('Um ativo, uma visão mais próxima.'),
    ).toBeInTheDocument()
  })

  it('clears an invisible selection permanently when a category hides it', async () => {
    const user = userEvent.setup()
    render(<AssetExplorer />)
    await user.click(
      screen.getByRole('button', { name: 'Ver detalhes de SYN-FII-01' }),
    )
    const stocks = screen.getByRole('button', { name: 'Ações' })
    await user.click(stocks)

    expect(stocks).toHaveFocus()
    expect(
      screen.queryByRole('button', { name: 'Fechar detalhes' }),
    ).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Limpar filtros' }))
    expect(screen.getByRole('status')).toHaveTextContent(
      'Mostrando 7 de 7 ativos.',
    )
    expect(
      screen.getByText('Um ativo, uma visão mais próxima.'),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Ver detalhes de SYN-FII-01' }),
    ).toHaveAttribute('aria-expanded', 'false')
  })

  it('shows empty results and restores all fixture items without bringing back a hidden selection', async () => {
    const user = userEvent.setup()
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    render(<AssetExplorer />)
    await user.click(
      screen.getByRole('button', { name: 'Ver detalhes de SYN-ETF-01' }),
    )
    const search = screen.getByRole('searchbox', { name: 'Buscar ativos' })
    await user.type(search, 'não existe')

    expect(search).toHaveFocus()
    expect(screen.getByText('Nenhum ativo encontrado')).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent(
      'Mostrando 0 de 7 ativos.',
    )
    expect(
      screen.queryByRole('button', { name: 'Fechar detalhes' }),
    ).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Limpar filtros' }))
    expect(search).toHaveValue('')
    expect(search).toHaveFocus()
    expect(
      screen.getAllByRole('button', { name: /Ver detalhes de/ }),
    ).toHaveLength(7)
    expect(screen.getByRole('button', { name: 'Todos' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(
      screen.queryByRole('button', { name: 'Fechar detalhes' }),
    ).not.toBeInTheDocument()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('keeps a visible selection while sorting and never recalculates percentages based on filtered results', async () => {
    const user = userEvent.setup()
    render(<AssetExplorer />)
    await user.click(
      screen.getByRole('button', { name: 'Ver detalhes de SYN-FII-01' }),
    )
    await user.click(screen.getByRole('button', { name: 'FIIs' }))
    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Ordenar ativos' }),
      'name',
    )

    const details = screen.getByRole('region', {
      name: 'Detalhes do ativo',
    })
    expect(
      within(details).getByText('Fundo Mosaico — exemplo'),
    ).toBeInTheDocument()
    expect(within(details).getByText('11,67%')).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent(
      'Mostrando 2 de 7 ativos.',
    )
    expect(
      screen.getByRole('combobox', { name: 'Ordenar ativos' }),
    ).toHaveFocus()
  })

  it('supports activating details and closing them using the keyboard', async () => {
    const user = userEvent.setup()
    vi.stubGlobal('scrollTo', vi.fn())
    render(<AssetExplorer />)
    const trigger = screen.getByRole('button', {
      name: 'Ver detalhes de SYN-CDB-01',
    })
    trigger.focus()
    await user.keyboard('{Enter}')
    await user.tab()
    expect(
      screen.getByRole('button', { name: 'Fechar detalhes' }),
    ).toHaveFocus()
    await user.keyboard(' ')

    expect(trigger).toHaveFocus()
    expect(
      screen.queryByRole('button', { name: 'Fechar detalhes' }),
    ).not.toBeInTheDocument()
  })

  it.each(['open', 'reopen', 'close'])(
    'stops pending keyboard scrolling before revealing the focused control on %s',
    async (action) => {
      const user = userEvent.setup()
      const scrollTo = vi.fn()
      vi.stubGlobal('scrollTo', scrollTo)
      vi.stubGlobal('scrollX', 5)
      vi.stubGlobal('scrollY', 730)
      vi.stubGlobal('matchMedia', (query: string) => ({
        matches: query === '(prefers-reduced-motion: no-preference)',
      }))
      render(<AssetExplorer initialCategoryId="real-estate-funds" />)
      const trigger = screen.getByRole('button', {
        name: 'Ver detalhes de SYN-FII-01',
      })
      const heading = screen.getByRole('heading', { name: 'Detalhes do ativo' })
      if (action === 'open') {
        trigger.focus()
      } else {
        await user.click(trigger)
        if (action === 'reopen') {
          await user.tab({ shift: true })
          await user.tab({ shift: true })
          expect(trigger).toHaveFocus()
        } else {
          await user.tab()
          expect(
            screen.getByRole('button', { name: 'Fechar detalhes' }),
          ).toHaveFocus()
        }
      }
      expect(scrollTo).not.toHaveBeenCalled()
      const destination = action === 'close' ? trigger : heading
      const focus = vi.spyOn(destination, 'focus')
      const scrollIntoView = vi.fn(() => trigger.getAttribute('aria-expanded'))
      destination.scrollIntoView = scrollIntoView

      await user.keyboard('{Enter}')

      expect(destination).toHaveFocus()
      expect(scrollTo).toHaveBeenCalledExactlyOnceWith({
        top: 730,
        left: 5,
        behavior: 'instant',
      })
      expect(focus).toHaveBeenCalledWith({ preventScroll: true })
      expect(scrollIntoView).toHaveBeenCalledAfter(scrollTo)
      expect(scrollIntoView).toHaveBeenCalledExactlyOnceWith({
        block: 'nearest',
        behavior: 'smooth',
      })
      expect(scrollIntoView).toHaveReturnedWith(
        action === 'close' ? 'false' : 'true',
      )
      expect(screen.getByRole('button', { name: 'FIIs' })).toHaveAttribute(
        'aria-pressed',
        'true',
      )
    },
  )

  it('returns to the list without starting smooth scrolling when motion is reduced', async () => {
    const user = userEvent.setup()
    const scrollTo = vi.fn()
    vi.stubGlobal('scrollTo', scrollTo)
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query === '(prefers-reduced-motion: reduce)',
    }))
    render(<AssetExplorer />)
    const trigger = screen.getByRole('button', {
      name: 'Ver detalhes de SYN-FII-01',
    })
    const scrollIntoView = vi.fn()
    trigger.scrollIntoView = scrollIntoView
    trigger.focus()
    await user.keyboard('{Enter}{Tab}{Enter}')

    expect(trigger).toHaveFocus()
    expect(scrollTo).not.toHaveBeenCalled()
    expect(scrollIntoView).toHaveBeenCalledExactlyOnceWith({
      block: 'nearest',
      behavior: 'auto',
    })
  })

  it.each([
    ['no-preference', 'smooth'],
    ['reduce', 'auto'],
  ])(
    'refocuses the same asset on click with motion preference %s',
    async (motion, behavior) => {
      const user = userEvent.setup()
      vi.stubGlobal('matchMedia', (query: string) => ({
        matches: query === `(prefers-reduced-motion: ${motion})`,
      }))
      render(<AssetExplorer />)
      const heading = screen.getByRole('heading', { name: 'Detalhes do ativo' })
      const scrollIntoView = vi.fn()
      heading.scrollIntoView = scrollIntoView
      const first = screen.getByRole('button', {
        name: 'Ver detalhes de SYN-FII-01',
      })
      const second = screen.getByRole('button', {
        name: 'Ver detalhes de SYN-FII-02',
      })

      await user.click(first)
      expect(heading).toHaveFocus()
      await user.click(second)
      expect(heading).toHaveFocus()
      expect(first).toHaveAttribute('aria-expanded', 'false')
      expect(second).toHaveAttribute('aria-expanded', 'true')
      expect(scrollIntoView).toHaveBeenCalledTimes(2)

      await user.click(second)
      expect(heading).toHaveFocus()
      expect(scrollIntoView).toHaveBeenCalledTimes(3)
      expect(scrollIntoView).toHaveBeenLastCalledWith({
        block: 'nearest',
        behavior,
      })
      await user.click(screen.getByRole('button', { name: 'Fechar detalhes' }))
      expect(second).toHaveFocus()
    },
  )
})
