import { type FormEvent, type RefObject } from 'react'
import Markdown from 'react-markdown'
import {
  HiOutlineCheck,
  HiOutlineChevronRight,
  HiOutlineDocumentText,
  HiOutlineExclamationTriangle,
  HiOutlineArrowPath,
  HiOutlinePaperAirplane,
  HiOutlineSparkles,
  HiOutlineXMark,
} from 'react-icons/hi2'
import {
  DEMO_QUESTIONS,
  formatTimestamp,
  type AssistantResult,
} from '../assistant'
import { Panel } from './Panel'
import { PipelineList } from './PipelineList'

type RequestError = { message: string; unavailable: boolean }

type AssistantScreenProps = {
  query: string
  setQuery: (query: string) => void
  queryRef: RefObject<HTMLTextAreaElement | null>
  isLoading: boolean
  requestError: RequestError | null
  assistantResult: AssistantResult | null
  onSubmit: (event: FormEvent<HTMLFormElement>) => void
  onDemoQuestion: (question: string) => void
  onRetry: () => void
  onViewSource: (documentName: string) => void
}

export function AssistantScreen({
  query,
  setQuery,
  queryRef,
  isLoading,
  requestError,
  assistantResult,
  onSubmit,
  onDemoQuestion,
  onRetry,
  onViewSource,
}: AssistantScreenProps) {
  const isPolicyMissing = assistantResult?.receipt.policyFound === false

  return (
    <>
      <header className="page-heading">
        <h1>AI Staff Copilot</h1>
        <p>Get clear answers grounded in approved hotel policies.</p>
      </header>
      <div className="two-col">
        <Panel title="FRONT DESK QUERY">
          <p className="philosophy">
            If the answer is not supported by an approved policy, the copilot will recommend escalation.
          </p>
          <form onSubmit={onSubmit}>
            <label className="field-label" htmlFor="front-desk-query">
              Front desk query
              <kbd>Ctrl K</kbd>
            </label>
            <textarea
              id="front-desk-query"
              name="query"
              ref={queryRef}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              maxLength={2000}
              placeholder="Ask about a hotel operations policy..."
              rows={4}
            />
            <div className="query-meta">
              <span>Be specific for the most relevant policy.</span>
              <span className="character-count" aria-label={`${query.length} of 2000 characters`}>
                {query.length} / 2000
              </span>
            </div>
            <div className="try-asking">
              <span>TRY ASKING</span>
              <div>
                {DEMO_QUESTIONS.map((question) => (
                  <button
                    key={question}
                    type="button"
                    onClick={() => onDemoQuestion(question)}
                    disabled={isLoading}
                  >
                    {question}
                  </button>
                ))}
              </div>
            </div>
            <button className="primary-button" type="submit" disabled={!query.trim() || isLoading}>
              {isLoading ? (
                <HiOutlineArrowPath className="loading-spinner" aria-hidden="true" />
              ) : (
                <HiOutlinePaperAirplane aria-hidden="true" />
              )}
              {isLoading ? 'Asking...' : 'Ask Copilot'}
            </button>
          </form>
        </Panel>

        <Panel title="COPILOT RESPONSE">
          {isLoading ? (
            <div className="response-state" role="status">
              <HiOutlineArrowPath className="loading-spinner" aria-hidden="true" />
              <strong>Searching hotel policies</strong>
              <p>Checking the SOPs for an answer...</p>
            </div>
          ) : requestError ? (
            <div className="response-state response-error" role="alert">
              <HiOutlineExclamationTriangle aria-hidden="true" />
              <strong>{requestError.unavailable ? 'Service unavailable' : 'Unable to complete request'}</strong>
              <p>{requestError.message}</p>
              <button className="retry-button" type="button" onClick={onRetry}>
                Try again
              </button>
            </div>
          ) : assistantResult ? (
            <div className={`answer ${isPolicyMissing ? 'answer-escalation' : 'answer-found'}`} aria-live="polite">
              <div className="result-heading">
                <span className={isPolicyMissing ? 'warn-label' : 'ok-label'}>
                  {isPolicyMissing ? <HiOutlineXMark /> : <HiOutlineCheck />}
                  {assistantResult.title}
                </span>
              </div>
              {assistantResult.response.split('\n\n').map((paragraph) => (
                <p className="answer-copy" key={paragraph}>
                  {paragraph}
                </p>
              ))}
              {!isPolicyMissing && assistantResult.source !== 'none' ? (
                <button className="source-link" type="button" onClick={() => onViewSource(assistantResult.source)}>
                  <HiOutlineDocumentText aria-hidden="true" />
                  View full policy: {assistantResult.source}
                  <HiOutlineChevronRight aria-hidden="true" />
                </button>
              ) : isPolicyMissing ? (
                <p className="source-note">Escalation guidance · No policy source found</p>
              ) : (
                <p className="source-note">No policy source available</p>
              )}
            </div>
          ) : (
            <div className="empty-state">
              <HiOutlineSparkles />
              <p>Ask your first question to retrieve a grounded answer.</p>
            </div>
          )}
        </Panel>
      </div>

      <Panel title="SOP CONTEXT" className="full-panel">
        {assistantResult && assistantResult.contextSections.length > 0 ? (
          <div>
            <p className="doc-name">
              <HiOutlineDocumentText />
              {assistantResult.contextDoc}
            </p>
            {assistantResult.contextSections.map((section) => (
              <div className="markdown-content" key={section}>
                <Markdown components={{
                  h1: ({ children }) => <h3>{children}</h3>,
                  h2: ({ children }) => <h3>{children}</h3>,
                }}>{section}</Markdown>
              </div>
            ))}
          </div>
        ) : (
          <p className="muted-line">
            {assistantResult ? 'No policy context is available for this answer.' : 'Submit a question to load the relevant policy context.'}
          </p>
        )}
      </Panel>

      {assistantResult ? (
        <Panel title="ANSWER RECEIPT" className="full-panel">
          <dl className="receipt-grid">
            <div>
              <dt>Request ID</dt>
              <dd className="mono">{assistantResult.requestId}</dd>
            </div>
            <div>
              <dt>Answered at</dt>
              <dd>{formatTimestamp(assistantResult.timestamp)}</dd>
            </div>
            <div>
              <dt>Policy found</dt>
              <dd>{assistantResult.receipt.policyFound ? 'Yes' : 'No'}</dd>
            </div>
            <div>
              <dt>Tracing</dt>
              <dd>{assistantResult.receipt.tracing}</dd>
            </div>
          </dl>
          <div className="retrieved">
            <span className="eyebrow">Retrieved documents</span>
            {assistantResult.receipt.retrievedDocuments.length > 0 ? (
              assistantResult.receipt.retrievedDocuments.map((doc) => (
                <div className="retrieved-row" key={doc.document}>
                  <strong>{doc.document}</strong>
                  <span>
                    {doc.resource} · score {doc.score}
                  </span>
                </div>
              ))
            ) : (
              <p className="muted-line">No SOP documents were retrieved for this request.</p>
            )}
          </div>
          <details className="execution-drawer">
            <summary>
              Architecture execution
              <HiOutlineChevronRight />
            </summary>
            <PipelineList steps={assistantResult.pipeline} />
          </details>
        </Panel>
      ) : null}
    </>
  )
}
