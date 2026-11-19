import { describe, it, expect } from 'vitest'
import { renderToString } from 'react-dom/server'
import { TabBar } from './TabBar.tsx'

describe('TabBar', () => {
  it('renders the 5 Hearth tabs', () => {
    const html = renderToString(
      <TabBar
        tab="today"
        badge={0}
        onChange={() => {}}
      />
    )
    expect(html).toContain('Today')
    expect(html).toContain('Chores')
    expect(html).toContain('Meals')
    expect(html).toContain('Week')
    expect(html).toContain('Us')
    expect(html).not.toContain('Town')
  })

  it('shows badge count on the Us tab', () => {
    const html = renderToString(
      <TabBar
        tab="today"
        badge={3}
        onChange={() => {}}
      />
    )
    expect(html).toContain('<em>3</em>')
  })
})
