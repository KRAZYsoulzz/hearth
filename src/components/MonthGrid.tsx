import { useState } from 'react'
import { formatMonthYear, monthGridDays, parseISODate } from '../dates.ts'
import { occursOn } from '../schedule.ts'
import type { CalendarEvent, Meal, Person } from '../types.ts'
import { filterHiddenEvents } from '../lib/hiddenEvents.ts'

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

export function MonthGrid({
  selected,
  today,
  events,
  meals,
  people,
  onSelect,
}: {
  selected: string
  today: string
  events: CalendarEvent[]
  meals: Meal[]
  people: Person[]
  onSelect: (iso: string) => void
}) {
  const [viewDate, setViewDate] = useState(() => {
    const init = parseISODate(selected)
    return new Date(init.getFullYear(), init.getMonth(), 1)
  })

  const year = viewDate.getFullYear()
  const month = viewDate.getMonth()
  const days = monthGridDays(year, month)

  function shiftMonth(dir: -1 | 1) {
    setViewDate(new Date(year, month + dir, 1))
  }

  function jumpToCurrent() {
    const now = parseISODate(today)
    setViewDate(new Date(now.getFullYear(), now.getMonth(), 1))
    onSelect(today)
  }

  return (
    <div className="card stack" style={{ padding: '12px 14px', gap: '10px' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <h3 style={{ margin: 0, fontSize: '1.15rem' }}>{formatMonthYear(viewDate)}</h3>
        <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
          <button
            className="icon-btn"
            type="button"
            onClick={() => shiftMonth(-1)}
            aria-label="Previous month"
            style={{ width: '32px', height: '32px', fontSize: '1.2rem', display: 'grid', placeItems: 'center' }}
          >
            ‹
          </button>
          <button
            className="text-btn"
            type="button"
            onClick={jumpToCurrent}
            style={{ fontSize: '0.85rem', padding: '2px 8px' }}
          >
            Today
          </button>
          <button
            className="icon-btn"
            type="button"
            onClick={() => shiftMonth(1)}
            aria-label="Next month"
            style={{ width: '32px', height: '32px', fontSize: '1.2rem', display: 'grid', placeItems: 'center' }}
          >
            ›
          </button>
        </div>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(7, 1fr)',
          gap: '2px',
          textAlign: 'center',
          userSelect: 'none',
        }}
      >
        {WEEKDAYS.map((name) => (
          <div key={name} style={{ fontSize: '0.72rem', fontWeight: 700, opacity: 0.6, padding: '4px 0' }}>
            {name}
          </div>
        ))}

        {days.map((item) => {
          const isSelected = item.iso === selected
          const isToday = item.iso === today
          const safeEvents = filterHiddenEvents(events)
          const dayEvents = safeEvents.filter((e) => occursOn(e, item.iso))
          const hasDinner = meals.some((m) => m.date === item.iso)

          return (
            <button
              key={item.iso}
              type="button"
              onClick={() => onSelect(item.iso)}
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'flex-start',
                padding: '4px 2px 2px',
                minHeight: '48px',
                borderRadius: '8px',
                border: isSelected
                  ? '2px solid var(--accent, #e07a4c)'
                  : isToday
                  ? '2px solid #6a8fce'
                  : '1px solid transparent',
                background: isSelected
                  ? 'rgba(224, 122, 76, 0.12)'
                  : isToday
                  ? 'rgba(106, 143, 206, 0.08)'
                  : 'transparent',
                opacity: item.currentMonth ? 1 : 0.38,
                cursor: 'pointer',
                position: 'relative',
              }}
            >
              <span
                style={{
                  fontSize: '0.82rem',
                  fontWeight: isSelected || isToday ? 800 : 500,
                  color: isToday ? '#6a8fce' : 'inherit',
                  lineHeight: 1.2,
                }}
              >
                {item.dayNum}
              </span>

              <div
                style={{
                  display: 'flex',
                  gap: '2px',
                  alignItems: 'center',
                  justifyContent: 'center',
                  marginTop: '3px',
                  flexWrap: 'wrap',
                  maxWidth: '28px',
                }}
              >
                {hasDinner && (
                  <span
                    title="Dinner planned"
                    style={{
                      width: '6px',
                      height: '6px',
                      borderRadius: '50%',
                      background: 'var(--accent, #e07a4c)',
                      flex: 'none',
                    }}
                  />
                )}
                {dayEvents.slice(0, 3).map((event) => {
                  const person = people.find((p) => p.id === event.personId)
                  const dotColor = person?.color || '#555'
                  return (
                    <span
                      key={event.id}
                      style={{
                        width: '5px',
                        height: '5px',
                        borderRadius: '50%',
                        background: dotColor,
                        flex: 'none',
                      }}
                    />
                  )
                })}
              </div>
            </button>
          )
        })}
      </div>
    </div>
  )
}
