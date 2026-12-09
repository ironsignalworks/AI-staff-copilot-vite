import { HiOutlineChartBar } from 'react-icons/hi2'
import type { AssistantResult } from '../assistant'
import { Panel } from './Panel'
import { PipelineList } from './PipelineList'

export function SystemMonitorScreen({
  assistantResult,
  tracingLabel,
}: {
  assistantResult: AssistantResult | null
  tracingLabel: string
}) {
  return (
    <>
      <header className="page-heading">
        <h1>System Monitor</h1>
        <p>Review service health and the execution behind the latest answer.</p>
      </header>
      <Panel title="PIPELINE EXECUTION">
        {assistantResult ? (
          <>
            <p className="monitor-meta">
              Request <strong>{assistantResult.requestId}</strong> · {tracingLabel} tracing
            </p>
            <PipelineList steps={assistantResult.pipeline} />
          </>
        ) : (
          <div className="empty-state">
            <HiOutlineChartBar />
            <p>Submit a front-desk question to inspect the per-request architecture execution.</p>
          </div>
        )}
      </Panel>
    </>
  )
}
