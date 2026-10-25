import { describe, it, expect, vi } from 'vitest'

vi.mock('../components/bits.tsx', () => ({
  Sheet: ({ children, open, title }: any) =>
    open ? <div data-testid="sheet" aria-label={title}>{children}</div> : null,
}))

import { renderToString } from 'react-dom/server'
import { PipTownSheet } from './PipTownSheet.tsx'
import type { PipBot } from './types.ts'

describe('PipTownSheet reply option', () => {
  const normalBot: PipBot = {
    id: 'code_pip',
    name: 'Code Pip',
    place: 'workshop',
    activity: 'Refactoring tests',
    status: 'All green on test run 42',
    needsGage: false,
    ask: null,
    overnight: false,
  }

  const askBot: PipBot = {
    id: 'chef_pip',
    name: 'Chef Pip',
    place: 'kitchen',
    activity: 'Prepping dinner',
    status: 'Waiting on menu decision',
    needsGage: true,
    ask: 'Should we make lasagna or tacos?',
    overnight: false,
  }

  it('renders Reply option under Current Status for a standard bot', () => {
    const html = renderToString(
      <PipTownSheet
        bot={normalBot}
        open={true}
        onClose={() => {}}
      />
    )

    expect(html).toContain('Code Pip')
    expect(html).toContain('Current Status')
    expect(html).toContain('All green on test run 42')
    expect(html).toContain('Reply')
    expect(html).not.toContain('Mark Handled')
  })

  it('renders both Mark Handled and Reply in the needs-input box for a bot with an ask', () => {
    const html = renderToString(
      <PipTownSheet
        bot={askBot}
        open={true}
        onClose={() => {}}
      />
    )

    expect(html).toContain('Chef Pip')
    expect(html).toContain('Should we make lasagna or tacos?')
    expect(html).toContain('Mark Handled')
    expect(html).toContain('Reply')
    expect(html).toContain('Current Status')
  })
})
