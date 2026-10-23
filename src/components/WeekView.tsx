import { useCallback, useEffect, useState } from 'react'
import { addDays, formatClock, formatDayHeading, formatMonthDay, WEEKDAY_NAMES, weekdayIndex } from '../dates.ts'
import { fetchOtherHouseholds } from '../lib/supabase.ts'
import { eventsOnDate, formatSpan, unscheduledEvents } from '../schedule.ts'
import { useHousehold } from '../state/HouseholdContext.tsx'
import type { CalendarEvent, EventSource, ShareScope } from '../types.ts'
import { Empty, PersonChips, Sheet } from './bits.tsx'
import { PersonMark } from './Face.tsx'
import { WeekBar, type DayMark } from './WeekBar.tsx'

export function WeekView({ weekStart, selected, today, onSelect, onShift, onToday, onOpenCarry }: { weekStart: string; selected: string; today: string; onSelect: (iso: string) => void; onShift: (dir: -1 | 1) => void; onToday: () => void; onOpenCarry: () => void }) {
  const api = useHousehold()
  const data = api.data
  const [draft, setDraft] = useState<Draft | null>(null)
  const [filterPersonId, setFilterPersonId] = useState<string | null>(null)
  const closeDraft = useCallback(() => setDraft(null), [])
  if (!data) return null
  const people = [...data.people].sort((a, b) => a.sortOrder - b.sortOrder)
  const activePerson = filterPersonId ? people.find((p) => p.id === filterPersonId) ?? null : null

  const days = Array.from({ length: 8 }, (_, index) => addDays(weekStart, index))
  const filteredEventsAll = filterPersonId
    ? data.events.filter((e) => !e.personId || e.personId === filterPersonId)
    : data.events

  const marks: Record<string, DayMark> = {}
  for (const day of days) {
    const count = eventsOnDate(filteredEventsAll, day).length
    marks[day] = { count, done: false }
  }
  const events = eventsOnDate(filteredEventsAll, selected)
  const dinners = data.meals.filter((meal) => meal.date === selected && (!filterPersonId || meal.cookIds.length === 0 || meal.cookIds.includes(filterPersonId)))
  const waiting = unscheduledEvents(filteredEventsAll)
  return (
    <div className="stack">
      {people.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <ul className="legend" style={{ padding: '0 0 2px', margin: 0 }}>
            {people.map((person) => {
              const selectedPerson = filterPersonId === person.id
              return (
                <li key={person.id}>
                  <button
                    type="button"
                    onClick={() => setFilterPersonId(selectedPerson ? null : person.id)}
                    aria-pressed={selectedPerson}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                      padding: '4px 10px 4px 5px',
                      borderRadius: '999px',
                      border: selectedPerson ? `2px solid ${person.color}` : '1px solid transparent',
                      background: selectedPerson ? '#fff6df' : 'transparent',
                      fontWeight: selectedPerson ? 800 : 600,
                      cursor: 'pointer',
                    }}
                  >
                    <PersonMark person={person} size={34} bob={selectedPerson} />
                    <span>{person.name}</span>
                  </button>
                </li>
              )
            })}
          </ul>
          {activePerson && (
            <div className="section-row" style={{ padding: '2px 4px' }}>
              <span className="meta">
                Showing <strong>{activePerson.name}&apos;s</strong> plans &amp; dinners
              </span>
              <button className="text-btn" type="button" onClick={() => setFilterPersonId(null)}>
                Show everyone
              </button>
            </div>
          )}
        </div>
      )}
      <WeekBar start={weekStart} selected={selected} today={today} marks={marks} onSelect={onSelect} onShift={onShift} onToday={onToday} />
      {waiting.map((event) => {
        const person = data.people.find((item) => item.id === event.personId)
        return (
          <button key={event.id} className="banner" type="button" onClick={() => setDraft(fromEvent(event, selected))}>
            <strong>{person ? `${person.name}'s ${event.title.toLowerCase()}` : event.title} is not on the calendar yet.</strong>
            <span>{formatSpan(event)}</span>
          </button>
        )
      })}
      <div className="section-row">
        <h2>{formatDayHeading(selected)}</h2>
        <button className="text-btn" type="button" onClick={() => setDraft(blank(selected))}>Add</button>
      </div>
      {dinners.map((meal) => {
        const when = formatClock(meal.dinnerTime)
        return (
          <p key={meal.id} className="dinner-pill">
            <DinnerMark />
            <span className="dinner-pill-copy">
              <span className="dinner-pill-kicker">{when ? `Dinner at ${when}` : 'Dinner'}</span>
              <strong>{meal.title}</strong>
            </span>
          </p>
        )
      })}
      {events.length === 0 && <Empty title="A clear day" body="Nothing repeating lands here. Add a plan if the day needs one." />}
      <ul className="events">
        {events.map((event) => {
          const person = data.people.find((item) => item.id === event.personId)
          return (
            <li key={event.id} className="event-block">
              <button className="event-open" type="button" onClick={() => setDraft(fromEvent(event, selected))}>
                <PersonMark person={person} size={34} />
                <div>
                  <strong>{event.title}</strong>
                  <span>
                    {formatSpan(event)} · {person?.name ?? 'Everyone'}
                    {event.shareScope === 'global' && ' · 🌐 Global'}
                    {event.shareScope === 'household' && (event.ownerHouseholdName ? ` · 👥 From ${event.ownerHouseholdName}` : ' · 👥 Shared')}
                  </span>
                </div>
              </button>
            </li>
          )
        })}
      </ul>
      <p className="hint">Picked days repeat every week. Set an end when the series stops. All-day plans can cover several dates.</p>
      <button className="btn secondary" type="button" onClick={onOpenCarry}>Add to my calendar</button>
      <Sheet open={Boolean(draft)} title={draft?.ownerHouseholdId && draft.ownerHouseholdId !== data.household.id ? 'Shared plan' : draft?.id ? 'Edit plan' : 'Add a plan'} onClose={closeDraft}>
        {draft && <EventForm key={draft.id ?? `new-${selected}`} initial={draft} selected={selected} onClose={closeDraft} />}
      </Sheet>
    </div>
  )
}

export type Draft = {
  id?: string
  title: string
  personId: string | null
  startTime: string
  endTime: string
  leaveTime: string
  notes: string
  days: number[]
  justThisDate: boolean
  startDate: string
  allDay: boolean
  endDate: string
  exceptionDates: string[]
  shareScope: ShareScope
  sharedWithHouseholdId: string | null
  ownerHouseholdId?: string
  ownerHouseholdName?: string
  source?: EventSource
  externalId?: string | null
  externalCalendarId?: string | null
}

function DinnerMark() {
  return (
    <svg className="dinner-mark" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M6 10c0 4 2.2 6 6 6s6-2 6-6H6zM8 4v4M12 4v4M16 4v4M12 16v4" />
    </svg>
  )
}

export function blank(selected: string): Draft {
  return {
    title: '',
    personId: null,
    startTime: '09:00',
    endTime: '',
    leaveTime: '',
    notes: '',
    days: [weekdayIndex(selected)],
    justThisDate: false,
    startDate: selected,
    allDay: false,
    endDate: '',
    exceptionDates: [],
    shareScope: 'private',
    sharedWithHouseholdId: null,
  }
}

export function fromEvent(event: CalendarEvent, selected: string): Draft {
  return {
    id: event.id,
    title: event.title,
    personId: event.personId,
    startTime: event.startTime ?? '',
    endTime: event.endTime ?? '',
    leaveTime: event.leaveTime ?? '',
    notes: event.notes,
    days: event.daysOfWeek,
    justThisDate: Boolean(event.eventDate),
    startDate: event.eventDate ?? selected,
    allDay: event.allDay,
    endDate: event.endDate ?? '',
    exceptionDates: event.exceptionDates,
    shareScope: event.shareScope ?? 'private',
    sharedWithHouseholdId: event.sharedWithHouseholdId ?? null,
    ownerHouseholdId: event.ownerHouseholdId,
    ownerHouseholdName: event.ownerHouseholdName,
    source: event.source,
    externalId: event.externalId,
    externalCalendarId: event.externalCalendarId,
  }
}

export function EventForm({ initial, selected, onClose }: { initial: Draft; selected: string; onClose: () => void }) {
  const api = useHousehold()
  const people = api.data?.people ?? []
  const myHouseholdId = api.data?.household.id
  const [draft, setDraft] = useState<Draft>(initial)
  const [error, setError] = useState<string | null>(null)
  const [otherHouseholds, setOtherHouseholds] = useState<Array<{ id: string; name: string }>>([])

  const isSharedFromOther = Boolean(draft.ownerHouseholdId && myHouseholdId && draft.ownerHouseholdId !== myHouseholdId)

  useEffect(() => {
    if (myHouseholdId) {
      fetchOtherHouseholds(myHouseholdId).then(setOtherHouseholds).catch(() => {})
    }
  }, [myHouseholdId])

  return (
    <form className="stack" onSubmit={(event) => {
      event.preventDefault()
      if (isSharedFromOther) {
        onClose()
        return
      }
      const title = draft.title.trim()
      if (!title) {
        setError('Name the plan.')
        return
      }
      if (title.length > 80) {
        setError('Title must be 80 characters or fewer.')
        return
      }
      if (draft.justThisDate && draft.endDate && draft.endDate < (draft.startDate || selected)) {
        setError('The end date is before the start.')
        return
      }
      if (draft.shareScope === 'household' && !draft.sharedWithHouseholdId) {
        setError('Please select a family to share this plan with.')
        return
      }
      const err = api.saveEvent({
        id: draft.id,
        title,
        personId: draft.personId,
        startTime: draft.allDay ? null : draft.startTime || null,
        endTime: draft.allDay ? null : draft.endTime || null,
        leaveTime: draft.allDay ? null : draft.leaveTime || null,
        notes: draft.notes,
        daysOfWeek: draft.justThisDate ? [] : draft.days,
        eventDate: draft.justThisDate ? draft.startDate || selected : null,
        allDay: draft.allDay,
        endDate: draft.endDate || null,
        exceptionDates: draft.exceptionDates,
        shareScope: draft.shareScope,
        sharedWithHouseholdId: draft.shareScope === 'household' ? draft.sharedWithHouseholdId : null,
        source: draft.source,
        externalId: draft.externalId,
        externalCalendarId: draft.externalCalendarId,
      })
      if (err) {
        setError(err)
        return
      }
      onClose()
    }}>
      {isSharedFromOther && (
        <div className="banner alert">
          <div>
            <strong>Shared by {draft.ownerHouseholdName || 'another family'}</strong>
            <span>{draft.shareScope === 'global' ? '🌐 Global calendar plan' : '👥 Shared specifically with your hearth'}. Read-only.</span>
          </div>
        </div>
      )}
      <label>Title
        <input disabled={isSharedFromOther} value={draft.title} onChange={(event) => { setError(null); setDraft({ ...draft, title: event.target.value }) }} />
      </label>
      <p className="kicker">Who</p>
      <PersonChips people={people} value={draft.personId} onChange={(personId) => !isSharedFromOther && setDraft({ ...draft, personId })} allowClear emptyLabel="Everyone" />
      <label className="checkline">
        <input disabled={isSharedFromOther} type="checkbox" checked={draft.allDay} onChange={(event) => setDraft({ ...draft, allDay: event.target.checked })} />
        All day
      </label>
      {!draft.allDay && (
        <>
          <div className="split-fields">
            <label>Start
              <input disabled={isSharedFromOther} type="time" value={draft.startTime} onChange={(event) => setDraft({ ...draft, startTime: event.target.value })} />
            </label>
            <label>End
              <input disabled={isSharedFromOther} type="time" value={draft.endTime} onChange={(event) => setDraft({ ...draft, endTime: event.target.value })} />
            </label>
          </div>
          <label>Leave time
            <input disabled={isSharedFromOther} type="time" value={draft.leaveTime} onChange={(event) => setDraft({ ...draft, leaveTime: event.target.value })} />
          </label>
        </>
      )}
      <label>Notes
        <textarea disabled={isSharedFromOther} rows={2} value={draft.notes} onChange={(event) => setDraft({ ...draft, notes: event.target.value })} />
      </label>
      <label className="checkline">
        <input disabled={isSharedFromOther} type="checkbox" checked={draft.justThisDate} onChange={(event) => {
          if (isSharedFromOther) return
          const checked = event.target.checked
          setError(null)
          setDraft({
            ...draft,
            justThisDate: checked,
            startDate: checked ? draft.startDate || selected : draft.startDate,
            endDate: checked && draft.endDate && draft.endDate < (draft.startDate || selected) ? '' : draft.endDate,
          })
        }} />
        Just this date
      </label>
      {draft.justThisDate ? (
        <div className="split-fields">
          <label>Starts
            <input disabled={isSharedFromOther} type="date" value={draft.startDate} onChange={(event) => { setError(null); setDraft({ ...draft, startDate: event.target.value }) }} />
          </label>
          <label>Through
            <input disabled={isSharedFromOther} type="date" value={draft.endDate} min={draft.startDate || undefined} onChange={(event) => { setError(null); setDraft({ ...draft, endDate: event.target.value }) }} />
          </label>
        </div>
      ) : (
        <>
          <div className="days" aria-label="Repeat days">
            {WEEKDAY_NAMES.map((name, index) => (
              <button disabled={isSharedFromOther} key={name} type="button" className="day" aria-pressed={draft.days.includes(index)} onClick={() => {
                if (isSharedFromOther) return
                setError(null)
                const days = draft.days.includes(index) ? draft.days.filter((day) => day !== index) : [...draft.days, index]
                setDraft({ ...draft, days })
              }}>
                <span>{name.slice(0, 1)}</span>
              </button>
            ))}
          </div>
          <label>Repeats until
            <input disabled={isSharedFromOther} type="date" value={draft.endDate} onChange={(event) => { setError(null); setDraft({ ...draft, endDate: event.target.value }) }} />
          </label>
        </>
      )}
      {!isSharedFromOther && (
        <div className="stack" style={{ marginTop: '4px' }}>
          <p className="kicker">Calendar sharing</p>
          <div className="chips" role="group" aria-label="Calendar sharing">
            <button
              type="button"
              className="chip"
              aria-pressed={draft.shareScope === 'private'}
              onClick={() => {
                setError(null)
                setDraft({ ...draft, shareScope: 'private', sharedWithHouseholdId: null })
              }}
            >
              🔒 Our hearth only
            </button>
            <button
              type="button"
              className="chip"
              aria-pressed={draft.shareScope === 'global'}
              onClick={() => {
                setError(null)
                setDraft({ ...draft, shareScope: 'global', sharedWithHouseholdId: null })
              }}
            >
              🌐 Global (All families)
            </button>
            <button
              type="button"
              className="chip"
              aria-pressed={draft.shareScope === 'household'}
              onClick={() => {
                setError(null)
                const first = otherHouseholds[0]?.id ?? null
                setDraft({ ...draft, shareScope: 'household', sharedWithHouseholdId: draft.sharedWithHouseholdId || first })
              }}
            >
              👥 Specific family
            </button>
          </div>
          {draft.shareScope === 'household' && (
            <label>
              Share with family
              {otherHouseholds.length > 0 ? (
                <select
                  value={draft.sharedWithHouseholdId ?? ''}
                  onChange={(event) => {
                    setError(null)
                    setDraft({ ...draft, sharedWithHouseholdId: event.target.value || null })
                  }}
                >
                  <option value="" disabled>Select a family hearth...</option>
                  {otherHouseholds.map((household) => (
                    <option key={household.id} value={household.id}>{household.name}</option>
                  ))}
                </select>
              ) : (
                <p className="hint">No other family hearths found in your Supabase project yet.</p>
              )}
            </label>
          )}
        </div>
      )}
      {draft.exceptionDates.length > 0 && !isSharedFromOther && (
        <div className="stack">
          <p className="kicker">Skipped days</p>
          <div className="chips">
            {draft.exceptionDates.map((date) => (
              <button key={date} type="button" className="chip" onClick={() => {
                if (draft.id) api.restoreEventDate(draft.id, date)
                setDraft({ ...draft, exceptionDates: draft.exceptionDates.filter((item) => item !== date) })
              }}>
                {formatMonthDay(date)} · undo
              </button>
            ))}
          </div>
        </div>
      )}
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="row-actions">
        {isSharedFromOther ? (
          <button className="btn" type="button" onClick={onClose}>Close</button>
        ) : (
          <>
            <button className="btn" type="submit">Save</button>
            {draft.id && (
              <button
                className="btn danger"
                type="button"
                onClick={async () => {
                  setError(null)
                  const isDeviceEvent = draft.source === 'device' || Boolean(draft.externalId)
                  if (isDeviceEvent) {
                    const confirmed = window.confirm("Remove from Hearth? It stays on your phone calendar and won't sync back.")
                    if (!confirmed) return
                  }
                  const res = await api.deleteEventRemote(draft.id!)
                  if (!res.ok) {
                    setError(res.error || 'Failed to remove plan.')
                    return
                  }
                  onClose()
                }}
              >
                Remove
              </button>
            )}
          </>
        )}
      </div>
    </form>
  )
}
