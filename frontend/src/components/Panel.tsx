import type { ReactNode } from 'react'

export function Panel({
  title,
  children,
  className = '',
}: {
  title: string
  children: ReactNode
  className?: string
}) {
  return (
    <article className={`panel ${className}`.trim()}>
      <h2 className="panel-title">{title}</h2>
      <div className="panel-body">{children}</div>
    </article>
  )
}
