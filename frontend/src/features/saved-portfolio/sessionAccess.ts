import { readPortfolios, readSession, WalletApiError } from './api'
import type { SavedPortfolio, WalletSession } from './contracts'

export class SessionMismatchError extends WalletApiError {
  constructor() {
    super(
      0,
      'A sessão mudou durante a verificação. Verifique a sessão novamente.',
    )
  }
}

export function sameSessionSnapshot(
  first: WalletSession | null,
  second: WalletSession,
): boolean {
  return (
    first?.authenticated === second.authenticated &&
    first.walletAvailable === second.walletAvailable &&
    first.loginMode === second.loginMode &&
    (first.displayName ?? null) === (second.displayName ?? null)
  )
}

export function samePortfolioIds(
  first: SavedPortfolio[],
  second: SavedPortfolio[],
): boolean {
  if (first.length !== second.length) return false
  const ids = new Set(first.map(({ id }) => id))
  return second.every(({ id }) => ids.has(id))
}

export async function readConfirmedWalletAccess(
  signal: AbortSignal,
  initialSession?: WalletSession,
) {
  const first = initialSession ?? (await readSession(signal))
  if (!first.authenticated || !first.walletAvailable)
    return { session: first, portfolios: [] as SavedPortfolio[] }

  const before = await readPortfolios(signal)
  const confirmed = await readSession(signal)
  if (!confirmed.authenticated || !confirmed.walletAvailable)
    return { session: confirmed, portfolios: [] as SavedPortfolio[] }
  if (!sameSessionSnapshot(first, confirmed)) throw new SessionMismatchError()

  // Portfolio IDs are globally unique and bound to one user. A second list
  // detects an account switch even when both accounts have the same name.
  const after = await readPortfolios(signal)
  if (!samePortfolioIds(before, after)) throw new SessionMismatchError()
  return { session: confirmed, portfolios: after }
}
