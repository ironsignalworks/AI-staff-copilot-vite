import { useEffect, useRef, useState, type FormEvent } from 'react'
import {
  HiOutlineBookOpen,
  HiOutlineCpuChip,
  HiOutlineSparkles,
} from 'react-icons/hi2'
import {
  callAssistantApi,
  callSopCatalogApi,
  callSopDocumentApi,
  AssistantApiError,
  getApiBaseUrl,
  type AssistantResult,
  type HealthResponse,
  type SopCatalogEntry,
} from './assistant'
import packageMetadata from '../package.json'
import { AssistantScreen } from './components/AssistantScreen'
import { SopManualScreen } from './components/SopManualScreen'
import { SystemMonitorScreen } from './components/SystemMonitorScreen'
import './App.css'

type Screen = 'assistant' | 'sop' | 'monitor'
type HealthStatus = 'ok' | 'warn' | 'checking' | 'unavailable'

function App() {
  const routePath = window.location.pathname
  const isKnownRoute = routePath === '/' || routePath === '/index.html'
  const [screen, setScreen] = useState<Screen>('assistant')
  const [query, setQuery] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [requestError, setRequestError] = useState<{ message: string; unavailable: boolean } | null>(null)
  const [lastQuestion, setLastQuestion] = useState('')
  const [assistantResult, setAssistantResult] = useState<AssistantResult | null>(null)
  const [health, setHealth] = useState<HealthResponse | null>(null)
  const [healthUnavailable, setHealthUnavailable] = useState(false)
  const [selectedSopName, setSelectedSopName] = useState('')
  const [selectedSopContent, setSelectedSopContent] = useState('')
  const [isSopLoading, setIsSopLoading] = useState(false)
  const [sopError, setSopError] = useState('')
  const [sopDocuments, setSopDocuments] = useState<SopCatalogEntry[]>([])
  const [sopCatalogError, setSopCatalogError] = useState('')
  const queryRef = useRef<HTMLTextAreaElement | null>(null)
  const sopHeadingRef = useRef<HTMLHeadingElement | null>(null)
  const sopRequestId = useRef(0)

  useEffect(() => {
    if (screen === 'sop') sopHeadingRef.current?.focus()
  }, [screen])

  useEffect(() => {
    const handleShortcut = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        queryRef.current?.focus()
      }
    }

    window.addEventListener('keydown', handleShortcut)
    return () => window.removeEventListener('keydown', handleShortcut)
  }, [])

  useEffect(() => {
    let cancelled = false
    void callSopCatalogApi()
      .then((documents) => {
        if (!cancelled) setSopDocuments(documents)
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setSopCatalogError(error instanceof Error ? error.message : 'Unable to load SOP catalog.')
        }
      })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    let cancelled = false

    const readHealth = async () => {
      const controller = new AbortController()
      const timeoutId = window.setTimeout(() => controller.abort(), 2500)

      try {
        const response = await fetch(`${getApiBaseUrl()}/health`, { signal: controller.signal })
        if (cancelled) return
        if (!response.ok) {
          setHealth(null)
          setHealthUnavailable(true)
          return
        }
        const data = (await response.json()) as HealthResponse
        if (!cancelled) {
          setHealth(data)
          setHealthUnavailable(false)
        }
      } catch {
        if (!cancelled) {
          setHealth(null)
          setHealthUnavailable(true)
        }
      } finally {
        window.clearTimeout(timeoutId)
      }
    }

    void readHealth()
    const timer = window.setInterval(() => {
      void readHealth()
    }, 4000)

    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [])

  const runAssistantQuery = async (question: string) => {
    const trimmed = question.trim()
    if (!trimmed || isLoading) return

    setIsLoading(true)
    setRequestError(null)
    setLastQuestion(trimmed)
    setAssistantResult(null)

    try {
      const result = await callAssistantApi(trimmed)
      setAssistantResult(result)
    } catch (error) {
      setRequestError({
        message: error instanceof Error ? error.message : 'Backend request failed.',
        unavailable: error instanceof AssistantApiError && error.unavailable,
      })
    } finally {
      setIsLoading(false)
    }
  }

  const handleAskAssistant = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    await runAssistantQuery(query)
  }

  const handleDemoQuestion = (question: string) => {
    setQuery(question)
    void runAssistantQuery(question)
  }

  const handleOpenSopDocument = async (documentName: string, forceOpen = false) => {
    if (!forceOpen && selectedSopName === documentName && selectedSopContent && !isSopLoading) {
      sopRequestId.current += 1
      setSelectedSopName('')
      setSelectedSopContent('')
      setSopError('')
      return
    }

    const requestId = ++sopRequestId.current
    setSelectedSopName(documentName)
    setSelectedSopContent('')
    setIsSopLoading(true)
    setSopError('')

    try {
      const result = await callSopDocumentApi(documentName)
      if (sopRequestId.current === requestId) setSelectedSopContent(result.content)
    } catch (error) {
      if (sopRequestId.current === requestId) {
        setSelectedSopContent('')
        setSopError(error instanceof Error ? error.message : 'SOP document request failed.')
      }
    } finally {
      if (sopRequestId.current === requestId) setIsSopLoading(false)
    }
  }

  const handleViewSource = (documentName: string) => {
    setScreen('sop')
    if (selectedSopName !== documentName || !selectedSopContent) {
      void handleOpenSopDocument(documentName, true)
    }
  }

  if (!isKnownRoute) {
    return (
      <main className="app-shell not-found-shell">
        <section className="not-found-panel">
          <p className="not-found-code">404</p>
          <h1>ROOM NOT FOUND</h1>
          <p>The requested operational screen does not exist.</p>
          <button className="action-btn" type="button" onClick={() => (window.location.href = '/')}>
            Return to Operations
          </button>
        </section>
      </main>
    )
  }

  const visibleSopDocuments = selectedSopName && !sopDocuments.some((doc) => doc.document === selectedSopName)
    ? [{ document: selectedSopName, title: selectedSopName, summary: '', resource: '' }, ...sopDocuments]
    : sopDocuments
  const apiOnline = health?.services.api === 'ok'
  const mcpOnline = health?.services.mcp === 'ok'
  const sopReady = health?.services.sop_index === 'ready'
  const tracingOnline = health?.services.tracing === 'ready' || health?.services.tracing === 'local'
  const tracingLabel = health
    ? health.tracing === 'langsmith' || health.services.tracing === 'ready'
      ? 'LangSmith'
      : 'Local'
    : 'Unknown'
  const serviceStatus = (isOnline: boolean): HealthStatus =>
    health ? (isOnline ? 'ok' : 'warn') : healthUnavailable ? 'unavailable' : 'checking'
  const healthRows: [string, HealthStatus][] = [
    ['MCP', serviceStatus(mcpOnline)],
    ['LangGraph', serviceStatus(apiOnline)],
    ['Guardrails', serviceStatus(apiOnline)],
    ['API', serviceStatus(apiOnline)],
    ['SOP Index', serviceStatus(sopReady)],
    ['Tracing', serviceStatus(tracingOnline)],
  ]
  const healthStatusLabel = (status: HealthStatus) =>
    status === 'ok' ? 'online' : status === 'warn' ? 'degraded' : status
  const systemStatus = health
    ? health.status === 'ok'
      ? { label: 'Online', description: 'All systems operational' }
      : { label: 'Degraded', description: 'Service degraded' }
    : healthUnavailable
      ? { label: 'Offline', description: 'Connection unavailable' }
      : { label: 'Checking', description: 'Checking services' }
  const systemStatusClass = health
    ? health.status === 'ok'
      ? 'is-online'
      : 'is-degraded'
    : healthUnavailable
      ? 'is-unavailable'
      : 'is-checking'
  const screens = [
    ['assistant', HiOutlineSparkles, 'Copilot'],
    ['sop', HiOutlineBookOpen, 'SOP Manual'],
    ['monitor', HiOutlineCpuChip, 'System Monitor'],
  ] as const

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-brand">
          <span className="brand-mark" aria-hidden="true">
            <HiOutlineSparkles />
          </span>
          <span className="brand-copy">
            <strong>AI Staff Copilot</strong>
            <span>Hotel operations workspace</span>
          </span>
        </div>
        <div
          className={`system-status ${systemStatusClass}`}
          aria-label={systemStatus.description}
          aria-live="polite"
          aria-atomic="true"
        >
          <span className="dot" aria-hidden="true" />
          {systemStatus.label}
        </div>
      </header>

      <div className="workspace">
        <aside className="sidebar">
          <div className="nav-heading">OPERATIONS</div>
          <nav aria-label="Primary navigation">
            {screens.map(([id, Icon, label]) => (
              <button
                className={screen === id ? 'nav-button active' : 'nav-button'}
                key={id}
                onClick={() => setScreen(id)}
                aria-current={screen === id ? 'page' : undefined}
                type="button"
              >
                <Icon aria-hidden="true" />
                {label}
              </button>
            ))}
          </nav>
          <div className="health">
            <div className="nav-heading">SYSTEM HEALTH</div>
            {healthRows.map(([label, status]) => (
              <div className="health-row" key={label}>
                <span>{label}</span>
                <span>
                  <b className={`dot ${status}`} aria-hidden="true" />
                  {healthStatusLabel(status)}
                </span>
              </div>
            ))}
          </div>
        </aside>

        <main className="content">
          {screen === 'assistant' ? (
            <AssistantScreen
              query={query}
              setQuery={setQuery}
              queryRef={queryRef}
              isLoading={isLoading}
              requestError={requestError}
              assistantResult={assistantResult}
              onSubmit={handleAskAssistant}
              onDemoQuestion={handleDemoQuestion}
              onRetry={() => void runAssistantQuery(lastQuestion)}
              onViewSource={handleViewSource}
            />
          ) : null}
          {screen === 'sop' ? (
            <SopManualScreen
              headingRef={sopHeadingRef}
              documents={visibleSopDocuments}
              catalogError={sopCatalogError}
              selectedName={selectedSopName}
              selectedContent={selectedSopContent}
              isLoading={isSopLoading}
              error={sopError}
              onToggleDocument={(documentName) => void handleOpenSopDocument(documentName)}
            />
          ) : null}
          {screen === 'monitor' ? (
            <SystemMonitorScreen assistantResult={assistantResult} tracingLabel={tracingLabel} />
          ) : null}
        </main>
      </div>

      <div className="health-bar" role="group" aria-label="Service health">
        {healthRows.map(([label, status]) => (
          <span key={label}>
            <b className={`dot ${status}`} aria-hidden="true" />
            {label} {healthStatusLabel(status)}
          </span>
        ))}
      </div>
      <footer className="app-footer">
        <p>
          Developed by{' '}
          <a
            href="https://ironsignalworks.com"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Iron Signal Works"
          >
            ISW
          </a>
        </p>
        <p className="footer-version">Version <code>v{packageMetadata.version}</code></p>
      </footer>
    </div>
  )
}

export default App
