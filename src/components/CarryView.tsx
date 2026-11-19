import { useState } from 'react'
import { Capacitor } from '@capacitor/core'
import { useHousehold } from '../state/HouseholdContext.tsx'
import type { CalendarFeed } from '../types.ts'
import { PersonChips } from './bits.tsx'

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
      <button className="text-btn" type="button" onClick={onBack}>Back</button>
      <h2>Add to my calendar</h2>
      <p className="hint">Subscribe to a private calendar link in Google Calendar or Samsung Calendar to see Hearth plans alongside your schedule.</p>

      <section className="card stack">
        <h3>Calendar subscription links</h3>
        <p>The link is private. Anyone with it can see the plans it includes, so revoke it if it gets passed around. Google Calendar: Other calendars → From URL. Samsung Calendar: Menu → Settings → Add calendar → Subscribe to calendar.</p>
        {people.length > 0 && (
          <>
            <p className="kicker">Create a personal link for</p>
            <PersonChips people={people} value={chosen} onChange={setPersonId} />
          </>
        )}
        <div className="row-actions">
          <button className="btn secondary" type="button" onClick={() => api.createCalendarFeed(null)}>Household link</button>
          {chosen && <button className="btn secondary" type="button" onClick={() => api.createCalendarFeed(chosen)}>{person?.name}&apos;s link</button>}
        </div>
        {feeds.length === 0 && <p className="quiet">No link yet. A household link includes every plan. A person&apos;s link keeps their events and chores.</p>}
        {feeds.map((feed) => (
          <FeedCard key={feed.id} feed={feed} label={feed.personId ? people.find((item) => item.id === feed.personId)?.name ?? 'Someone' : 'Everyone'} copied={copied === feed.id} onCopy={() => {
            const url = calendarUrl(feed.token)
            void navigator.clipboard?.writeText(url).then(() => setCopied(feed.id)).catch(() => setCopied(''))
          }} />
        ))}
        <p className="hint">External calendars refresh subscription feeds automatically. Dinners stay in Hearth only.</p>
      </section>

      {onOpenOptions && (
        <section className="card stack">
          <div className="section-row">
            <div>
              <h3 style={{ margin: 0 }}>Notifications &amp; phone calendar sync</h3>
              <p className="meta" style={{ margin: '2px 0 0' }}>Manage push alerts and two-way Android calendar import in Settings.</p>
            </div>
            <button className="btn secondary" type="button" onClick={onOpenOptions}>
              Open Settings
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
      <h3>{label}</h3>
      <input readOnly value={url} aria-label={`${label} calendar link`} onFocus={(event) => event.currentTarget.select()} />
      <div className="row-actions">
        <button className="btn" type="button" onClick={onCopy}>{copied ? 'Copied' : 'Copy link'}</button>
        <button className="text-btn" type="button" onClick={() => api.revokeCalendarFeed(feed.id)}>Revoke</button>
      </div>
      <label className="checkline">
        <input type="checkbox" checked={feed.includeEvents} onChange={(event) => api.updateCalendarFeed(feed.id, { includeEvents: event.target.checked, includeChores: feed.includeChores, includeMeals: false })} />
        Plans
      </label>
      <label className="checkline">
        <input type="checkbox" checked={feed.includeChores} onChange={(event) => api.updateCalendarFeed(feed.id, { includeEvents: feed.includeEvents, includeChores: event.target.checked, includeMeals: false })} />
        Chores
      </label>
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
