import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { readMovements, WalletApiError } from './api'
import type { PortfolioMovementPage } from './contracts'

interface Props {
  portfolioId: string
  assetId: string
  name: string
  onSessionExpired: (error: WalletApiError) => void
}

export function MovementHistory({
  portfolioId,
  assetId,
  name,
  onSessionExpired,
}: Props) {
  const [open, setOpen] = useState(false)
  const [page, setPage] = useState(0)
  const [retry, setRetry] = useState(0)
  const [result, setResult] = useState<PortfolioMovementPage | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const toggleButton = useRef<HTMLButtonElement>(null)
  const notifySessionExpired = useEffectEvent(onSessionExpired)

  useEffect(() => {
    if (!open) return
    const controller = new AbortController()
    void readMovements(portfolioId, assetId, page, controller.signal).then(
      (value) => {
        if (!controller.signal.aborted) {
          setResult(value)
          setLoading(false)
        }
      },
      (failure: unknown) => {
        if (controller.signal.aborted) return
        const apiError =
          failure instanceof WalletApiError
            ? failure
            : new WalletApiError(0, 'Não foi possível carregar o histórico.')
        if (apiError.status === 401) notifySessionExpired(apiError)
        else setError(apiError.message)
        setLoading(false)
      },
    )
    return () => controller.abort()
  }, [open, page, retry, portfolioId, assetId])

  function showPage(nextPage: number) {
    if (open) {
      const toggle = toggleButton.current
      toggle?.focus({ preventScroll: true })
      // Stop any smooth scroll started by tabbing to the paging controls.
      toggle?.scrollIntoView?.({
        behavior: 'instant',
        block: 'center',
        inline: 'nearest',
      })
    }
    setPage(nextPage)
    setResult(null)
    setError(null)
    setLoading(true)
  }

  const panelId = `movement-history-${assetId}`
  return (
    <div className="wallet-movement-history">
      <button
        ref={toggleButton}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => {
          if (!open) showPage(0)
          setOpen(!open)
        }}
      >
        {open ? 'Ocultar movimentações' : 'Ver movimentações'} de {name}
      </button>
      {open && (
        <div id={panelId}>
          {loading && <p role="status">Carregando movimentações…</p>}
          {error && (
            <p role="alert">
              Histórico. {error}{' '}
              <button
                type="button"
                aria-label={`Tentar novamente o histórico de ${name}`}
                onClick={() => {
                  showPage(page)
                  setRetry((current) => current + 1)
                }}
              >
                Tentar novamente
              </button>
            </p>
          )}
          {!loading && !error && result && (
            <>
              {result.movements.length === 0 && (
                <p>Nenhuma movimentação registrada para este ativo.</p>
              )}
              <ol>
                {result.movements.map((movement) => (
                  <li key={movement.id}>
                    <strong>
                      {movement.type === 'PURCHASE' ? 'Compra' : 'Venda'}
                    </strong>
                    {' · '}
                    <time dateTime={movement.tradeDate}>
                      {movement.tradeDate.split('-').reverse().join('/')}
                    </time>
                    {' · Quantidade '}
                    {movement.quantity.replace('.', ',')}
                    {' · Preço unitário R$ '}
                    {movement.unitPrice.replace('.', ',')}
                    {' · Taxa R$ '}
                    {movement.fee.replace('.', ',')}
                    {' · '}
                    {movement.type === 'PURCHASE'
                      ? 'Custo bruto'
                      : 'Receita bruta'}
                    {' R$ '}
                    {movement.grossAmount.replace('.', ',')}
                    {movement.type === 'SALE' &&
                      movement.realizedResult !== null && (
                        <span>
                          {' · Resultado realizado educacional: '}
                          {movement.realizedResult.startsWith('-')
                            ? 'prejuízo de R$ '
                            : movement.realizedResult === '0.00'
                              ? 'R$ '
                              : 'ganho de R$ '}
                          {movement.realizedResult
                            .replace('-', '')
                            .replace('.', ',')}
                        </span>
                      )}
                  </li>
                ))}
              </ol>
              <div className="wallet-movement-pages">
                <button
                  type="button"
                  aria-label={`Página anterior de ${name}`}
                  disabled={page === 0}
                  onClick={() => showPage(page - 1)}
                >
                  Anterior
                </button>
                <span>Página {page + 1}</span>
                <button
                  type="button"
                  aria-label={`Próxima página de ${name}`}
                  disabled={!result.hasMore}
                  onClick={() => showPage(page + 1)}
                >
                  Próxima
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  )
}
