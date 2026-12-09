import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import packageMetadata from '../package.json'

const checkoutPayload = {
  title: 'POLICY FOUND',
  response: 'Standard checkout is 11:00.',
  source: 'late_checkout_policy.md',
  context_doc: 'late_checkout_policy.md',
  context_sections: ['Standard checkout time is 11:00.'],
  request_id: 'req-test',
  timestamp: '2026-08-19T18:00:00.000Z',
  receipt: {
    request_id: 'req-test',
    timestamp: '2026-08-19T18:00:00.000Z',
    policy_found: true,
    source: 'late_checkout_policy.md',
    retrieved_documents: [
      { document: 'late_checkout_policy.md', resource: 'sop://late_checkout_policy', score: 14 },
    ],
    tracing: 'local',
  },
  pipeline: [{ label: 'MCP RETRIEVAL', detail: '1 document(s) found', status: 'ok' }],
}

describe('App', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input)
        if (url.includes('/health')) {
          return new Response(
            JSON.stringify({
              status: 'ok',
              tracing: 'local',
              services: { api: 'ok', mcp: 'ok', sop_index: 'ready', tracing: 'local' },
            }),
            { headers: { 'Content-Type': 'application/json' } },
          )
        }
        if (url.endsWith('/sop')) {
          return new Response(
            JSON.stringify({
              documents: [
                {
                  document: 'late_checkout_policy.md',
                  title: 'Late Checkout Policy',
                  summary: 'Late checkout availability depends on occupancy.',
                  resource: 'sop://late_checkout_policy',
                },
                {
                  document: 'room_upgrade_policy.md',
                  title: 'Room Upgrade Policy',
                  summary: 'Upgrades depend on occupancy and approvals.',
                  resource: 'sop://room_upgrade_policy',
                },
              ],
            }),
            { headers: { 'Content-Type': 'application/json' } },
          )
        }
        if (url.includes('/assistant/query')) {
          return new Response(JSON.stringify(checkoutPayload), {
            headers: { 'Content-Type': 'application/json' },
          })
        }
        return new Response('not found', { status: 404 })
      }),
    )
  })

  it('pairs the query field with a visible label inside a form', () => {
    window.history.pushState({}, '', '/')
    render(<App />)

    const field = screen.getByLabelText(/front desk query/i)
    expect(field.tagName).toBe('TEXTAREA')
    expect(field.closest('form')).not.toBeNull()
    expect(screen.getByRole('button', { name: /ask copilot/i })).toHaveAttribute('type', 'submit')
    expect(screen.getByRole('heading', { level: 1, name: /ai staff copilot/i })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: /front desk query/i })).toBeInTheDocument()
  })

  it('updates the visible query character count as the draft changes', async () => {
    window.history.pushState({}, '', '/')
    const user = userEvent.setup()
    render(<App />)

    await user.type(screen.getByLabelText(/front desk query/i), 'checkout')

    expect(screen.getByText('8 / 2000')).toHaveAttribute('aria-label', '8 of 2000 characters')
  })

  it('links to the provider and displays the package version in the footer', () => {
    window.history.pushState({}, '', '/')
    render(<App />)

    const providerLink = screen.getByRole('link', { name: 'Iron Signal Works' })
    expect(providerLink).toHaveAttribute('href', 'https://ironsignalworks.com')
    expect(providerLink).toHaveAttribute('target', '_blank')
    expect(providerLink).toHaveAttribute('rel', 'noopener noreferrer')
    expect(screen.getByText(`v${packageMetadata.version}`)).toBeInTheDocument()
  })

  it('renders a custom 404 for unknown routes', () => {
    window.history.pushState({}, '', '/no-such-room')
    render(<App />)

    expect(screen.getByRole('heading', { name: /room not found/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /return to operations/i })).toBeInTheDocument()
    window.history.pushState({}, '', '/')
  })

  it('shows a request receipt after a demo question hits the API', async () => {
    window.history.pushState({}, '', '/')
    const user = userEvent.setup()
    render(<App />)

    await user.click(screen.getByRole('button', { name: 'What is the latest checkout time?' }))

    expect(await screen.findByText(/Standard checkout is 11:00/)).toBeInTheDocument()
    expect(screen.getByText('ANSWER RECEIPT')).toBeInTheDocument()
    expect(screen.getByText('Request ID')).toBeInTheDocument()
    expect(screen.getByText('Architecture execution')).toBeInTheDocument()
  })

  it('displays escalation as a warning when no policy answer is available', async () => {
    window.history.pushState({}, '', '/')
    const user = userEvent.setup()
    const originalFetch = vi.mocked(fetch)
    const originalImplementation = originalFetch.getMockImplementation()!
    originalFetch.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).includes('/assistant/query')) {
        return new Response(JSON.stringify({
          ...checkoutPayload,
          title: 'ESCALATION REQUIRED',
          response: 'No usable answer was found. Please consult the duty manager.',
          source: 'none',
          context_doc: 'No matching SOP',
          context_sections: [],
          receipt: {
            ...checkoutPayload.receipt,
            policy_found: false,
            source: 'none',
            retrieved_documents: [],
          },
        }), { headers: { 'Content-Type': 'application/json' } })
      }
      return originalImplementation(input, init)
    })

    render(<App />)
    await user.click(screen.getByRole('button', { name: 'What is the latest checkout time?' }))

    expect(await screen.findByText('ESCALATION REQUIRED')).toHaveClass('warn-label')
    expect(screen.getByText(/consult the duty manager/i)).toBeInTheDocument()
    expect(screen.queryByText(/source: none/i)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /view full policy:/i })).not.toBeInTheDocument()
  })

  it('opens the cited policy and renders its Markdown safely', async () => {
    window.history.pushState({}, '', '/')
    const user = userEvent.setup()
    const originalFetch = vi.mocked(fetch)
    const originalImplementation = originalFetch.getMockImplementation()!
    originalFetch.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).endsWith('/sop/late_checkout_policy.md')) {
        return new Response(JSON.stringify({
          document: 'late_checkout_policy.md',
          content: '# Late Checkout\n\n## Conditions\n\n- Check availability\n- Notify housekeeping\n\n<script>alert("unsafe")</script>',
        }), { headers: { 'Content-Type': 'application/json' } })
      }
      return originalImplementation(input, init)
    })

    render(<App />)
    await user.click(screen.getByRole('button', { name: 'What is the latest checkout time?' }))
    await user.click(await screen.findByRole('button', { name: /view full policy: late_checkout_policy.md/i }))

    expect(await screen.findByRole('heading', { name: 'Conditions' })).toBeInTheDocument()
    expect(screen.getByText('Check availability').tagName).toBe('LI')
    expect(screen.getByText('Notify housekeeping').tagName).toBe('LI')
    expect(document.querySelector('.sop-content script')).not.toBeInTheDocument()
  })

  it('shows a loading state instead of the empty response while searching', async () => {
    window.history.pushState({}, '', '/')
    const user = userEvent.setup()
    const originalFetch = vi.mocked(fetch)
    const originalImplementation = originalFetch.getMockImplementation()!
    let resolveQuery!: (response: Response) => void
    originalFetch.mockImplementation((input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).includes('/assistant/query')) {
        return new Promise<Response>((resolve) => { resolveQuery = resolve })
      }
      return originalImplementation(input, init)
    })

    render(<App />)
    await user.click(screen.getByRole('button', { name: 'What is the latest checkout time?' }))
    expect(screen.getByRole('status')).toHaveTextContent('Searching hotel policies')
    expect(screen.queryByText('Ask your first question to retrieve a grounded answer.')).not.toBeInTheDocument()

    resolveQuery(new Response(JSON.stringify(checkoutPayload), {
      headers: { 'Content-Type': 'application/json' },
    }))
    expect(await screen.findByText('Standard checkout is 11:00.')).toBeInTheDocument()
  })

  it('announces retrieval outages as actionable errors', async () => {
    window.history.pushState({}, '', '/')
    const user = userEvent.setup()
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input)
        if (url.includes('/health')) {
          return new Response(
            JSON.stringify({
              status: 'degraded',
              tracing: 'local',
              services: { api: 'ok', mcp: 'degraded', sop_index: 'unavailable', tracing: 'local' },
            }),
            { headers: { 'Content-Type': 'application/json' } },
          )
        }
        if (url.endsWith('/sop')) {
          return new Response(JSON.stringify({ documents: [] }), {
            headers: { 'Content-Type': 'application/json' },
          })
        }
        if (url.includes('/assistant/query')) {
          return new Response(
            JSON.stringify({
              detail: {
                message: 'SOP retrieval is temporarily unavailable. Please retry.',
                request_id: 'req-outage',
              },
            }),
            { status: 503, headers: { 'Content-Type': 'application/json' } },
          )
        }
        return new Response('not found', { status: 404 })
      }),
    )

    render(<App />)
    await user.click(screen.getByRole('button', { name: 'What is the latest checkout time?' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'SOP retrieval is temporarily unavailable. Please retry. (Request ID: req-outage)',
    )
    expect(screen.getByText('Service unavailable')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
  })

  it('retries the failed question even if the draft has changed', async () => {
    window.history.pushState({}, '', '/')
    const user = userEvent.setup()
    const originalFetch = vi.mocked(fetch)
    const originalImplementation = originalFetch.getMockImplementation()!
    const questions: string[] = []
    originalFetch.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).includes('/assistant/query')) {
        questions.push(JSON.parse(String(init?.body)).query as string)
        if (questions.length === 1) {
          return new Response(JSON.stringify({ detail: 'Please retry.' }), {
            status: 503,
            headers: { 'Content-Type': 'application/json' },
          })
        }
        return new Response(JSON.stringify(checkoutPayload), {
          headers: { 'Content-Type': 'application/json' },
        })
      }
      return originalImplementation(input, init)
    })

    render(<App />)
    await user.click(screen.getByRole('button', { name: 'What is the latest checkout time?' }))
    await screen.findByRole('alert')
    await user.clear(screen.getByLabelText(/front desk query/i))
    await user.type(screen.getByLabelText(/front desk query/i), 'A different question')
    await user.click(screen.getByRole('button', { name: 'Try again' }))

    expect(await screen.findByText('Standard checkout is 11:00.')).toBeInTheDocument()
    expect(questions).toEqual(['What is the latest checkout time?', 'What is the latest checkout time?'])
  })

  it('does not display an older SOP response after switching documents', async () => {
    window.history.pushState({}, '', '/')
    const user = userEvent.setup()
    let resolveLate!: (response: Response) => void
    let resolveUpgrade!: (response: Response) => void

    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        const url = String(input)
        if (url.includes('/health')) {
          return Promise.resolve(
            new Response(
              JSON.stringify({
                status: 'ok',
                tracing: 'local',
                services: { api: 'ok', mcp: 'ok', sop_index: 'ready', tracing: 'local' },
              }),
              { headers: { 'Content-Type': 'application/json' } },
            ),
          )
        }
        if (url.endsWith('/sop')) {
          return Promise.resolve(
            new Response(
              JSON.stringify({
                documents: [
                  {
                    document: 'late_checkout_policy.md',
                    title: 'Late Checkout Policy',
                    summary: 'Late checkout summary.',
                    resource: 'sop://late_checkout_policy',
                  },
                  {
                    document: 'room_upgrade_policy.md',
                    title: 'Room Upgrade Policy',
                    summary: 'Room upgrade summary.',
                    resource: 'sop://room_upgrade_policy',
                  },
                ],
              }),
              { headers: { 'Content-Type': 'application/json' } },
            ),
          )
        }
        if (url.includes('late_checkout_policy.md')) {
          return new Promise<Response>((resolve) => {
            resolveLate = resolve
          })
        }
        if (url.includes('room_upgrade_policy.md')) {
          return new Promise<Response>((resolve) => {
            resolveUpgrade = resolve
          })
        }
        return Promise.resolve(new Response('not found', { status: 404 }))
      }),
    )

    render(<App />)
    await user.click(screen.getByRole('button', { name: 'SOP Manual' }))
    const viewButtons = await screen.findAllByRole('button', { name: /view full policy/i })
    await user.click(viewButtons[0])
    await user.click(viewButtons[1])

    resolveUpgrade(
      new Response(
        JSON.stringify({ document: 'room_upgrade_policy.md', content: 'Current room upgrade policy.' }),
        { headers: { 'Content-Type': 'application/json' } },
      ),
    )
    expect(await screen.findByText('Current room upgrade policy.')).toBeInTheDocument()

    resolveLate(
      new Response(
        JSON.stringify({ document: 'late_checkout_policy.md', content: 'Stale late checkout policy.' }),
        { headers: { 'Content-Type': 'application/json' } },
      ),
    )
    expect(screen.queryByText('Stale late checkout policy.')).not.toBeInTheDocument()
    expect(screen.getByText('Current room upgrade policy.')).toBeInTheDocument()
  })
})
