import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { frequencyLabel } from '../dates.ts'
import { dayPickerLabel } from '../lib/choreDays.ts'
import { useExperience } from '../state/ExperienceContext.tsx'
import type { Chore, ChoreInstance, Person, Status } from '../types.ts'
import { Face, PersonMark } from './Face.tsx'

export function GearIcon({ size = 18 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="3.2" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1.08-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1.08 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </svg>
  )
}

export function ChevronIcon({ dir = 'right', size = 16 }: { dir?: 'left' | 'right'; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.3"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {dir === 'left' ? <polyline points="15 18 9 12 15 6" /> : <polyline points="9 18 15 12 9 6" />}
    </svg>
  )
}

export function Sheet({ open, title, hideTitle = false, onClose, children }: { open: boolean; title: string; hideTitle?: boolean; onClose: () => void; children: ReactNode }) {
  const onCloseRef = useRef(onClose)
  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])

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
        <div className="sheet-handle-wrap" aria-hidden="true">
          <span className="sheet-handle" />
        </div>
        <header className={`sheet-head ${hideTitle ? 'sheet-head-minimal' : ''}`}>
          {!hideTitle && <h2>{title}</h2>}
          <button className="sheet-close-btn" type="button" onClick={onClose} aria-label="Close">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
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
  const { experience } = useExperience()
  const isDone = instance.status === 'done'
  const isDoing = instance.status === 'in_progress'
  const [picking, setPicking] = useState(false)
  const [swipeX, setSwipeX] = useState(0)
  const swipeOrigin = useRef<{ x: number; y: number } | null>(null)
  const assignedPeople = instance.assigneeIds
    .map((id) => people.find((p) => p.id === id))
    .filter((p): p is Person => Boolean(p))
  const scheduleText = chore.daysOfWeek && chore.daysOfWeek.length > 0
    ? dayPickerLabel(chore.daysOfWeek)
    : frequencyLabel(chore.timesPerWeek)

  const assignSheet = (
    <Sheet open={picking} title={chore.name} onClose={() => setPicking(false)}>
      <div className="stack" style={{ gap: '14px' }}>
        <span className="kicker">Who&apos;s on it?</span>
        <PersonMultiChips
          people={people}
          value={instance.assigneeIds}
          onChange={onAssign}
          emptyLabel="Anyone"
        />
        <div className="row-actions">
          <button className="btn" type="button" onClick={() => setPicking(false)}>
            Done
          </button>
        </div>
      </div>
    </Sheet>
  )

  // Hearth OS: crisp high-density Swiss mechanical row
  if (experience === 'os') {
    return (
      <article className={`card chore-card os-chore-row${isDone ? ' is-done' : ''}${isDoing ? ' is-doing' : ''}`}>
        <div className="os-chore-top">
          <div className="os-chore-copy">
            <div className="os-chore-title-line">
              <h3 className="chore-title">{chore.name}</h3>
              <span className="os-chore-dur">{chore.durationMinutes}M</span>
            </div>
            <div className="os-chore-meta-line">
              <span>{scheduleText}</span>
              <button
                type="button"
                className="os-who-chip"
                onClick={() => setPicking(true)}
                aria-label={`Assign who is on ${chore.name}`}
              >
                {assignedPeople.length > 0 ? assignedPeople.map((p) => p.name).join(', ') : 'Anyone'} ›
              </button>
              <button
                type="button"
                className={`os-doing-chip${isDoing ? ' is-on' : ''}`}
                onClick={() => onStatus(isDoing ? 'todo' : 'in_progress')}
              >
                {isDoing ? '● Doing' : 'Start'}
              </button>
              {onRemove && (
                <button type="button" className="os-remove-link" onClick={onRemove}>
                  Remove
                </button>
              )}
            </div>
          </div>
          <button
            type="button"
            className={`os-switch${isDone ? ' is-on' : ''}`}
            aria-pressed={isDone}
            aria-label={`Mark ${chore.name} ${isDone ? 'to do' : 'done'}`}
            onClick={() => onStatus(isDone ? 'todo' : 'done')}
          >
            <i />
          </button>
        </div>
        {assignSheet}
      </article>
    )
  }

  const kitchenSwipeHandlers = experience === 'kitchen' && !isDone
    ? {
        onTouchStart: (e: React.TouchEvent) => {
          if (e.touches.length !== 1) return
          swipeOrigin.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }
        },
        onTouchMove: (e: React.TouchEvent) => {
          if (!swipeOrigin.current || e.touches.length !== 1) return
          const dx = e.touches[0].clientX - swipeOrigin.current.x
          const dy = e.touches[0].clientY - swipeOrigin.current.y
          if (dx > 8 && Math.abs(dx) > Math.abs(dy) * 1.2) {
            setSwipeX(Math.min(104, dx))
          }
        },
        onTouchEnd: () => {
          if (swipeX >= 72) {
            navigator.vibrate?.(16)
            onStatus('done')
          }
          swipeOrigin.current = null
          setSwipeX(0)
        },
      }
    : {}

  const cardInner = (
    <article
      className={`card chore-card${isDone ? ' is-done' : ''}${isDoing ? ' is-doing' : ''}`}
      style={swipeX > 0 ? { transform: `translateX(${swipeX}px)`, transition: 'none' } : undefined}
      {...kitchenSwipeHandlers}
    >
      {experience === 'kitchen' && isDone && (
        <span className="kitchen-done-stamp" aria-hidden="true">DONE</span>
      )}
      {experience === 'storybook' && isDone && (
        <span className="sb-wax-seal" aria-hidden="true">★</span>
      )}
      <header className="chore-head">
        <div className="chore-head-copy">
          <div className="card-title-row">
            <h3 className="chore-title">{chore.name}</h3>
            {isDone && experience !== 'kitchen' && (
              <span className="done-badge">{experience === 'storybook' ? '★ Complete' : '✓ Done'}</span>
            )}
          </div>
          <p className="chore-schedule">{scheduleText}</p>
        </div>
        <span className="chore-time-pill">{chore.durationMinutes} min</span>
      </header>

      <button
        type="button"
        className="chore-who-btn"
        onClick={() => setPicking(true)}
        aria-label={`Assign who is on ${chore.name}`}
      >
        <span className="kicker">Who&apos;s on it?</span>
        <span className="chore-assignee-pills">
          {assignedPeople.length > 0 ? (
            assignedPeople.map((person) => (
              <span
                key={person.id}
                className="chore-assignee-pill"
                style={{ borderColor: `${person.color}55`, background: `${person.color}16` }}
              >
                <PersonMark person={person} size={20} />
                <span>{person.name}</span>
              </span>
            ))
          ) : (
            <span className="chore-assignee-pill is-unassigned">Anyone</span>
          )}
        </span>
        <span className="chore-who-chevron" aria-hidden="true">
          <ChevronIcon size={15} />
        </span>
      </button>

      <div className="seg chore-seg" role="group" aria-label={`Status for ${chore.name}`}>
        {(['todo', 'in_progress', 'done'] as const).map((status) => (
          <button
            key={status}
            type="button"
            className={status === 'done' ? 'seg-done' : status === 'in_progress' ? 'seg-doing' : undefined}
            aria-pressed={instance.status === status}
            onClick={() => onStatus(status)}
          >
            {STATUS_LABEL[status]}
          </button>
        ))}
      </div>

      {onRemove && (
        <div className="chore-foot">
          <button className="chore-remove-btn" type="button" onClick={onRemove}>
            Take off this day
          </button>
        </div>
      )}

      {assignSheet}
    </article>
  )

  if (experience === 'kitchen' && !isDone) {
    return (
      <div className="kitchen-swipe-shell">
        <div className="kitchen-swipe-bg" aria-hidden="true">
          <span>{swipeX >= 72 ? '✓ Release to stamp DONE' : '→ Swipe to stamp DONE'}</span>
        </div>
        {cardInner}
      </div>
    )
  }

  return cardInner
}

export function DinnerCard({
  title,
  when,
  people,
  cookIds,
  notes,
  link,
  actions,
  children,
}: {
  title: string
  when: string | null
  people: Person[]
  cookIds: string[]
  notes?: string | null
  link?: string | null
  actions?: ReactNode
  children?: ReactNode
}) {
  return (
    <article className="card meal-card dinner-card">
      <div className="dinner-head">
        <span className="dinner-time-badge">
          <span aria-hidden="true">🍽️</span>
          <span>{when ? `Dinner · ${when}` : 'Dinner'}</span>
        </span>
        {actions && <div className="dinner-actions">{actions}</div>}
      </div>

      <h3 className="dinner-title">{title}</h3>

      <div className="dinner-cooks">
        <CooksLine people={people} cookIds={cookIds} />
      </div>

      {notes && <p className="dinner-note">{notes}</p>}

      {link && (
        <div className="dinner-link-row">
          <a className="dinner-link-pill" href={link} target="_blank" rel="noreferrer">
            <span aria-hidden="true">🔗</span>
            <span>Open recipe link</span>
            <span aria-hidden="true">↗</span>
          </a>
        </div>
      )}

      {children}
    </article>
  )
}

export function PersonFilterBar({
  people,
  value,
  onChange,
  subtitle,
}: {
  people: Person[]
  value: string | null
  onChange: (id: string | null) => void
  subtitle?: string
}) {
  if (people.length === 0) return null
  const active = value ? people.find((p) => p.id === value) ?? null : null
  return (
    <div className="person-filter-wrap">
      <div className="person-filter-bar" role="group" aria-label="Filter by family member">
        <button
          type="button"
          className="person-filter-pill"
          aria-pressed={!active}
          onClick={() => onChange(null)}
        >
          <Face avatar="hearth" color="#e07a4c" size={22} />
          <span>Everyone</span>
        </button>
        {people.map((person) => {
          const isSelected = active?.id === person.id
          return (
            <button
              key={person.id}
              type="button"
              className="person-filter-pill"
              aria-pressed={isSelected}
              style={isSelected ? { borderColor: person.color, background: `${person.color}18` } : undefined}
              onClick={() => onChange(isSelected ? null : person.id)}
            >
              <PersonMark person={person} size={24} bob={isSelected} />
              <span>{person.name}</span>
            </button>
          )
        })}
      </div>
      {active && subtitle && (
        <div className="person-filter-status">
          <span className="meta">
            Showing <strong>{active.name}&apos;s</strong> {subtitle}
          </span>
          <button className="chore-inline-btn" type="button" onClick={() => onChange(null)}>
            Clear
          </button>
        </div>
      )}
    </div>
  )
}

export function Empty({ title, body }: { title: string; body?: string }) {
  return (
    <div className="empty">
      <h3>{title}</h3>
      {body && <p>{body}</p>}
    </div>
  )
}

export function FamilySharePicker({
  enabled,
  onToggleEnabled,
  selectedHouseholdIds,
  onChangeSelectedHouseholdIds,
  otherHouseholds,
  isRepeating = false,
  label = 'Sync events with other families',
}: {
  enabled: boolean
  onToggleEnabled: (enabled: boolean) => void
  selectedHouseholdIds: string[]
  onChangeSelectedHouseholdIds: (ids: string[]) => void
  otherHouseholds: Array<{ id: string; name: string }>
  isRepeating?: boolean
  label?: string
}) {
  const [dropdownOpen, setDropdownOpen] = useState(false)

  const summary =
    selectedHouseholdIds.length === 0
      ? 'Select families...'
      : selectedHouseholdIds.length === otherHouseholds.length && otherHouseholds.length > 1
      ? `All other families (${selectedHouseholdIds.length})`
      : otherHouseholds
          .filter((h) => selectedHouseholdIds.includes(h.id))
          .map((h) => h.name)
          .join(', ') || 'Select families...'

  return (
    <div className="stack" style={{ gap: '8px' }}>
      <label className="checkline" style={{ fontWeight: 600, cursor: 'pointer' }}>
        <input
          type="checkbox"
          checked={enabled}
          onChange={(e) => {
            const isNow = e.target.checked
            onToggleEnabled(isNow)
            if (isNow && selectedHouseholdIds.length === 0 && otherHouseholds.length > 0) {
              onChangeSelectedHouseholdIds([otherHouseholds[0].id])
            }
          }}
        />
        {label}
      </label>

      {enabled && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', marginLeft: '26px' }}>
          <div style={{ position: 'relative' }}>
            <button
              type="button"
              onClick={() => setDropdownOpen(!dropdownOpen)}
              style={{
                width: '100%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '8px 12px',
                borderRadius: '8px',
                border: '1px solid var(--border, #ccc)',
                background: 'var(--card, #fff)',
                fontSize: '0.88rem',
                cursor: 'pointer',
                textAlign: 'left',
              }}
              aria-expanded={dropdownOpen}
            >
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', marginRight: '8px' }}>
                👥 {summary}
              </span>
              <span style={{ fontSize: '0.75rem', opacity: 0.65 }}>{dropdownOpen ? '▲' : '▼'}</span>
            </button>

            {dropdownOpen && (
              <div
                style={{
                  marginTop: '4px',
                  padding: '10px 12px',
                  borderRadius: '8px',
                  border: '1px solid var(--border, #ccc)',
                  background: 'var(--card, #fff)',
                  boxShadow: '0 4px 14px rgba(0,0,0,0.12)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '6px',
                  zIndex: 20,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingBottom: '4px', borderBottom: '1px solid var(--line, #eee)' }}>
                  <span className="kicker" style={{ margin: 0, fontSize: '0.75rem' }}>Families checklist</span>
                  {otherHouseholds.length > 1 && (
                    <button
                      type="button"
                      className="text-btn"
                      style={{ fontSize: '0.75rem', padding: '0 4px' }}
                      onClick={() => {
                        if (selectedHouseholdIds.length === otherHouseholds.length) {
                          onChangeSelectedHouseholdIds([])
                        } else {
                          onChangeSelectedHouseholdIds(otherHouseholds.map((h) => h.id))
                        }
                      }}
                    >
                      {selectedHouseholdIds.length === otherHouseholds.length ? 'Uncheck all' : 'Check all'}
                    </button>
                  )}
                </div>

                {otherHouseholds.length === 0 ? (
                  <p className="hint" style={{ margin: '4px 0', fontSize: '0.8rem' }}>No other family hearths connected yet.</p>
                ) : (
                  otherHouseholds.map((h) => {
                    const isChecked = selectedHouseholdIds.includes(h.id)
                    return (
                      <label
                        key={h.id}
                        className="checkline"
                        style={{
                          fontSize: '0.88rem',
                          cursor: 'pointer',
                          padding: '4px 0',
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => {
                            if (isChecked) {
                              onChangeSelectedHouseholdIds(selectedHouseholdIds.filter((id) => id !== h.id))
                            } else {
                              onChangeSelectedHouseholdIds([...selectedHouseholdIds, h.id])
                            }
                          }}
                        />
                        <span>{h.name}</span>
                      </label>
                    )
                  })
                )}
              </div>
            )}
          </div>

          {isRepeating && (
            <p className="hint" style={{ margin: 0, fontSize: '0.8rem' }}>
              🔁 All future dates for this repeating plan will show for the selected families until toggled off.
            </p>
          )}
        </div>
      )}
    </div>
  )
}
