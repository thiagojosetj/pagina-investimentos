import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import {
  createPortfolio,
  endSession,
  readPortfolios,
  readSession,
  saveTargets,
  startLocalSession,
  WalletApiError,
} from './api'
import {
  createTargetDraft,
  emptyHoldingsDraft,
  targetsRequest,
  validateTargets,
} from './contracts'
import type {
  HoldingsDraft,
  SavedPortfolio as Portfolio,
  TargetDraft,
  WalletSession,
} from './contracts'
import { PortfolioHoldings } from './PortfolioHoldings'
import {
  readConfirmedWalletAccess,
  samePortfolioIds,
  sameSessionSnapshot,
  SessionMismatchError,
} from './sessionAccess'
import './SavedPortfolio.css'

interface PortfolioAccessCheck {
  controller: AbortController
  unavailableIds: Set<string>
}

export function SavedPortfolio({
  active = true,
  onOpenSimulator,
  quoteRequest,
}: {
  active?: boolean
  onOpenSimulator?: (portfolioId: string) => void
  quoteRequest?: {
    version: number
    portfolioId: string
    assetId: string
  } | null
}) {
  const [session, setSession] = useState<WalletSession | null>(null)
  const [portfolios, setPortfolios] = useState<Portfolio[]>([])
  const [walletLoaded, setWalletLoaded] = useState(false)
  const [selected, setSelected] = useState<Portfolio | null>(null)
  const [draft, setDraft] = useState<TargetDraft[]>([])
  const [holdingsDrafts, setHoldingsDrafts] = useState(
    () => new Map<string, HoldingsDraft>(),
  )
  const [activeQuoteRequest, setActiveQuoteRequest] =
    useState<typeof quoteRequest>(null)
  const [name, setName] = useState('')
  const [dirty, setDirty] = useState(false)
  const [targetVersionConflict, setTargetVersionConflict] =
    useState<WalletApiError | null>(null)
  const [operationPending, setOperationPending] = useState(true)
  const [portfolioCheckPending, setPortfolioCheckPending] = useState(false)
  const [error, setError] = useState<WalletApiError | null>(null)
  const [notice, setNotice] = useState('')
  const [logoutFailed, setLogoutFailed] = useState(false)
  const [verifyingSession, setVerifyingSession] = useState(false)
  const [sessionUncertain, setSessionUncertain] = useState(false)
  const [sessionCheckQueued, setSessionCheckQueued] = useState(false)
  const previousActive = useRef(active)
  const handledQuoteRequest = useRef<number | null>(null)
  const pendingQuoteRequest = useRef<typeof quoteRequest>(null)
  const requestRef = useRef<AbortController | null>(null)
  const operationSettled = useRef<Promise<void> | null>(null)
  const portfolioCheck = useRef<PortfolioAccessCheck | null>(null)
  const requestSequence = useRef(0)
  const selectedId = useRef<string | null>(null)
  const targetsDirty = useRef(false)
  const targetSequence = useRef(0)
  const targetNameInputs = useRef(new Map<string, HTMLInputElement>())
  const pendingTargetFocus = useRef<{ key: string; center?: boolean } | null>(
    null,
  )

  function selectPortfolio(portfolio: Portfolio | null) {
    selectedId.current = portfolio?.id ?? null
    setSelected(portfolio)
    setDraft(portfolio ? createTargetDraft(portfolio) : [])
    setTargetVersionConflict(null)
    markTargetsDirty(false)
  }

  function markTargetsDirty(value: boolean) {
    targetsDirty.current = value
    setDirty(value)
  }

  function clearPrivateState() {
    pendingQuoteRequest.current = null
    setActiveQuoteRequest(null)
    portfolioCheck.current?.controller.abort()
    portfolioCheck.current = null
    setPortfolioCheckPending(false)
    setWalletLoaded(false)
    setPortfolios([])
    selectPortfolio(null)
    setName('')
    setHoldingsDrafts(new Map())
    setSessionUncertain(false)
  }

  function markSessionUncertain(failure: unknown) {
    if (failure instanceof SessionMismatchError) {
      clearPrivateState()
      setSession(null)
      setSessionCheckQueued(false)
      setNotice('')
    }
    setSessionUncertain(true)
  }

  function cancelOperation() {
    requestRef.current?.abort()
    requestSequence.current += 1
    setOperationPending(false)
  }

  function expireSession(apiError: WalletApiError) {
    cancelOperation()
    clearPrivateState()
    setVerifyingSession(false)
    setSessionCheckQueued(false)
    setNotice('')
    setError(apiError)
    setLogoutFailed(false)
    setSession((current) =>
      current ? { ...current, authenticated: false } : current,
    )
  }

  function mayDiscardDraft(): boolean {
    return (
      !targetsDirty.current ||
      window.confirm(
        'Há metas ainda não salvas. Deseja descartar o rascunho e continuar?',
      )
    )
  }

  function applyPortfolios(values: Portfolio[], preserveDraft: boolean) {
    setPortfolios(values)
    setHoldingsDrafts(
      (current) =>
        new Map(
          values.flatMap(({ id }) => {
            const saved = current.get(id)
            return saved ? [[id, saved] as const] : []
          }),
        ),
    )
    const current = values.find((item) => item.id === selectedId.current)
    if (!preserveDraft || !targetsDirty.current || !current)
      selectPortfolio(current ?? values[0] ?? null)
  }

  function operation(
    action: (signal: AbortSignal) => Promise<void>,
    preserveFeedback = false,
  ) {
    requestRef.current?.abort()
    const controller = new AbortController()
    requestRef.current = controller
    const sequence = ++requestSequence.current
    setOperationPending(true)
    if (!preserveFeedback) {
      setError(null)
      setNotice('')
    }
    const completion = (async () => {
      try {
        await action(controller.signal)
      } catch (failure) {
        if (controller.signal.aborted || sequence !== requestSequence.current)
          return
        const apiError =
          failure instanceof WalletApiError
            ? failure
            : new WalletApiError(
                0,
                'Não foi possível concluir a operação. Tente novamente.',
              )
        if (apiError.status === 401) expireSession(apiError)
        else {
          setError(apiError)
          setNotice('')
        }
      } finally {
        if (sequence === requestSequence.current && !controller.signal.aborted)
          setOperationPending(false)
      }
    })()
    operationSettled.current = completion
  }

  function openRequestedQuote(
    request: NonNullable<typeof quoteRequest>,
    values: Portfolio[],
  ) {
    const requested = values.find(({ id }) => id === request.portfolioId)
    if (!requested) {
      setError(
        new WalletApiError(404, 'Carteira não disponível para esta sessão.'),
      )
      return
    }
    if (requested.id !== selectedId.current) {
      if (!mayDiscardDraft()) return
      selectPortfolio(requested)
    }
    setActiveQuoteRequest(request)
  }

  async function refreshSession(signal: AbortSignal, retry = false) {
    const firstLocalPortfolio =
      session?.loginMode === 'local' &&
      selectedId.current === null &&
      portfolios.length === 0
    setVerifyingSession(true)
    try {
      const { session: current, portfolios: values } =
        await readConfirmedWalletAccess(signal)
      if (signal.aborted) return
      if (current.authenticated && current.walletAvailable) {
        const request = pendingQuoteRequest.current
        pendingQuoteRequest.current = null
        const sameSession = sameSessionSnapshot(session, current)
        if (!sameSession) clearPrivateState()
        const ownsSelection = values.some(
          (item) => item.id === selectedId.current,
        )
        if (!ownsSelection || !samePortfolioIds(portfolios, values)) {
          const keepFirstPortfolioName =
            firstLocalPortfolio && sameSession && values.length === 0
          if (!keepFirstPortfolioName) setName('')
          setError(null)
          setNotice('')
        } else if (sessionUncertain) setError(null)
        applyPortfolios(values, ownsSelection)
        setWalletLoaded(true)
        if (request && (!retry || sameSession))
          openRequestedQuote(request, values)
      } else {
        clearPrivateState()
        setLogoutFailed(false)
        setError(null)
        setNotice('')
      }
      setSession(current)
      setSessionUncertain(false)
    } catch (failure) {
      if (!signal.aborted) {
        if (
          failure instanceof WalletApiError &&
          [403, 404].includes(failure.status)
        ) {
          pendingQuoteRequest.current = null
          if (firstLocalPortfolio) setName('')
        }
        markSessionUncertain(failure)
      }
      throw failure
    } finally {
      if (!signal.aborted) setVerifyingSession(false)
    }
  }

  function removeUnavailablePortfolio(
    portfolioId: string,
    failure: WalletApiError,
  ) {
    portfolioCheck.current?.unavailableIds.add(portfolioId)
    setPortfolios((current) => current.filter(({ id }) => id !== portfolioId))
    setHoldingsDrafts((current) => {
      const next = new Map(current)
      next.delete(portfolioId)
      return next
    })
    if (selectedId.current === portfolioId) {
      selectPortfolio(null)
      setNotice('')
      setError(failure)
    }
  }

  async function verifyPortfolioAccess(
    portfolioId: string,
    failure: WalletApiError,
  ): Promise<boolean> {
    portfolioCheck.current?.controller.abort()
    const controller = new AbortController()
    const check = { controller, unavailableIds: new Set<string>() }
    portfolioCheck.current = check
    setPortfolioCheckPending(true)
    try {
      // Reconcile access after an independent wallet write has settled.
      await operationSettled.current
      if (controller.signal.aborted) return false
      const { session: current, portfolios: snapshot } =
        await readConfirmedWalletAccess(controller.signal)
      if (controller.signal.aborted) return false
      if (!current.authenticated || !current.walletAvailable) {
        clearPrivateState()
        setSession(current)
        setNotice('')
        setError(null)
        return false
      }
      // A position 404 received while this list is pending is newer evidence.
      const values = snapshot.filter(({ id }) => !check.unavailableIds.has(id))
      const selection = selectedId.current
      const sessionChanged = !sameSessionSnapshot(session, current)
      if (!samePortfolioIds(portfolios, values)) setName('')
      applyPortfolios(values, true)
      setSession(current)
      if (
        sessionChanged ||
        (selection !== null && !values.some(({ id }) => id === selection))
      ) {
        setName('')
        setNotice('')
        setError(sessionChanged ? null : failure)
      }
      return values.some(({ id }) => id === portfolioId)
    } catch (error) {
      if (controller.signal.aborted) return false
      if (error instanceof WalletApiError && error.status === 401)
        expireSession(error)
      else {
        markSessionUncertain(error)
        setError(
          error instanceof WalletApiError
            ? error
            : new WalletApiError(
                0,
                'Não foi possível verificar o acesso à carteira. Tente novamente.',
              ),
        )
      }
      return false
    } finally {
      if (portfolioCheck.current === check) {
        portfolioCheck.current = null
        setPortfolioCheckPending(false)
      }
    }
  }

  function logout() {
    clearPrivateState()
    setVerifyingSession(false)
    setSession((current) =>
      current ? { ...current, authenticated: false } : current,
    )
    void operation(async (signal) => {
      try {
        await endSession(signal)
        if (signal.aborted) return
        setLogoutFailed(false)
        setNotice(
          'Sessão encerrada. As carteiras continuam salvas no servidor.',
        )
      } catch (failure) {
        if (!signal.aborted) setLogoutFailed(true)
        throw failure
      }
    })
  }

  useEffect(() => {
    const controller = new AbortController()
    requestRef.current = controller
    const sequence = ++requestSequence.current
    void (async () => {
      try {
        const initial = await readSession(controller.signal)
        if (controller.signal.aborted) return
        setSession(initial)
        if (initial.authenticated && initial.walletAvailable) {
          const { session: current, portfolios: values } =
            await readConfirmedWalletAccess(controller.signal, initial)
          if (controller.signal.aborted) return
          setSession(current)
          if (!current.authenticated || !current.walletAvailable) return
          setPortfolios(values)
          const first = values[0] ?? null
          selectedId.current = first?.id ?? null
          setSelected(first)
          setDraft(first ? createTargetDraft(first) : [])
          setWalletLoaded(true)
        }
      } catch (failure) {
        if (controller.signal.aborted) return
        clearPrivateState()
        if (failure instanceof WalletApiError && failure.status === 401) {
          setSession((current) =>
            current
              ? { ...current, authenticated: false, displayName: undefined }
              : null,
          )
        } else if (failure instanceof SessionMismatchError) setSession(null)
        setError(
          failure instanceof WalletApiError
            ? failure
            : new WalletApiError(
                0,
                'Não foi possível carregar a carteira. Tente novamente.',
              ),
        )
      } finally {
        if (!controller.signal.aborted && sequence === requestSequence.current)
          setOperationPending(false)
      }
    })()
    return () => {
      requestSequence.current += 1
      controller.abort()
      requestRef.current?.abort()
      portfolioCheck.current?.controller.abort()
    }
  }, [])

  const canRecheckSession =
    session?.authenticated === true && session.walletAvailable && !logoutFailed
  const pending = operationPending || portfolioCheckPending

  useLayoutEffect(() => {
    const returning = active && !previousActive.current
    previousActive.current = active
    const newQuoteRequest =
      quoteRequest && handledQuoteRequest.current !== quoteRequest.version
    if (!active || !quoteRequest || newQuoteRequest)
      pendingQuoteRequest.current = null
    if ((returning && canRecheckSession) || (active && newQuoteRequest))
      setSessionCheckQueued(true)
  }, [active, canRecheckSession, quoteRequest])

  useEffect(() => {
    if (!active || !canRecheckSession) return
    function checkOnVisibility() {
      if (document.visibilityState === 'visible') setSessionCheckQueued(true)
    }
    document.addEventListener('visibilitychange', checkOnVisibility)
    return () =>
      document.removeEventListener('visibilitychange', checkOnVisibility)
  }, [active, canRecheckSession])

  const recheckSession = useEffectEvent(
    (request?: NonNullable<typeof quoteRequest>) => {
      setSessionCheckQueued(false)
      if (request) {
        pendingQuoteRequest.current = request
        setActiveQuoteRequest(null)
        void operation(refreshSession)
      } else if (canRecheckSession)
        void operation((signal) => refreshSession(signal, true), true)
    },
  )

  useEffect(() => {
    if (!active || !sessionCheckQueued || pending) return
    if (quoteRequest && handledQuoteRequest.current !== quoteRequest.version) {
      handledQuoteRequest.current = quoteRequest.version
      recheckSession(quoteRequest)
      return
    }
    const scheduled = window.setTimeout(() => recheckSession(), 0)
    return () => window.clearTimeout(scheduled)
  }, [active, sessionCheckQueued, pending, quoteRequest])

  useLayoutEffect(() => {
    const focus = pendingTargetFocus.current
    if (!focus) return
    pendingTargetFocus.current = null
    const input = targetNameInputs.current.get(focus.key)
    if (focus.center) {
      input?.focus({ preventScroll: true })
      input?.scrollIntoView?.({
        behavior: 'instant',
        block: 'center',
        inline: 'nearest',
      })
    } else input?.focus()
  }, [draft])

  function addTarget() {
    const key = `new-${++targetSequence.current}`
    pendingTargetFocus.current = { key }
    setDraft((current) => [
      ...current,
      { key, id: null, name: '', percentage: '0' },
    ])
    markTargetsDirty(true)
    setNotice('')
  }

  function removeTarget(index: number, key: string) {
    const next = draft[index + 1] ?? draft[index - 1]
    pendingTargetFocus.current = next ? { key: next.key } : null
    setDraft((current) => current.filter((target) => target.key !== key))
    markTargetsDirty(true)
    setNotice('')
  }

  function updateTarget(key: string, changes: Partial<TargetDraft>) {
    setDraft((current) =>
      current.map((target) =>
        target.key === key ? { ...target, ...changes } : target,
      ),
    )
    markTargetsDirty(true)
    setNotice('')
    setError(null)
  }

  async function saveTargetDraft(signal: AbortSignal) {
    if (!selected) return
    let saved: Portfolio
    try {
      saved = await saveTargets(
        selected.id,
        targetsRequest(selected, draft),
        signal,
      )
    } catch (failure) {
      if (
        !(failure instanceof WalletApiError) ||
        failure.status !== 409 ||
        failure.code
      )
        throw failure
      if (!signal.aborted && selectedId.current === selected.id)
        setTargetVersionConflict(failure)
      return
    }
    if (signal.aborted || selectedId.current !== selected.id) return
    setPortfolios((current) =>
      current.map((portfolio) =>
        portfolio.id === saved.id ? saved : portfolio,
      ),
    )
    selectPortfolio(saved)
    setNotice(
      'Metas salvas. Elas estarão disponíveis ao abrir a carteira novamente.',
    )
  }

  const savedSelection =
    portfolios.find(({ id }) => id === selected?.id) ?? selected
  const hasVersionConflict =
    targetVersionConflict !== null ||
    savedSelection?.version !== selected?.version
  const validationError = hasVersionConflict
    ? 'As metas mudaram no servidor. Recarregue a versão mais recente antes de salvar.'
    : selected
      ? validateTargets(draft)
      : null
  const canSaveTargets = dirty && !pending && !validationError
  const sessionVisible =
    canRecheckSession &&
    walletLoaded &&
    !sessionCheckQueued &&
    !verifyingSession &&
    !sessionUncertain
  const authenticated = sessionVisible && walletLoaded
  const visibleError = error ?? (sessionVisible ? targetVersionConflict : null)
  const savedTargets = selected && dirty ? createTargetDraft(selected) : []
  const removedTargets = savedTargets.filter(
    (saved) => !draft.some((row) => row.id === saved.id),
  )
  const restoreBlock = hasVersionConflict
    ? 'Para restaurar uma classe, recarregue primeiro as metas salvas.'
    : draft.length >= 20
      ? 'O rascunho tem 20 classes. Remova uma linha antes de restaurar outra.'
      : null

  function restoreTarget(target: TargetDraft) {
    if (pending || restoreBlock) return
    const precedingIds = new Set(
      savedTargets.slice(0, savedTargets.indexOf(target)).map(({ id }) => id),
    )
    pendingTargetFocus.current = { key: target.key, center: true }
    setDraft((current) => {
      if (current.length >= 20 || current.some((row) => row.id === target.id))
        return current
      const index = current.filter(({ id }) => precedingIds.has(id)).length
      return current.toSpliced(index, 0, target)
    })
    markTargetsDirty(true)
    setNotice('')
    setError((current) =>
      current?.code === 'allocation-class-in-use' ? null : current,
    )
  }

  return (
    <section
      className="saved-portfolio"
      aria-labelledby="wallet-title"
      aria-busy={pending || sessionCheckQueued}
    >
      <div className="wallet-heading">
        <div>
          <p className="eyebrow">Sua carteira</p>
          <h1 id="wallet-title">Comece pelas suas metas.</h1>
          <p>
            Defina suas metas por classe, registre compras e vendas manuais e
            consulte as posições da carteira.
          </p>
        </div>
      </div>

      <p className="wallet-scope">
        Os valores da carteira são em reais (BRL). Use somente informações
        fictícias durante os testes.
      </p>

      {(pending || sessionCheckQueued) && (
        <p role="status" className="wallet-notice">
          {sessionCheckQueued || verifyingSession
            ? 'Verificando sua sessão…'
            : 'Aguarde, carregando sua carteira…'}
        </p>
      )}
      {visibleError && (
        <div className="wallet-error" role="alert">
          <p>{visibleError.message}</p>
          {session?.authenticated && !walletLoaded && !sessionUncertain && (
            <button type="button" disabled={pending} onClick={logout}>
              Sair
            </button>
          )}
          {dirty && !sessionUncertain && (
            <p>As metas que você editou continuam no rascunho desta página.</p>
          )}
          {!logoutFailed &&
            (sessionUncertain ||
              visibleError.status === 403 ||
              visibleError.status === 404 ||
              visibleError.status === 0 ||
              visibleError.status >= 500) && (
              <button
                type="button"
                disabled={pending}
                onClick={() =>
                  void operation((signal) => refreshSession(signal, true))
                }
              >
                Verificar sessão e tentar novamente
              </button>
            )}
        </div>
      )}
      {notice && (
        <p role="status" className="wallet-notice">
          {notice}
        </p>
      )}

      {logoutFailed && (
        <div className="wallet-panel wallet-login">
          <h2>Confirme o encerramento da sessão.</h2>
          <p>
            Os dados foram ocultados desta tela, mas o servidor ainda não
            confirmou a saída. Tente novamente antes de sair do dispositivo.
          </p>
          <button type="button" disabled={pending} onClick={logout}>
            Tentar encerrar sessão novamente
          </button>
        </div>
      )}

      {!session && !pending && !error && (
        <p role="status">Verificando sessão…</p>
      )}

      {session && !session.walletAvailable && (
        <div className="wallet-panel wallet-login">
          <p className="eyebrow">Demonstração pública</p>
          <h2>Explore a demonstração sem criar uma conta.</h2>
          <p>
            Carteiras salvas ainda não estão habilitadas nesta versão. Para
            experimentar a persistência, use o ambiente local de carteira com
            banco de dados. As abas Visão geral, Ativos e Simulador continuam
            disponíveis.
          </p>
        </div>
      )}

      {session?.walletAvailable &&
        !session.authenticated &&
        !sessionUncertain &&
        !verifyingSession &&
        !logoutFailed && (
          <div className="wallet-panel wallet-login">
            <p className="eyebrow">Acesso à carteira</p>
            <h2>Entre para salvar suas metas.</h2>
            {session.loginMode === 'local' ? (
              <>
                <p>
                  Este ambiente de estudo usa um usuário fictício. Ele permite
                  testar a carteira salva sem dados pessoais ou credenciais
                  externas.
                </p>
                <button
                  className="wallet-primary"
                  type="button"
                  disabled={pending}
                  onClick={() =>
                    void operation(async (signal) => {
                      await startLocalSession(signal)
                      if (signal.aborted) return
                      setHoldingsDrafts(new Map())
                      await refreshSession(signal)
                    })
                  }
                >
                  Entrar com usuário fictício
                </button>
              </>
            ) : session.loginMode === 'google' ? (
              <>
                <p>
                  Use sua conta Google para acessar as carteiras vinculadas à
                  sua sessão.
                </p>
                <a
                  className="wallet-primary"
                  href="/oauth2/authorization/google"
                >
                  Entrar com Google
                </a>
              </>
            ) : (
              <p>
                O acesso a carteiras salvas não está disponível neste ambiente.
              </p>
            )}
          </div>
        )}

      {sessionVisible && (
        <div className="wallet-session-bar">
          {portfolioCheckPending ? (
            <p>Verificando sua sessão…</p>
          ) : (
            <p>
              Olá, <strong>{session.displayName ?? 'usuário'}</strong>
              <span>
                {session.loginMode === 'local'
                  ? ' · sessão fictícia de estudo'
                  : ' · sessão autenticada'}
              </span>
            </p>
          )}
          <button type="button" onClick={logout}>
            Sair
          </button>
        </div>
      )}
      {authenticated && savedSelection && (
        <nav className="wallet-shortcuts" aria-label="Atalhos da carteira">
          <strong>Atalhos de {savedSelection.name}</strong>
          <a href="#wallet-class-title">Alocação</a>
          <a href="#wallet-asset-title">Ativos</a>
          <a href="#wallet-purchase-title">Movimentações</a>
          <a href="#wallet-quote">Cotações</a>
          <a href="#wallet-positions-title">Posições</a>
        </nav>
      )}
      {authenticated && (
        <div className="wallet-grid">
          <aside className="wallet-panel" aria-labelledby="wallet-list-title">
            <p className="eyebrow">01 / Organizar</p>
            <h2 id="wallet-list-title">Minhas carteiras</h2>
            {portfolios.length === 0 ? (
              <p className="wallet-empty">
                Nenhuma carteira salva ainda. Dê um nome ao seu primeiro
                cenário.
              </p>
            ) : (
              <div className="wallet-list">
                {portfolios.map((portfolio) => (
                  <button
                    className={
                      selected?.id === portfolio.id ? 'selected' : undefined
                    }
                    key={portfolio.id}
                    type="button"
                    aria-pressed={selected?.id === portfolio.id}
                    disabled={pending}
                    onClick={() => {
                      if (selected?.id === portfolio.id || !mayDiscardDraft())
                        return
                      setActiveQuoteRequest(null)
                      selectPortfolio(portfolio)
                      setError(null)
                      setNotice('')
                    }}
                  >
                    <strong>{portfolio.name}</strong>
                    <span>{portfolio.targets.length} classes · BRL</span>
                  </button>
                ))}
              </div>
            )}
            <form
              className="wallet-create"
              onSubmit={(event) => {
                event.preventDefault()
                const trimmed = name.trim()
                if (!trimmed || trimmed.length > 100 || pending) return
                if (!mayDiscardDraft()) return
                void operation(async (signal) => {
                  const created = await createPortfolio(trimmed, signal)
                  if (signal.aborted) return
                  setPortfolios((current) => [...current, created])
                  selectPortfolio(created)
                  setName('')
                  setError(null)
                  setNotice(
                    'Carteira criada com metas iniciais. Ajuste-as ao seu cenário fictício.',
                  )
                })
              }}
            >
              <label htmlFor="wallet-name">Nome da nova carteira</label>
              <input
                id="wallet-name"
                maxLength={100}
                value={name}
                disabled={pending || portfolios.length >= 100}
                placeholder="Ex.: Cenário de longo prazo"
                onChange={(event) => setName(event.target.value)}
              />
              <button
                className="wallet-primary"
                disabled={pending || !name.trim() || portfolios.length >= 100}
                type="submit"
              >
                Criar carteira
              </button>
              {portfolios.length >= 100 && (
                <p>O limite deste ambiente é de 100 carteiras.</p>
              )}
            </form>
            {dirty && (
              <p className="wallet-hint">
                Salve as metas antes de trocar de carteira. Você será avisado
                antes de descartar o rascunho atual.
              </p>
            )}
          </aside>

          <div className="wallet-panel" aria-labelledby="wallet-targets-title">
            <p className="eyebrow">02 / Planejar</p>
            <h2 id="wallet-targets-title">
              {selected
                ? `Metas de ${selected.name}`
                : 'Sua próxima distribuição'}
            </h2>
            {!selected ? (
              <p className="wallet-empty">
                Crie uma carteira para definir o percentual desejado em cada
                classe.
              </p>
            ) : (
              <form
                className="wallet-targets"
                onSubmit={(event) => {
                  event.preventDefault()
                  if (canSaveTargets) void operation(saveTargetDraft)
                }}
              >
                <p className="wallet-hint">
                  A soma precisa ser exatamente 100%. As classes e percentuais
                  são definidos por você.
                </p>
                <div className="wallet-target-list">
                  {draft.map((target, index) => (
                    <div className="wallet-target-row" key={target.key}>
                      <label>
                        <span>Classe {index + 1}</span>
                        <input
                          aria-label={`Nome da classe ${index + 1}`}
                          ref={(input) => {
                            if (input)
                              targetNameInputs.current.set(target.key, input)
                            else targetNameInputs.current.delete(target.key)
                          }}
                          maxLength={60}
                          disabled={pending}
                          value={target.name}
                          onChange={(event) =>
                            updateTarget(target.key, {
                              name: event.target.value,
                            })
                          }
                        />
                      </label>
                      <label>
                        <span>Meta (%)</span>
                        <input
                          aria-label={`Meta da classe ${index + 1}`}
                          inputMode="decimal"
                          disabled={pending}
                          value={target.percentage}
                          onChange={(event) =>
                            updateTarget(target.key, {
                              percentage: event.target.value,
                            })
                          }
                        />
                      </label>
                      <button
                        className="wallet-remove"
                        type="button"
                        aria-label={`Remover classe ${index + 1}`}
                        disabled={pending || draft.length <= 1}
                        onClick={() => removeTarget(index, target.key)}
                      >
                        ×
                      </button>
                    </div>
                  ))}
                </div>
                {removedTargets.length > 0 && (
                  <div
                    className="wallet-restore-targets"
                    role="group"
                    aria-label="Classes removidas do rascunho"
                  >
                    <p className="wallet-hint" id="wallet-restore-hint">
                      {restoreBlock ??
                        'Restaure a classe com a meta salva para manter os ativos vinculados. Criar outra com o mesmo nome não recupera o vínculo.'}
                    </p>
                    <div className="wallet-actions">
                      {removedTargets.map((target, index) => {
                        const sameName = draft.findIndex(
                          (row) =>
                            row.name.trim().toLocaleLowerCase('pt-BR') ===
                            target.name.trim().toLocaleLowerCase('pt-BR'),
                        )
                        const hintId = `wallet-restore-name-${index}`
                        return (
                          <div key={target.key}>
                            <button
                              type="button"
                              disabled={
                                pending || !!restoreBlock || sameName >= 0
                              }
                              aria-describedby={
                                sameName >= 0 ? hintId : 'wallet-restore-hint'
                              }
                              onClick={() => restoreTarget(target)}
                            >
                              Restaurar classe {target.name}
                            </button>
                            {sameName >= 0 && (
                              <p className="wallet-hint" id={hintId}>
                                A classe {sameName + 1} já usa esse nome.
                                Renomeie ou remova essa linha para restaurar a
                                classe salva.
                              </p>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  </div>
                )}
                <button
                  type="button"
                  className="wallet-add"
                  disabled={pending || draft.length >= 20}
                  onClick={addTarget}
                >
                  <span aria-hidden="true">+</span> Adicionar classe
                </button>
                <p
                  id="wallet-target-validation"
                  role="status"
                  aria-label="Validação das metas"
                  aria-atomic="true"
                  className={
                    validationError
                      ? 'wallet-validation invalid'
                      : 'wallet-validation'
                  }
                >
                  {validationError ??
                    'Metas somam 100%. Distribuição pronta para salvar.'}
                </p>
                <div className="wallet-actions">
                  <button
                    className="wallet-primary"
                    type="submit"
                    aria-describedby="wallet-target-validation"
                    disabled={!canSaveTargets}
                  >
                    Salvar metas
                  </button>
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() =>
                      void operation(async (signal) => {
                        const values = await readPortfolios(signal)
                        if (
                          signal.aborted ||
                          selectedId.current !== selected.id
                        )
                          return
                        applyPortfolios(values, false)
                        setNotice(
                          'Carteira recarregada com as metas salvas no servidor.',
                        )
                      })
                    }
                  >
                    {dirty
                      ? 'Descartar rascunho e recarregar'
                      : 'Recarregar metas salvas'}
                  </button>
                </div>
                {hasVersionConflict && (
                  <p className="wallet-hint">
                    Confira seu rascunho antes de recarregar. A recarga
                    substitui estas metas pela versão salva mais recente.
                  </p>
                )}
                <p className="wallet-hint">
                  {dirty
                    ? 'Alterações ainda não salvas.'
                    : 'Metas sincronizadas com a carteira salva.'}
                </p>
              </form>
            )}
            {savedSelection && (
              <button
                className="wallet-primary"
                type="button"
                disabled={
                  pending || dirty || sessionCheckQueued || verifyingSession
                }
                onClick={() => onOpenSimulator?.(savedSelection.id)}
              >
                Simular aporte com esta carteira
              </button>
            )}
          </div>
          {savedSelection && (
            <PortfolioHoldings
              key={savedSelection.id}
              portfolioId={savedSelection.id}
              portfolioVersion={savedSelection.version}
              targets={savedSelection.targets}
              draft={
                holdingsDrafts.get(savedSelection.id) ?? emptyHoldingsDraft
              }
              pending={pending}
              onSessionExpired={expireSession}
              onPortfolioUnavailable={removeUnavailablePortfolio}
              verifyPortfolioAccess={verifyPortfolioAccess}
              quoteRequest={activeQuoteRequest}
              onQuoteRequestHandled={(version) =>
                setActiveQuoteRequest((current) =>
                  current?.version === version ? null : current,
                )
              }
              updateDraft={(update) =>
                setHoldingsDrafts((current) =>
                  new Map(current).set(
                    savedSelection.id,
                    update(
                      current.get(savedSelection.id) ?? emptyHoldingsDraft,
                    ),
                  ),
                )
              }
            />
          )}
        </div>
      )}
    </section>
  )
}
