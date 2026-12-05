import { beforeEach, describe, expect, it, vi } from 'vitest'
import { readPortfolios, readSession } from './api'
import type { SavedPortfolio } from './contracts'
import {
  readConfirmedWalletAccess,
  SessionMismatchError,
} from './sessionAccess'

vi.mock('./api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./api')>()),
  readPortfolios: vi.fn(),
  readSession: vi.fn(),
}))

const wallet = (id: string): SavedPortfolio => ({
  id,
  name: 'Carteira fictícia',
  currency: 'BRL',
  version: 0,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
  targets: [],
})

beforeEach(() => {
  vi.mocked(readSession).mockResolvedValue({
    authenticated: true,
    displayName: 'Investidor homônimo',
    loginMode: 'google',
    walletAvailable: true,
  })
})

describe('confirmed wallet access', () => {
  it('rejects different owners with the same visible session fields', async () => {
    vi.mocked(readPortfolios)
      .mockResolvedValueOnce([wallet('wallet-owner-a')])
      .mockResolvedValueOnce([wallet('wallet-owner-b')])

    await expect(
      readConfirmedWalletAccess(new AbortController().signal),
    ).rejects.toBeInstanceOf(SessionMismatchError)
  })

  it('accepts stable wallet identities regardless of response ordering', async () => {
    vi.mocked(readPortfolios)
      .mockResolvedValueOnce([wallet('wallet-a'), wallet('wallet-b')])
      .mockResolvedValueOnce([wallet('wallet-b'), wallet('wallet-a')])

    const result = await readConfirmedWalletAccess(new AbortController().signal)
    expect(result.portfolios.map(({ id }) => id)).toEqual([
      'wallet-b',
      'wallet-a',
    ])
  })

  it('accepts two empty lists without displaying private server data', async () => {
    vi.mocked(readPortfolios).mockResolvedValue([])
    await expect(
      readConfirmedWalletAccess(new AbortController().signal),
    ).resolves.toMatchObject({ portfolios: [] })
  })
})
