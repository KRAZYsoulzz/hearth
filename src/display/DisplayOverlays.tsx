import { useState } from 'react'
import { formatClock, formatDayHeading, WEEKDAY_NAMES, parseISODate } from '../dates.ts'
import type { DisplayChore, DisplayEvent, DisplayPerson } from './types.ts'

export function EventDetailOverlay({
  event,
  date,
  people,
  onClose,
}: {
  event: DisplayEvent
  date: string
  people: DisplayPerson[]
  onClose: () => void
}) {
  const person = event.person_id ? (people.find((p) => p.id === event.person_id) ?? { id: event.person_id, name: event.person_name || 'Alexa', color: '#e07a4c', avatar: 'alexa' as const }) : null
  const dayName = WEEKDAY_NAMES[parseISODate(date).getDay()]
  const dateHeading = formatDayHeading(date)

  let timeString = 'All day'
  if (!event.all_day) {
    const start = formatClock(event.start_time)
    const end = formatClock(event.end_time)
    if (start && end) timeString = `${start} – ${end}`
    else if (start) timeString = start
    else if (end) timeString = `Until ${end}`
  }

  return (
    <div className="display-modal-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label="Event Details">
      <div className="display-modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="display-modal-header">
          <button
            type="button"
            className="display-back-btn display-touch-target"
            onClick={onClose}
            aria-label="Back"
          >
            <span className="display-back-arrow">←</span>
            <span>Back</span>
          </button>
          <span className="display-modal-kicker">Event Details</span>
        </div>

        <div className="display-modal-body">
          <h2 className="display-modal-title">{event.title}</h2>

          <div className="display-modal-info-card">
            <div className="display-modal-info-row">
              <span className="display-info-icon">📅</span>
              <div>
                <div className="display-info-label">Date</div>
                <div className="display-info-value">{dayName}, {dateHeading}</div>
              </div>
            </div>

            <div className="display-modal-info-row">
              <span className="display-info-icon">⏰</span>
              <div>
                <div className="display-info-label">Time</div>
                <div className="display-info-value">{timeString}</div>
              </div>
            </div>

            {person && (
              <div className="display-modal-info-row">
                <span className="display-person-dot" style={{ backgroundColor: person.color }} />
                <div>
                  <div className="display-info-label">For</div>
                  <div className="display-info-value">{person.name}</div>
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="display-modal-actions">
          <button
            type="button"
            className="display-primary-btn display-touch-target"
            onClick={onClose}
          >
            Close
          </button>
        </div>
      </div>
    </div>
  )
}

export function ChoreDetailOverlay({
  chore,
  people,
  onMarkDone,
  onClose,
}: {
  chore: DisplayChore
  people: DisplayPerson[]
  onMarkDone: (choreId: string) => Promise<void> | void
  onClose: () => void
}) {
  const [submitting, setSubmitting] = useState(false)
  const [marked, setMarked] = useState(chore.status === 'done')
  const person = chore.assignee_id ? people.find((p) => p.id === chore.assignee_id) : null

  async function handleMark() {
    if (marked || submitting) return
    setSubmitting(true)
    try {
      await onMarkDone(chore.id)
      setMarked(true)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="display-modal-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label="Chore Details">
      <div className="display-modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="display-modal-header">
          <button
            type="button"
            className="display-back-btn display-touch-target"
            onClick={onClose}
            aria-label="Back"
          >
            <span className="display-back-arrow">←</span>
            <span>Back</span>
          </button>
          <span className="display-modal-kicker">Today&apos;s Chore</span>
        </div>

        <div className="display-modal-body">
          <h2 className="display-modal-title">{chore.name}</h2>

          <div className="display-modal-info-card">
            {person && (
              <div className="display-modal-info-row">
                <span className="display-person-dot" style={{ backgroundColor: person.color }} />
                <div>
                  <div className="display-info-label">Assigned to</div>
                  <div className="display-info-value">{person.name}</div>
                </div>
              </div>
            )}

            {chore.duration_minutes && (
              <div className="display-modal-info-row">
                <span className="display-info-icon">⏱</span>
                <div>
                  <div className="display-info-label">Estimated time</div>
                  <div className="display-info-value">{chore.duration_minutes} minutes</div>
                </div>
              </div>
            )}

            <div className="display-modal-info-row">
              <span className="display-info-icon">{marked ? '✅' : '⏳'}</span>
              <div>
                <div className="display-info-label">Status</div>
                <div className="display-info-value">{marked ? 'Done' : 'Open'}</div>
              </div>
            </div>
          </div>
        </div>

        <div className="display-modal-actions">
          {!marked ? (
            <button
              type="button"
              className="display-done-action-btn display-touch-target"
              onClick={handleMark}
              disabled={submitting}
            >
              {submitting ? 'Marking done…' : '✓ Mark Done'}
            </button>
          ) : (
            <div className="display-done-confirmed">
              <span>🎉 Completed for today!</span>
            </div>
          )}
          <button
            type="button"
            className="display-secondary-btn display-touch-target"
            onClick={onClose}
          >
            Done
          </button>
        </div>
      </div>
    </div>
  )
}
