import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { frequencyLabel } from '../dates.ts'
import type { Chore, ChoreInstance, Person, Status } from '../types.ts'
import { Face, PersonMark } from './Face.tsx'

export function Sheet({ open, title, hideTitle = false, onClose, children }: { open: boolean; title: string; hideTitle?: boolean; onClose: () => void; children: ReactNode }) {
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  useEffect(() => {
    if (!open) return
    window.history.pushState({ sheetOpen: true }, '')
    const onPop = () => {
      onCloseRef.current()
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        window.history.back()
      }
    }
    window.addEventListener('popstate', onPop)
    window.addEventListener('keydown', onKey)
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('popstate', onPop)
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = previous
      if (window.history.state?.sheetOpen) {
        window.history.back()
      }
    }
  }, [open])
  if (!open) return null
  return createPortal(
    <div className="sheet-back" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title} onClick={(event) => event.stopPropagation()}>
        <header className={`sheet-head ${hideTitle ? 'sheet-head-minimal' : ''}`}>
          {!hideTitle && <h2>{title}</h2>}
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

export function PersonMultiChips({ people, value, onChange, emptyLabel }: { people: Person[]; value: string[]; onChange: (ids: string[]) => void; emptyLabel?: string }) {
  const toggle = (id: string) => {
    if (value.includes(id)) {
      onChange(value.filter((item) => item !== id))
    } else {
      onChange([...value, id])
    }
  }
  return (
    <div className="chips" role="group">
      {emptyLabel && (
        <button type="button" className="chip" aria-pressed={value.length === 0} onClick={() => onChange([])}>
          <Face avatar="hearth" color="#e7c3a4" size={26} />
          {emptyLabel}
        </button>
      )}
      {people.map((person) => (
        <button
          key={person.id}
          type="button"
          className="chip"
          aria-pressed={value.includes(person.id)}
          onClick={() => toggle(person.id)}
        >
          <PersonMark person={person} size={26} />
          {person.name}
        </button>
      ))}
    </div>
  )
}

export function CooksLine({ people, cookIds }: { people: Person[]; cookIds: string[] }) {
  const cooks = cookIds.map((id) => people.find((person) => person.id === id)).filter((person): person is Person => Boolean(person))
  if (cooks.length === 0) return <p className="meta face-line">Cook not set</p>
  const names = cooks.length === 1
    ? `${cooks[0].name} is cooking`
    : cooks.length === 2
      ? `${cooks[0].name} & ${cooks[1].name} are cooking`
      : `${cooks.slice(0, -1).map((person) => person.name).join(', ')} & ${cooks[cooks.length - 1].name} are cooking`
  return (
    <p className="meta face-line">
      {cooks.map((cook) => <PersonMark key={cook.id} person={cook} size={22} />)}
      {names}
    </p>
  )
}

const STATUS_LABEL: Record<Status, string> = { todo: 'To do', in_progress: 'Doing', done: '✓ Done' }

export function ChoreCard({ chore, instance, people, onAssign, onStatus, onRemove }: { chore: Chore; instance: ChoreInstance; people: Person[]; onAssign: (ids: string[]) => void; onStatus: (status: Status) => void; onRemove?: () => void }) {
  const isDone = instance.status === 'done'
  const [swapping, setSwapping] = useState(false)
  const assignedPeople = instance.assigneeIds
    .map((id) => people.find((p) => p.id === id))
    .filter((p): p is Person => Boolean(p))

  return (
    <article className={`card ${isDone ? 'is-done' : ''}`}>
      <header className="card-head">
        <div className="card-title-row">
          <h3>{chore.name}</h3>
          {isDone && <span className="done-badge">✓ Done</span>}
        </div>
        <p>{chore.durationMinutes} min · {frequencyLabel(chore.timesPerWeek)}</p>
      </header>
      {assignedPeople.length > 0 && !swapping ? (
        <div className="section-row" style={{ margin: '2px 0 6px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
            {assignedPeople.map((person) => (
              <span key={person.id} className="chip" style={{ padding: '4px 10px' }}>
                <PersonMark person={person} size={24} />
                {person.name}
              </span>
            ))}
          </div>
          <button className="text-btn" type="button" onClick={() => setSwapping(true)}>
            Swap
          </button>
        </div>
      ) : (
        <>
          <div className="section-row">
            <p className="kicker">Who's on it?</p>
            {assignedPeople.length > 0 && (
              <button className="text-btn" type="button" onClick={() => setSwapping(false)}>
                Done
              </button>
            )}
          </div>
          <PersonMultiChips people={people} value={instance.assigneeIds} onChange={onAssign} />
        </>
      )}
      <div className="seg" role="group" aria-label={`Status for ${chore.name}`}>
        {(['todo', 'in_progress', 'done'] as const).map((status) => (
          <button
            key={status}
            type="button"
            className={status === 'done' ? 'seg-done' : undefined}
            aria-pressed={instance.status === status}
            onClick={() => onStatus(status)}
          >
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
