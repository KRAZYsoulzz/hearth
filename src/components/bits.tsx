import { useEffect, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { frequencyLabel } from '../dates.ts'
import type { Chore, ChoreInstance, Person, Status } from '../types.ts'
import { Face, PersonMark } from './Face.tsx'

export function Sheet({ open, title, onClose, children }: { open: boolean; title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = previous
    }
  }, [open, onClose])
  if (!open) return null
  return createPortal(
    <div className="sheet-back" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title} onClick={(event) => event.stopPropagation()}>
        <header className="sheet-head">
          <h2>{title}</h2>
          <button className="icon-btn" type="button" onClick={onClose} aria-label="Close">×</button>
        </header>
        <div className="sheet-body">{children}</div>
      </div>
    </div>,
    document.body,
  )
}

export function PersonChips({ people, value, onChange, allowClear = false, emptyLabel }: { people: Person[]; value: string | null; onChange: (id: string | null) => void; allowClear?: boolean; emptyLabel?: string }) {
  return (
    <div className="chips" role="group">
      {emptyLabel && (
        <button type="button" className="chip" aria-pressed={value === null} onClick={() => onChange(null)}>
          <Face avatar="hearth" color="#e7c3a4" size={26} />
          {emptyLabel}
        </button>
      )}
      {people.map((person) => (
        <button
          key={person.id}
          type="button"
          className="chip"
          aria-pressed={value === person.id}
          onClick={() => onChange(allowClear && value === person.id ? null : person.id)}
        >
          <PersonMark person={person} size={26} />
          {person.name}
        </button>
      ))}
    </div>
  )
}

const STATUS_LABEL: Record<Status, string> = { todo: 'To do', in_progress: 'Doing', done: 'Done' }

export function ChoreCard({ chore, instance, people, onAssign, onStatus, onRemove }: { chore: Chore; instance: ChoreInstance; people: Person[]; onAssign: (id: string | null) => void; onStatus: (status: Status) => void; onRemove?: () => void }) {
  return (
    <article className={`card ${instance.status === 'done' ? 'is-done' : ''}`}>
      <header className="card-head">
        <h3>{chore.name}</h3>
        <p>{chore.durationMinutes} min · {frequencyLabel(chore.timesPerWeek)}</p>
      </header>
      <p className="kicker">Who's on it?</p>
      <PersonChips people={people} value={instance.assigneeId} onChange={onAssign} allowClear />
      <div className="seg" role="group" aria-label={`Status for ${chore.name}`}>
        {(['todo', 'in_progress', 'done'] as const).map((status) => (
          <button key={status} type="button" aria-pressed={instance.status === status} onClick={() => onStatus(status)}>
            {STATUS_LABEL[status]}
          </button>
        ))}
      </div>
      {onRemove && <button className="text-btn" type="button" onClick={onRemove}>Take off this day</button>}
    </article>
  )
}

export function Empty({ title, body }: { title: string; body: string }) {
  return (
    <div className="empty">
      <h3>{title}</h3>
      <p>{body}</p>
    </div>
  )
}
