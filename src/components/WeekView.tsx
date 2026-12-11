import { useCallback, useEffect, useRef, useState } from 'react'
import { addDays, formatClock, formatDayHeading, formatMonthDay, WEEKDAY_NAMES, WEEKDAY_SHORT, weekdayIndex } from '../dates.ts'
import { fetchOtherHouseholds } from '../lib/supabase.ts'
import { getPersonSyncPref } from '../lib/storage.ts'
import { eventsOnDate, formatSpan, isDatedWeekly, unscheduledEvents } from '../schedule.ts'
import { filterHiddenEvents } from '../lib/hiddenEvents.ts'
import { useHousehold } from '../state/HouseholdContext.tsx'
import type { CalendarEvent, EventSource, Meal, ShareScope } from '../types.ts'
import { ChevronIcon, Empty, FamilySharePicker, PersonChips, PersonFilterBar, Sheet } from './bits.tsx'
import { HearthGlassLens } from './HearthGlass.tsx'
import { PersonMark } from './Face.tsx'
import { MonthGrid } from './MonthGrid.tsx'
import { RecipeSheet } from './RecipeCard.tsx'
import { WeekBar, type DayMark } from './WeekBar.tsx'

export function WeekView({ weekStart, selected, today, onSelect, onShift, onToday, onOpenCarry, onOpenMeals }: { weekStart: string; selected: string; today: string; onSelect: (iso: string) => void; onShift: (dir: -1 | 1) => void; onToday: () => void; onOpenCarry: () => void; onOpenMeals?: () => void }) {
  const api = useHousehold()
  const data = api.data
  const [draft, setDraft] = useState<Draft | null>(null)
  const [recipeMeal, setRecipeMeal] = useState<Meal | null>(null)
  const [rawFilterPersonId, setRawFilterPersonId] = useState<string | null>(() => {
    try {
      return typeof localStorage !== 'undefined' ? localStorage.getItem('hearth.personFilter') || null : null
    } catch {
      return null
    }
  })
  const [viewMode, setViewMode] = useState<'week' | 'month'>('week')
  const closeDraft = useCallback(() => setDraft(null), [])
  const setFilterPersonId = (id: string | null) => {
    setRawFilterPersonId(id)
    try {
      if (typeof localStorage !== 'undefined') {
        if (id) localStorage.setItem('hearth.personFilter', id)
        else localStorage.removeItem('hearth.personFilter')
      }
    } catch {
      // ignore
    }
  }
  if (!data) return null
  const people = [...data.people].sort((a, b) => a.sortOrder - b.sortOrder)
  const activePerson = rawFilterPersonId ? people.find((p) => p.id === rawFilterPersonId) ?? null : null
  const filterPersonId = activePerson?.id ?? null

  const days = Array.from({ length: 7 }, (_, index) => addDays(weekStart, index))
  const filteredEventsAll = filterHiddenEvents(
    filterPersonId
      ? data.events.filter((e) => !e.personId || e.personId === filterPersonId)
      : data.events
  )

  const marks: Record<string, DayMark> = {}
  for (const day of days) {
    const count = eventsOnDate(filteredEventsAll, day).length
    marks[day] = { count, done: false }
  }
  const events = eventsOnDate(filteredEventsAll, selected)
  const dinners = data.meals.filter((meal) => meal.date === selected && (!filterPersonId || meal.cookIds.length === 0 || meal.cookIds.includes(filterPersonId)))
  const waiting = unscheduledEvents(filteredEventsAll)
  return (
    <div className="stack week-root">
      <div className="desk-week-toolbar">
        <PersonFilterBar
          people={people}
          value={filterPersonId}
          onChange={setFilterPersonId}
          subtitle="plans & dinners"
        />
        <div className="week-view-toggle">
          <div className="seg seg-2" role="radiogroup" data-glass-host aria-label="Calendar view format">
            <HearthGlassLens value={viewMode} />
            <button
              type="button"
              role="radio"
              aria-checked={viewMode === 'week'}
              aria-pressed={viewMode === 'week'}
              onClick={() => setViewMode('week')}
            >
              {viewMode === 'week' && <span data-glass-highlight className="glass-lens-pill" aria-hidden="true" />}
              <span className="glass-lens-label">Week</span>
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={viewMode === 'month'}
              aria-pressed={viewMode === 'month'}
              onClick={() => setViewMode('month')}
            >
              {viewMode === 'month' && <span data-glass-highlight className="glass-lens-pill" aria-hidden="true" />}
              <span className="glass-lens-label">Month</span>
            </button>
          </div>
        </div>
      </div>

      <div className="desk-week-grid">
        <div className="desk-week-calendar stack">
          {viewMode === 'week' ? (
            <>
              <WeekBar start={weekStart} selected={selected} today={today} marks={marks} onSelect={onSelect} onShift={onShift} onToday={onToday} />
              <div className="desk-week-board card" aria-label="Week at a glance">
                {days.map((dayIso) => {
                  const dayEvents = eventsOnDate(filteredEventsAll, dayIso)
                  const dayDinner = data.meals.find((m) => m.date === dayIso && (!filterPersonId || m.cookIds.length === 0 || m.cookIds.includes(filterPersonId)))
                  const isSel = dayIso === selected
                  const isTod = dayIso === today
                  return (
                    <button
                      key={dayIso}
                      type="button"
                      className={`desk-week-day-row${isSel ? ' is-selected' : ''}${isTod ? ' is-today' : ''}`}
                      onClick={() => onSelect(dayIso)}
                    >
                      <span className="desk-week-day-badge">
                        <small>{WEEKDAY_SHORT[weekdayIndex(dayIso)]}</small>
                        <strong>{Number(dayIso.slice(-2))}</strong>
                      </span>
                      <span className="desk-week-day-items">
                        {dayEvents.length === 0 && !dayDinner ? (
                          <span className="desk-week-day-empty">Open</span>
                        ) : (
                          <>
                            {dayEvents.slice(0, 3).map((ev) => {
                              const p = data.people.find((item) => item.id === ev.personId)
                              return (
                                <span
                                  key={ev.id}
                                  className="desk-week-ev-chip"
                                  style={{ borderLeftColor: p?.color ?? '#d9bfa8' }}
                                >
                                  {ev.startTime && <em>{formatClock(ev.startTime)}</em>}
                                  <span>{ev.title}</span>
                                </span>
                              )
                            })}
                            {dayEvents.length > 3 && (
                              <span className="desk-week-ev-more">+{dayEvents.length - 3} more</span>
                            )}
                            {dayDinner && (
                              <span className="desk-week-dinner-tag">🍽 {dayDinner.title}</span>
                            )}
                          </>
                        )}
                      </span>
                    </button>
                  )
                })}
              </div>
            </>
          ) : (
            <MonthGrid
              selected={selected}
              today={today}
              events={filteredEventsAll}
              meals={data.meals}
              people={data.people}
              onSelect={onSelect}
            />
          )}
          {waiting.map((event) => {
            const person = data.people.find((item) => item.id === event.personId)
            return (
              <button key={event.id} className="banner" type="button" onClick={() => setDraft(fromEvent(event, selected))}>
                <strong>{person ? `${person.name}'s ${event.title.toLowerCase()}` : event.title} is not on the calendar yet.</strong>
                <span>{formatSpan(event)}</span>
              </button>
            )
          })}
          <div className="week-links-foot">
            <button className="text-btn" type="button" onClick={onOpenCarry}>Calendar links ›</button>
          </div>
        </div>

        <div className="desk-week-agenda stack">
          <div className="section-row">
            <h2>{formatDayHeading(selected)}</h2>
            <button className="text-btn" type="button" onClick={() => setDraft(blank(selected))}>+ Add</button>
          </div>
          {dinners.map((meal) => {
            const when = formatClock(meal.dinnerTime)
            const recipe = meal.recipeId ? data.recipes.find((r) => r.id === meal.recipeId) ?? null : null
            return (
              <button
                key={meal.id}
                type="button"
                className="dinner-pill is-interactive"
                onClick={() => {
                  if (recipe) setRecipeMeal(meal)
                  else onOpenMeals?.()
                }}
              >
                <DinnerMark />
                <span className="dinner-pill-copy">
                  <span className="dinner-pill-kicker">
                    {when ? `Dinner at ${when}` : 'Dinner'}
                    {recipe ? ' · Recipe card' : ''}
                  </span>
                  <strong>{meal.title}</strong>
                </span>
                <span className="dinner-pill-chevron" aria-hidden="true">
                  <ChevronIcon size={16} />
                </span>
              </button>
            )
          })}
          {events.length === 0 && <Empty title="Nothing planned" />}
          <ul className="events">
            {events.map((event) => {
              const person = data.people.find((item) => item.id === event.personId)
              const isForeign = Boolean(
                (event.householdId && data.household.id && event.householdId !== data.household.id) ||
                (event.ownerHouseholdId && data.household.id && event.ownerHouseholdId !== data.household.id)
              )
              const fallbackPerson = !person && isForeign
                ? { id: event.personId ?? 'shared', name: event.personName || 'Family', avatar: 'flower' as const, color: '#e07a4c', sortOrder: 999, notify: { reminders: false, notes: false, inbox: false, chores: false } }
                : person
              const displayName = person?.name ?? event.personName ?? (isForeign ? 'Family' : 'Everyone')
              return (
                <li key={event.id} className="event-block">
                  <button
                    className="event-open"
                    type="button"
                    style={{ borderLeftColor: fallbackPerson?.color ?? '#d9bfa8' }}
                    onClick={() => setDraft(fromEvent(event, selected))}
                  >
                    <PersonMark person={fallbackPerson} size={34} />
                    <div className="event-copy">
                      <strong>{event.title}</strong>
                      <span className="event-meta">
                        {formatSpan(event)} · {displayName}
                        {event.shareScope === 'global' && ' · 🌐'}
                        {(event.shareScope === 'household' || event.shareScope === 'multi') && ' · 👥'}
                      </span>
                    </div>
                    <span className="event-chevron" aria-hidden="true">
                      <ChevronIcon size={16} />
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        </div>
      </div>
      <Sheet open={Boolean(draft)} title={draft && ((draft.householdId && draft.householdId !== data.household.id) || (draft.ownerHouseholdId && draft.ownerHouseholdId !== data.household.id)) ? 'Shared plan' : (!draft?.isNew && draft?.id) ? 'Edit plan' : 'Add a plan'} onClose={closeDraft}>
        {draft && <EventForm key={draft.id ?? `new-${selected}`} initial={draft} selected={selected} onClose={closeDraft} />}
      </Sheet>
      {recipeMeal && (
        <RecipeSheet
          meal={recipeMeal}
          recipe={data.recipes.find((item) => item.id === recipeMeal.recipeId) ?? null}
          onClose={() => setRecipeMeal(null)}
        />
      )}
    </div>
  )
}

export type Draft = {
  id?: string
  isNew?: boolean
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
  sharedWithHouseholdIds?: string[]
  householdId?: string
  ownerHouseholdId?: string
  ownerHouseholdName?: string
  personName?: string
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
    id: crypto.randomUUID(),
    isNew: true,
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
    sharedWithHouseholdIds: [],
  }
}

export function fromEvent(event: CalendarEvent, selected: string): Draft {
  const shareScope = event.shareScope === 'global' ? 'multi' : (event.shareScope ?? 'private')
  return {
    id: event.id,
    isNew: false,
    title: event.title,
    personId: event.personId,
    startTime: event.startTime ?? '',
    endTime: event.endTime ?? '',
    leaveTime: event.leaveTime ?? '',
    notes: event.notes,
    days: event.daysOfWeek,
    // A dated weekly plan (start date + weekdays) edits as a repeating plan, not a date range,
    // so saving it doesn't turn "Fridays" into "every day until 2028".
    justThisDate: Boolean(event.eventDate) && !isDatedWeekly(event),
    startDate: event.eventDate ?? selected,
    allDay: event.allDay,
    endDate: event.endDate ?? '',
    exceptionDates: event.exceptionDates,
    shareScope,
    sharedWithHouseholdId: event.sharedWithHouseholdId ?? null,
    sharedWithHouseholdIds: event.sharedWithHouseholdIds ?? [],
    householdId: event.householdId ?? event.ownerHouseholdId,
    ownerHouseholdId: event.ownerHouseholdId ?? event.householdId,
    ownerHouseholdName: event.ownerHouseholdName,
    personName: event.personName,
    source: event.source,
    externalId: event.externalId,
    externalCalendarId: event.externalCalendarId,
  }
}

export function EventForm({ initial, selected, onClose }: { initial: Draft; selected: string; onClose: () => void }) {
  const api = useHousehold()
  const people = api.data?.people ?? []
  const myHouseholdId = api.data?.household.id
  const [draft, setDraft] = useState<Draft>(() => (initial.id ? initial : { ...initial, id: crypto.randomUUID() }))
  const [saving, setSaving] = useState(false)
  const savingRef = useRef(false)
  const [error, setError] = useState<string | null>(null)
  const [otherHouseholds, setOtherHouseholds] = useState<Array<{ id: string; name: string }>>([])
  const isRepeatingEvent = !draft.justThisDate && draft.days.length > 0
  const [syncEnabled, setSyncEnabled] = useState(() => draft.shareScope !== 'private')
  const [selectedHouseholdIds, setSelectedHouseholdIds] = useState<string[]>(() => {
    if (draft.sharedWithHouseholdIds && draft.sharedWithHouseholdIds.length > 0) return draft.sharedWithHouseholdIds
    if (draft.shareScope === 'household' && draft.sharedWithHouseholdId) return [draft.sharedWithHouseholdId]
    return []
  })

  const isSharedFromOther = Boolean(
    ((draft.householdId || draft.ownerHouseholdId) && myHouseholdId && (draft.householdId ?? draft.ownerHouseholdId) !== myHouseholdId)
  )

  useEffect(() => {
    if (myHouseholdId) {
      fetchOtherHouseholds(myHouseholdId).then((hh) => {
        setOtherHouseholds(hh)
        if (draft.shareScope === 'global' || draft.shareScope === 'multi') {
          if (draft.sharedWithHouseholdIds && draft.sharedWithHouseholdIds.length > 0) {
            setSelectedHouseholdIds(draft.sharedWithHouseholdIds)
          } else {
            setSelectedHouseholdIds(hh.map((h) => h.id))
          }
        }
      }).catch(() => {})
    }
  }, [myHouseholdId])

  return (
    <form className="stack" onSubmit={async (event) => {
      event.preventDefault()
      if (savingRef.current) return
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
      savingRef.current = true
      setSaving(true)
      try {
        const err = await api.saveEvent({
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
          shareScope: draft.shareScope === 'global' ? 'multi' : draft.shareScope,
          sharedWithHouseholdId: draft.shareScope === 'household' ? draft.sharedWithHouseholdId : null,
          sharedWithHouseholdIds: draft.shareScope === 'multi' ? (draft.sharedWithHouseholdIds && draft.sharedWithHouseholdIds.length > 0 ? draft.sharedWithHouseholdIds : selectedHouseholdIds) : [],
          source: draft.source,
          externalId: draft.externalId,
          externalCalendarId: draft.externalCalendarId,
        })
        if (err) {
          setError(err)
          savingRef.current = false
          setSaving(false)
          return
        }
        onClose()
      } catch (e) {
        savingRef.current = false
        setSaving(false)
        throw e
      }
    }}>
      {isSharedFromOther && (
        <div className="banner alert">
          <div>
            <strong>Shared by {draft.ownerHouseholdName || 'another family'}</strong>
            <span>{draft.shareScope === 'multi' || draft.shareScope === 'global' ? '👥 Shared with multiple families' : '👥 Shared specifically with your hearth'}. Read-only.</span>
          </div>
        </div>
      )}
      <label>Title
        <input disabled={isSharedFromOther} value={draft.title} onChange={(event) => { setError(null); setDraft({ ...draft, title: event.target.value }) }} />
      </label>
      <p className="kicker">Who</p>
      <PersonChips
        people={
          isSharedFromOther && draft.personId && !people.some((p) => p.id === draft.personId)
            ? [
                ...people,
                {
                  id: draft.personId,
                  name: draft.personName || 'Alexa',
                  avatar: 'alexa' as const,
                  color: '#e07a4c',
                  sortOrder: 999,
                  notify: { reminders: false, notes: false, inbox: false, chores: false },
                },
              ]
            : people
        }
        value={draft.personId}
        onChange={(personId) => {
          if (isSharedFromOther) return
          const nextDraft: Draft = { ...draft, personId }
          if (draft.isNew && personId) {
            const pref = getPersonSyncPref(personId)
            if (pref.enabled && pref.householdIds.length > 0) {
              setSyncEnabled(true)
              setSelectedHouseholdIds(pref.householdIds)
              const scope: ShareScope = pref.householdIds.length > 1 ? 'multi' : 'household'
              nextDraft.shareScope = scope
              nextDraft.sharedWithHouseholdId = scope === 'household' ? pref.householdIds[0] : null
              nextDraft.sharedWithHouseholdIds = scope === 'multi' ? pref.householdIds : []
            }
          }
          setDraft(nextDraft)
        }}
        allowClear
        emptyLabel="Everyone"
      />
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
        <div className="card stack" style={{ marginTop: '4px', padding: '12px 14px', background: '#fffdfa', border: '1px solid var(--line)' }}>
          <p className="kicker" style={{ margin: 0 }}>Calendar Sync</p>
          <FamilySharePicker
            enabled={syncEnabled}
            onToggleEnabled={(enabled) => {
              setSyncEnabled(enabled)
              setError(null)
              if (!enabled) {
                setDraft({ ...draft, shareScope: 'private', sharedWithHouseholdId: null, sharedWithHouseholdIds: [] })
              } else {
                const ids =
                  selectedHouseholdIds.length > 0
                    ? selectedHouseholdIds
                    : otherHouseholds.length > 0
                    ? [otherHouseholds[0].id]
                    : []
                setSelectedHouseholdIds(ids)
                const scope: ShareScope = ids.length > 1 ? 'multi' : 'household'
                setDraft({
                  ...draft,
                  shareScope: scope,
                  sharedWithHouseholdId: scope === 'household' ? ids[0] ?? null : null,
                  sharedWithHouseholdIds: scope === 'multi' ? ids : [],
                })
              }
            }}
            selectedHouseholdIds={selectedHouseholdIds}
            onChangeSelectedHouseholdIds={(ids) => {
              setSelectedHouseholdIds(ids)
              setError(null)
              if (ids.length === 0) {
                setDraft({ ...draft, shareScope: 'private', sharedWithHouseholdId: null, sharedWithHouseholdIds: [] })
              } else {
                const scope: ShareScope = ids.length > 1 ? 'multi' : 'household'
                setDraft({
                  ...draft,
                  shareScope: scope,
                  sharedWithHouseholdId: scope === 'household' ? ids[0] ?? null : null,
                  sharedWithHouseholdIds: scope === 'multi' ? ids : [],
                })
              }
            }}
            otherHouseholds={otherHouseholds}
            isRepeating={isRepeatingEvent}
          />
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
            <button className="btn" type="submit" disabled={saving}>Save</button>
            {!draft.isNew && draft.id && (
              <button
                className="btn danger"
                type="button"
                disabled={saving}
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
