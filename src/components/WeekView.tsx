import { useState } from 'react'
import { addDays, formatClock, formatDayHeading, formatMonthDay, WEEKDAY_NAMES, weekdayIndex } from '../dates.ts'
import { canSkipDate, describeDays, eventsOnDate, formatSpan, unscheduledEvents } from '../schedule.ts'
import { useHousehold } from '../state/HouseholdContext.tsx'
import type { CalendarEvent } from '../types.ts'
import { Empty, PersonChips, Sheet } from './bits.tsx'
import { PersonMark } from './Face.tsx'
import { WeekBar, type DayMark } from './WeekBar.tsx'

export function WeekView({ weekStart, selected, today, onSelect, onShift, onToday, onOpenCarry }: { weekStart: string; selected: string; today: string; onSelect: (iso: string) => void; onShift: (dir: -1 | 1) => void; onToday: () => void; onOpenCarry: () => void }) {
  const api = useHousehold()
  const data = api.data
  const [draft, setDraft] = useState<Draft | null>(null)
  if (!data) return null
  const days = Array.from({ length: 8 }, (_, index) => addDays(weekStart, index))
  const marks: Record<string, DayMark> = {}
  for (const day of days) {
    const count = eventsOnDate(data.events, day).length
    marks[day] = { count, done: false }
  }
  const events = eventsOnDate(data.events, selected)
  const dinners = data.meals.filter((meal) => meal.date === selected)
  const waiting = unscheduledEvents(data.events)
  return (
    <div className="stack">
      <WeekBar start={weekStart} selected={selected} today={today} marks={marks} onSelect={onSelect} onShift={onShift} onToday={onToday} />
      {waiting.map((event) => {
        const person = data.people.find((item) => item.id === event.personId)
        return (
          <button key={event.id} className="banner" type="button" onClick={() => setDraft(fromEvent(event, selected))}>
            <strong>{person ? `${person.name}'s ${event.title.toLowerCase()}` : event.title} is not on the calendar yet.</strong>
            <span>{formatSpan(event)}. {event.notes}</span>
          </button>
        )
      })}
      <div className="section-row">
        <h2>{formatDayHeading(selected)}</h2>
        <button className="text-btn" type="button" onClick={() => setDraft(blank(selected))}>Add</button>
      </div>
      {dinners.map((meal) => (
        <p key={meal.id} className="quiet">Dinner{meal.dinnerTime ? ` at ${formatClock(meal.dinnerTime)}` : ''}: {meal.title}</p>
      ))}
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
                  <span>{formatSpan(event)} · {person?.name ?? 'Everyone'} · {describeDays(event)}</span>
                  {event.notes && <em>{event.notes}</em>}
                </div>
              </button>
              {canSkipDate(event) && (
                <button className="text-btn event-skip" type="button" onClick={() => api.skipEventDate(event.id, selected)}>Skip this day</button>
              )}
            </li>
          )
        })}
      </ul>
      <p className="hint">Picked days repeat every week. Set an end when the series stops. All-day plans can cover several dates, and Skip this day leaves the rest in place.</p>
      <button className="btn secondary" type="button" onClick={onOpenCarry}>Add to my calendar</button>
      <Sheet open={Boolean(draft)} title={draft?.id ? 'Edit plan' : 'Add a plan'} onClose={() => setDraft(null)}>
        {draft && <EventForm draft={draft} setDraft={setDraft} selected={selected} onClose={() => setDraft(null)} />}
      </Sheet>
    </div>
  )
}

type Draft = {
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
}

function blank(selected: string): Draft {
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
  }
}

function fromEvent(event: CalendarEvent, selected: string): Draft {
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
  }
}

function EventForm({ draft, setDraft, selected, onClose }: { draft: Draft; setDraft: (draft: Draft | null) => void; selected: string; onClose: () => void }) {
  const api = useHousehold()
  const people = api.data?.people ?? []
  return (
    <form className="stack" onSubmit={(event) => {
      event.preventDefault()
      if (!draft.title.trim()) return
      api.saveEvent({
        id: draft.id,
        title: draft.title,
        personId: draft.personId,
        startTime: draft.startTime || null,
        endTime: draft.endTime || null,
        leaveTime: draft.leaveTime || null,
        notes: draft.notes,
        daysOfWeek: draft.justThisDate ? [] : draft.days,
        eventDate: draft.justThisDate ? draft.startDate || selected : null,
        allDay: draft.allDay,
        endDate: draft.endDate || null,
        exceptionDates: draft.exceptionDates,
      })
      onClose()
    }}>
      <label>Title
        <input value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })} />
      </label>
      <p className="kicker">Who</p>
      <PersonChips people={people} value={draft.personId} onChange={(personId) => setDraft({ ...draft, personId })} allowClear emptyLabel="Everyone" />
      <label className="checkline">
        <input type="checkbox" checked={draft.allDay} onChange={(event) => setDraft({ ...draft, allDay: event.target.checked })} />
        All day
      </label>
      {!draft.allDay && (
        <>
          <div className="split-fields">
            <label>Start
              <input type="time" value={draft.startTime} onChange={(event) => setDraft({ ...draft, startTime: event.target.value })} />
            </label>
            <label>End
              <input type="time" value={draft.endTime} onChange={(event) => setDraft({ ...draft, endTime: event.target.value })} />
            </label>
          </div>
          <label>Leave time
            <input type="time" value={draft.leaveTime} onChange={(event) => setDraft({ ...draft, leaveTime: event.target.value })} />
          </label>
        </>
      )}
      <label>Notes
        <textarea rows={2} value={draft.notes} onChange={(event) => setDraft({ ...draft, notes: event.target.value })} />
      </label>
      <label className="checkline">
        <input type="checkbox" checked={draft.justThisDate} onChange={(event) => setDraft({
          ...draft,
          justThisDate: event.target.checked,
          startDate: event.target.checked ? draft.startDate || selected : draft.startDate,
        })} />
        Just this date
      </label>
      {draft.justThisDate ? (
        <div className="split-fields">
          <label>Starts
            <input type="date" value={draft.startDate} onChange={(event) => setDraft({ ...draft, startDate: event.target.value })} />
          </label>
          <label>Through
            <input type="date" value={draft.endDate} min={draft.startDate || undefined} onChange={(event) => setDraft({ ...draft, endDate: event.target.value })} />
          </label>
        </div>
      ) : (
        <>
          <div className="days" aria-label="Repeat days">
            {WEEKDAY_NAMES.map((name, index) => (
              <button key={name} type="button" className="day" aria-pressed={draft.days.includes(index)} onClick={() => {
                const days = draft.days.includes(index) ? draft.days.filter((day) => day !== index) : [...draft.days, index]
                setDraft({ ...draft, days })
              }}>
                <span>{name.slice(0, 1)}</span>
              </button>
            ))}
          </div>
          <label>Repeats until
            <input type="date" value={draft.endDate} onChange={(event) => setDraft({ ...draft, endDate: event.target.value })} />
          </label>
        </>
      )}
      {draft.exceptionDates.length > 0 && (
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
      <div className="row-actions">
        <button className="btn" type="submit">Save</button>
        {draft.id && <button className="btn danger" type="button" onClick={() => { api.removeEvent(draft.id!); onClose() }}>Remove</button>}
      </div>
    </form>
  )
}
