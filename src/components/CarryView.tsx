import { useEffect, useState } from 'react'
import { VAPID_PUBLIC_KEY, thisPhoneEndpoint } from '../lib/push.ts'
import { useHousehold } from '../state/HouseholdContext.tsx'
import type { CalendarFeed, NotifyPrefs } from '../types.ts'
import { PersonChips } from './bits.tsx'

export function CarryView({ onBack }: { onBack: () => void }) {
  const api = useHousehold()
  const data = api.data
  const [personId, setPersonId] = useState<string | null>(null)
  const [endpoint, setEndpoint] = useState<string | null>(null)
  const [copied, setCopied] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    void thisPhoneEndpoint().then(setEndpoint)
  }, [data?.pushDevices])
  if (!data) return null
  const people = [...data.people].sort((a, b) => a.sortOrder - b.sortOrder)
  const device = data.pushDevices.find((item) => item.endpoint === endpoint)
  const chosen = personId && people.some((person) => person.id === personId) ? personId : device?.personId ?? people[0]?.id ?? null
  const person = people.find((item) => item.id === chosen)
  const feeds = data.calendarFeeds.filter((feed) => !feed.revokedAt)
  return (
    <div className="stack">
      <button className="text-btn" type="button" onClick={onBack}>Back</button>
      <h2>Take it with you</h2>
      <p className="hint">Notifications tap you on the wrist. The calendar link drops the week into Google Calendar or the Samsung calendar.</p>

      <section className="card stack">
        <h3>Notifications</h3>
        {!VAPID_PUBLIC_KEY && <p>This site does not have a VAPID public key yet, so this phone cannot subscribe. Add the key on Netlify, then rebuild. The README lists the names.</p>}
        <p className="kicker">This phone is for</p>
        <PersonChips people={people} value={chosen} onChange={setPersonId} />
        {device && <p className="meta">Signed up as {people.find((item) => item.id === device.personId)?.name ?? 'someone'}.</p>}
        <button className="btn" type="button" disabled={!chosen || busy || !VAPID_PUBLIC_KEY} onClick={() => {
          if (!chosen) return
          setBusy(true)
          void api.enablePush(chosen).finally(() => {
            setBusy(false)
            void thisPhoneEndpoint().then(setEndpoint)
          })
        }}>{busy ? 'Asking the browser…' : device ? 'Keep notifications on' : 'Turn on notifications'}</button>
        {device && <button className="text-btn" type="button" onClick={() => { void api.disablePush().then(() => setEndpoint(null)) }}>Turn off on this phone</button>}
        {person && <NotifyToggles personName={person.name} notify={person.notify} onChange={(notify) => api.saveNotifyPrefs(person.id, notify)} />}
        <p className="hint">A reminder pings when it is due. Morning notes and conflicts, new notes from House Pip, and a chore newly assigned to this person do too. Each kind can be switched off.</p>
      </section>

      <section className="card stack">
        <h3>Add to my calendar</h3>
        <p>The link is private. Anyone with it can see the plans it includes, so revoke it if it gets passed around. Google Calendar: Other calendars, then From URL. Samsung Calendar: menu, Settings, Add calendar, Subscribe to calendar.</p>
        <div className="row-actions">
          <button className="btn secondary" type="button" onClick={() => api.createCalendarFeed(null)}>Household link</button>
          {chosen && <button className="btn secondary" type="button" onClick={() => api.createCalendarFeed(chosen)}>{person?.name}'s link</button>}
        </div>
        {feeds.length === 0 && <p className="quiet">No link yet. A household link includes every plan. A person's link keeps their events, their chores, and the dinners they cook.</p>}
        {feeds.map((feed) => (
          <FeedCard key={feed.id} feed={feed} label={feed.personId ? people.find((item) => item.id === feed.personId)?.name ?? 'Someone' : 'Everyone'} copied={copied === feed.id} onCopy={() => {
            const url = calendarUrl(feed.token)
            void navigator.clipboard?.writeText(url).then(() => setCopied(feed.id)).catch(() => setCopied(''))
          }} />
        ))}
        <p className="hint">The link is served by the site, so it starts working after family sync and the Netlify service role key are both in place. Calendars refresh it on their own. Two-way editing stays in Hearth.</p>
      </section>
    </div>
  )
}

function NotifyToggles({ personName, notify, onChange }: { personName: string; notify: NotifyPrefs; onChange: (notify: NotifyPrefs) => void }) {
  const rows: { key: keyof NotifyPrefs; label: string }[] = [
    { key: 'reminders', label: 'Reminders when due' },
    { key: 'notes', label: 'Morning notes and conflicts' },
    { key: 'inbox', label: 'House Pip replies' },
    { key: 'chores', label: 'Chores assigned to them' },
  ]
  return (
    <div className="stack">
      <p className="kicker">What {personName} hears</p>
      {rows.map((row) => (
        <label key={row.key} className="checkline">
          <input type="checkbox" checked={notify[row.key]} onChange={(event) => onChange({ ...notify, [row.key]: event.target.checked })} />
          {row.label}
        </label>
      ))}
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
        <input type="checkbox" checked={feed.includeEvents} onChange={(event) => api.updateCalendarFeed(feed.id, { includeEvents: event.target.checked, includeChores: feed.includeChores, includeMeals: feed.includeMeals })} />
        Plans
      </label>
      <label className="checkline">
        <input type="checkbox" checked={feed.includeChores} onChange={(event) => api.updateCalendarFeed(feed.id, { includeEvents: feed.includeEvents, includeChores: event.target.checked, includeMeals: feed.includeMeals })} />
        Chores
      </label>
      <label className="checkline">
        <input type="checkbox" checked={feed.includeMeals} onChange={(event) => api.updateCalendarFeed(feed.id, { includeEvents: feed.includeEvents, includeChores: feed.includeChores, includeMeals: event.target.checked })} />
        Dinners
      </label>
    </article>
  )
}

export function calendarUrl(token: string): string {
  return `${window.location.origin}/.netlify/functions/calendar?token=${encodeURIComponent(token)}`
}
