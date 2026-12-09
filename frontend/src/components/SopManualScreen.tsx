import { type RefObject } from 'react'
import Markdown from 'react-markdown'
import { HiOutlineChevronDown } from 'react-icons/hi2'
import type { SopCatalogEntry } from '../assistant'
import { Panel } from './Panel'

type SopManualScreenProps = {
  headingRef: RefObject<HTMLHeadingElement | null>
  documents: SopCatalogEntry[]
  catalogError: string
  selectedName: string
  selectedContent: string
  isLoading: boolean
  error: string
  onToggleDocument: (documentName: string) => void
}

export function SopManualScreen({
  headingRef,
  documents,
  catalogError,
  selectedName,
  selectedContent,
  isLoading,
  error,
  onToggleDocument,
}: SopManualScreenProps) {
  return (
    <>
      <header className="page-heading">
        <h1 ref={headingRef} tabIndex={-1}>SOP Manual</h1>
        <p>Browse the approved procedures available to the front desk team.</p>
      </header>
      <Panel title="AVAILABLE POLICIES">
        {catalogError ? <p className="error-text" role="alert">{catalogError}</p> : null}
        <div className="policy-list">
          {documents.map((doc) => (
            <section className="policy-card" key={doc.document}>
              <div className="policy-header">
                <div>
                  <strong>{doc.title}</strong>
                  <p>{doc.summary}</p>
                </div>
                <button
                  type="button"
                  aria-expanded={selectedName === doc.document}
                  onClick={() => onToggleDocument(doc.document)}
                >
                  {selectedName === doc.document && selectedContent && !isLoading
                    ? 'Hide Full Policy'
                    : 'View Full Policy'}
                  <HiOutlineChevronDown />
                </button>
              </div>
              {selectedName === doc.document ? (
                <div className="sop-content" aria-live="polite" aria-busy={isLoading}>
                  {isLoading ? <p>Loading full policy document...</p> : null}
                  {error ? <p role="alert">{error}</p> : null}
                  {!isLoading && !error ? (
                    <div className="markdown-content">
                      <Markdown components={{
                        h1: ({ children }) => <h3>{children}</h3>,
                        h2: ({ children }) => <h4>{children}</h4>,
                      }}>{selectedContent}</Markdown>
                    </div>
                  ) : null}
                </div>
              ) : null}
            </section>
          ))}
        </div>
      </Panel>
    </>
  )
}
