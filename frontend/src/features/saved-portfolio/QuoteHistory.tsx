import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { readQuoteHistory, WalletApiError } from './api'
import type { QuoteHistoryPage } from './contracts'

interface Props {
  portfolioId: string
  assetId: string
  name: string
  onSessionExpired: (error: WalletApiError) => void
}

function timeLabel(value: string) {
  const [date, time] = value.split('T')
  return `${date!.split('-').reverse().join('/')} ${time!.slice(0, -1)} UTC`
}

export function QuoteHistory({
  portfolioId,
  assetId,
  name,
  onSessionExpired,
}: Props) {
  const [open, setOpen] = useState(false)
  const [page, setPage] = useState(0)
  const [retry, setRetry] = useState(0)
  const [result, setResult] = useState<QuoteHistoryPage | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const toggleButton = useRef<HTMLButtonElement>(null)
  const notifySessionExpired = useEffectEvent(onSessionExpired)

  useEffect(() => {
    if (!open) return
    const controller = new AbortController()
    void readQuoteHistory(portfolioId, assetId, page, controller.signal).then(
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
            : new WalletApiError(0, 'Não foi possível carregar as cotações.')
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

  const panelId = `quote-history-${assetId}`
  return (
    <div className="wallet-quote-history">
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
        {open ? 'Ocultar cotações' : 'Ver cotações'} de {name}
      </button>
      {open && (
        <div id={panelId}>
          {loading && <p role="status">Carregando cotações…</p>}
          {error && (
            <p role="alert">
              Histórico de cotações. {error}{' '}
              <button
                type="button"
                aria-label={`Tentar novamente as cotações de ${name}`}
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
              {result.quotes.length === 0 && (
                <p>Nenhuma cotação registrada para este ativo.</p>
              )}
              <ol>
                {result.quotes.map((quote) => (
                  <li key={quote.id}>
                    <strong>R$ {quote.unitPrice.replace('.', ',')}</strong>
                    {' · Fonte: manual · Referência '}
                    <time dateTime={quote.quotedAt}>
                      {timeLabel(quote.quotedAt)}
                    </time>
                    {' · Recebida '}
                    <time dateTime={quote.receivedAt}>
                      {timeLabel(quote.receivedAt)}
                    </time>
                  </li>
                ))}
              </ol>
              <div className="wallet-quote-pages">
                <button
                  type="button"
                  aria-label={`Página anterior de cotações de ${name}`}
                  disabled={page === 0}
                  onClick={() => showPage(page - 1)}
                >
                  Anterior
                </button>
                <span>Página {page + 1}</span>
                <button
                  type="button"
                  aria-label={`Próxima página de cotações de ${name}`}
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
