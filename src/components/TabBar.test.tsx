import { describe, it, expect } from 'vitest'
import { renderToString } from 'react-dom/server'
import { TabBar } from './TabBar.tsx'
import { HILLTOP_HEARTH_ID } from '../piptown/timeAndGate.ts'

describe('TabBar tab placement and Hilltop guard', () => {
  it('renders standard 5 tabs for normal households', () => {
    const html = renderToString(
      <TabBar
        tab="today"
        badge={0}
        onChange={() => {}}
        householdId="other-household-id-123"
        showTown={false}
      />
    )
    expect(html).toContain('Today')
    expect(html).toContain('Chores')
    expect(html).toContain('Meals')
    expect(html).toContain('Week')
    expect(html).toContain('Us')
    expect(html).not.toContain('Town')
  })

  it('renders 6th tab "Town" for Hilltop Hearth household', () => {
    const html = renderToString(
      <TabBar
        tab="today"
        badge={0}
        onChange={() => {}}
        householdId={HILLTOP_HEARTH_ID}
      />
    )
    expect(html).toContain('Today')
    expect(html).toContain('Chores')
    expect(html).toContain('Meals')
    expect(html).toContain('Week')
    expect(html).toContain('Us')
    expect(html).toContain('Town')
  })

  it('renders 6th tab "Town" when showTown is true for another household with town data', () => {
    const html = renderToString(
      <TabBar
        tab="today"
        badge={0}
        onChange={() => {}}
        householdId="custom-household-with-town"
        showTown={true}
      />
    )
    expect(html).toContain('Town')
  })

  it('hides Town tab when showTown is explicitly false', () => {
    const html = renderToString(
      <TabBar
        tab="today"
        badge={0}
        onChange={() => {}}
        showTown={false}
      />
    )
    expect(html).not.toContain('Town')
  })
})
