import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SavedPortfolio } from './SavedPortfolio'
import type { PortfolioPosition } from './contracts'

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
const position = {
  assetId,
  name: 'Ativo sintético',
  code: 'EXEMPLO',
  allocationClassId: 'class-b',
  allocationClassName: 'Classe B',
  quantity: '5.0000000000',
  totalCost: '83.00',
  averagePrice: '16.60000000',
}
const emptyPosition = {
  ...position,
  quantity: '0',
  totalCost: '0.00',
  averagePrice: null,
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
  const state = { authenticated: true }
  const positionRequest = vi.fn(async (_options: RequestInit) =>
    Response.json({ positions }),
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
  vi.stubGlobal('fetch', async (path: string, options: RequestInit = {}) => {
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
              version: 0,
              createdAt: '2026-01-01T00:00:00Z',
              updatedAt: '2026-01-01T00:00:00Z',
              targets: classes,
            },
          ],
        })
      case `${base}/positions`:
        return positionRequest(options)
      case `${base}/assets`:
        return assetRequest(options)
      case `${base}/assets/${assetId}/purchases`:
        return purchaseRequest(options)
      default:
        throw new Error(`Unexpected URL: ${path}`)
    }
  })
  return {
    positionRequest,
    assetRequest,
    purchaseRequest,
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

async function fillPurchase() {
  await screen.findByRole('option', { name: /Ativo sintético/ })
  change('Ativo da compra', assetId)
  change('Data da compra', tradeDate)
  change('Quantidade', '3')
  change('Preço unitário (R$)', '20,00')
  change('Taxa (R$)', '2,00')
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('PortfolioHoldings', () => {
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
      name: 'Ativos, compras e posições',
    })
    expect(await within(holdings).findByText('R$ 0,00')).toBeVisible()
    expect(within(holdings).getByText('Sem compras')).toBeVisible()
  })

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
