import {
  HiOutlineCheck,
  HiOutlineExclamationTriangle,
  HiOutlineXMark,
} from 'react-icons/hi2'
import type { PipelineStep } from '../assistant'

export function PipelineList({ steps }: { steps: PipelineStep[] }) {
  return (
    <ol className="pipeline">
      {steps.map((step) => (
        <li className="pipeline-step" key={step.label}>
          <div className={`step-status ${step.status}`}>
            {step.status === 'ok' ? (
              <HiOutlineCheck />
            ) : step.status === 'warn' ? (
              <HiOutlineExclamationTriangle />
            ) : (
              <HiOutlineXMark />
            )}
          </div>
          <div>
            <strong>{step.label}</strong>
            <p>{step.detail}</p>
          </div>
          <span className={`status-text ${step.status}`}>
            {step.status === 'ok' ? 'OK' : step.status === 'warn' ? 'CHECK' : 'SKIP'}
          </span>
        </li>
      ))}
    </ol>
  )
}
