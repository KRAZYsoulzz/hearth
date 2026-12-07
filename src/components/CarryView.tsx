import { useState } from 'react'
import { Capacitor } from '@capacitor/core'
import { useHousehold } from '../state/HouseholdContext.tsx'
import type { CalendarFeed } from '../types.ts'
import { ChevronIcon, Empty, PersonChips } from './bits.tsx'

const PUBLIC_SITE_ORIGIN = 'https://hilltophearth.netlify.app'

export function CarryView({ onBack, onOpenOptions }: { onBack: () => void; onOpenOptions?: () => void }) {
  const api = useHousehold()
  const data = api.data
  const [personId, setPersonId] = useState<string | null>(null)
  const [copied, setCopied] = useState('')
  if (!data) return null
  const people = [...data.people].sort((a, b) => a.sortOrder - b.sortOrder)
  const chosen = personId && people.some((person) => person.id === personId) ? personId : people[0]?.id ?? null
  const person = people.find((item) => item.id === chosen)
  const feeds = data.calendarFeeds.filter((feed) => !feed.revokedAt)
  return (
    <div className="stack">
      <div className="section-row">
        <button className="chore-inline-btn" type="button" onClick={onBack} style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', paddingLeft: 0 }}>
          <ChevronIcon dir="left" size={16} />
          <span>Back</span>
        </button>
      </div>
      <h2>Calendar Links</h2>

      <section className="card stack">
        <h3>Subscribe in Google or Apple Calendar</h3>
        {people.length > 0 && (
          <div className="stack" style={{ gap: '6px' }}>
            <span className="kicker">Person</span>
            <PersonChips people={people} value={chosen} onChange={setPersonId} />
          </div>
        )}
        <div className="row-actions">
          <button className="btn secondary" type="button" onClick={() => api.createCalendarFeed(null)}>Household link</button>
          {chosen && <button className="btn secondary" type="button" onClick={() => api.createCalendarFeed(chosen)}>{person?.name}&apos;s link</button>}
        </div>
        {feeds.length === 0 && <Empty title="No calendar links yet" />}
        {feeds.map((feed) => (
          <FeedCard key={feed.id} feed={feed} label={feed.personId ? people.find((item) => item.id === feed.personId)?.name ?? 'Someone' : 'Everyone'} copied={copied === feed.id} onCopy={() => {
            const url = calendarUrl(feed.token)
            void navigator.clipboard?.writeText(url).then(() => setCopied(feed.id)).catch(() => setCopied(''))
          }} />
        ))}
      </section>

      {onOpenOptions && (
        <section className="card">
          <div className="section-row">
            <strong>Phone calendar sync</strong>
            <button className="btn secondary btn-sm" type="button" onClick={onOpenOptions}>
              Settings
            </button>
          </div>
        </section>
      )}
    </div>
  )
}

function FeedCard({ feed, label, copied, onCopy }: { feed: CalendarFeed; label: string; copied: boolean; onCopy: () => void }) {
  const api = useHousehold()
  const url = calendarUrl(feed.token)
  return (
    <article className="recipe-card stack">
      <div className="section-row">
        <h3>{label}</h3>
        <button className="dinner-action-btn is-muted" type="button" onClick={() => api.revokeCalendarFeed(feed.id)}>Revoke</button>
      </div>
      <div className="composer-row">
        <input readOnly value={url} aria-label={`${label} calendar link`} onFocus={(event) => event.currentTarget.select()} />
        <button className="btn btn-sm" type="button" onClick={onCopy}>{copied ? 'Copied' : 'Copy'}</button>
      </div>
      <div style={{ display: 'flex', gap: '16px', flexWrap: 'wrap' }}>
        <label className="checkline">
          <input type="checkbox" checked={feed.includeEvents} onChange={(event) => api.updateCalendarFeed(feed.id, { includeEvents: event.target.checked, includeChores: feed.includeChores, includeMeals: false })} />
          Plans
        </label>
        <label className="checkline">
          <input type="checkbox" checked={feed.includeChores} onChange={(event) => api.updateCalendarFeed(feed.id, { includeEvents: feed.includeEvents, includeChores: event.target.checked, includeMeals: false })} />
          Chores
        </label>
      </div>
    </article>
  )
}

export function calendarUrl(token: string): string {
  const origin =
    Capacitor.isNativePlatform() ||
    typeof window === 'undefined' ||
    /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(window.location.origin)
      ? PUBLIC_SITE_ORIGIN
      : window.location.origin
  return `${origin}/.netlify/functions/calendar?token=${encodeURIComponent(token)}`
}
