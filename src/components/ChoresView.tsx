import { useState } from 'react'
import { addDays, formatDayHeading, frequencyLabel, WEEKDAY_SHORT, weekdayIndex } from '../dates.ts'
import { dayPickerLabel, isEveryDay, toggleDay } from '../lib/choreDays.ts'
import { choreSlots, dueChoresOn, missingWeekChores } from '../lib/dueChores.ts'
import { safeHttpUrl } from '../schedule.ts'
import { useExperience } from '../state/ExperienceContext.tsx'
import { useHousehold } from '../state/HouseholdContext.tsx'
import type { Chore, ChoreInstance, Data, HoneyDoDetail, HoneyDoItem, Person } from '../types.ts'
import { ChevronIcon, ChoreCard, Empty, PersonMultiChips, Sheet } from './bits.tsx'
import { WeekBar, type DayMark } from './WeekBar.tsx'

export function choresForDay(
  data: Pick<Data, 'chores' | 'instances'>,
  day: string,
): ChoreInstance[] {
  return dueChoresOn(data, day).instances
}

const WEEKDAY_BTNS = [
  { day: 0, label: 'Su' },
  { day: 1, label: 'Mo' },
  { day: 2, label: 'Tu' },
  { day: 3, label: 'We' },
  { day: 4, label: 'Th' },
  { day: 5, label: 'Fr' },
  { day: 6, label: 'Sa' },
] as const

function WeekdayPicker({
  days,
  onChange,
}: {
  days: number[]
  onChange: (days: number[]) => void
}) {
  return (
    <div className="stack" style={{ gap: '6px' }}>
      <div className="section-row" style={{ margin: 0 }}>
        <span className="kicker">Days</span>
        <button
          type="button"
          className="chip"
          aria-pressed={isEveryDay(days)}
          onClick={() => onChange([0, 1, 2, 3, 4, 5, 6])}
        >
          Every day
        </button>
      </div>
      <div className="days" aria-label="Days of week">
        {WEEKDAY_BTNS.map(({ day, label }) => (
          <button
            key={day}
            type="button"
            className="day"
            aria-pressed={days.includes(day)}
            onClick={() => onChange(toggleDay(days, day))}
          >
            <span>{label}</span>
          </button>
        ))}
      </div>
      {days.length === 0 && (
        <span className="quiet" style={{ color: 'var(--accent, #d4656a)', fontSize: '0.8rem' }}>
          Select at least one day.
        </span>
      )}
    </div>
  )
}

export function ChoresView({ weekStart, selected, today, onSelect, onShift, onToday, onCelebrate }: { weekStart: string; selected: string; today: string; onSelect: (iso: string) => void; onShift: (dir: -1 | 1) => void; onToday: () => void; onCelebrate: (name: string) => void }) {
  const api = useHousehold()
  const { experience } = useExperience()
  const data = api.data
  const [open, setOpen] = useState(false)
  const [addingNew, setAddingNew] = useState(false)
  const [editingChoreId, setEditingChoreId] = useState<string | null>(null)
  const [draft, setDraft] = useState<{ name: string; days: number[]; minutes: number; assigneeIds: string[] }>({ name: '', days: [], minutes: 30, assigneeIds: [] })
  if (!data) return null
  const days = Array.from({ length: 7 }, (_, index) => addDays(weekStart, index))
  const marks: Record<string, DayMark> = {}
  const dayStats: Array<{ iso: string; label: string; total: number; done: number }> = []
  let weekTotal = 0
  let weekDone = 0
  for (const day of days) {
    const items = data.instances.filter((item) => item.date === day)
    const doneNum = items.filter((item) => item.status === 'done').length
    weekTotal += items.length
    weekDone += doneNum
    dayStats.push({
      iso: day,
      label: WEEKDAY_SHORT[weekdayIndex(day)].slice(0, 1),
      total: items.length,
      done: doneNum,
    })
    marks[day] = { count: items.length, done: items.length > 0 && items.every((item) => item.status === 'done') }
  }
  const weekPct = weekTotal > 0 ? Math.round((weekDone / weekTotal) * 100) : 0
  const ringCircumference = 2 * Math.PI * 11
  const ringOffset = ringCircumference * (1 - weekPct / 100)
  const dayItems = choresForDay(data, selected)
  const dayDone = dayItems.filter((item) => item.status === 'done').length
  const available = data.chores.filter((chore) => !dayItems.some((item) => item.choreId === chore.id))
  const catchUp = selected === addDays(weekStart, 6)
  return (
    <div className="stack">
      <WeekBar start={weekStart} selected={selected} today={today} marks={marks} onSelect={onSelect} onShift={onShift} onToday={onToday} />
      {weekTotal > 0 && experience === 'os' && (
        <section className="os-barchart-card" aria-label={`Weekly chores: ${weekDone} of ${weekTotal} done`}>
          <div className="os-barchart-head">
            <span className="os-mono-kicker">WEEKLY COMPLETION</span>
            <span className="os-mono-count">{weekDone}/{weekTotal} · {weekPct}%</span>
          </div>
          <div className="os-barchart-cols">
            {dayStats.map((d) => {
              const fillPct = d.total > 0 ? Math.round((d.done / d.total) * 100) : 0
              const isSelected = d.iso === selected
              const isToday = d.iso === today
              return (
                <button
                  key={d.iso}
                  type="button"
                  className={`os-bar-col${isSelected ? ' is-selected' : ''}${isToday ? ' is-today' : ''}`}
                  onClick={() => onSelect(d.iso)}
                  aria-label={`${d.label}: ${d.done} of ${d.total} done`}
                >
                  <span className="os-bar-track">
                    <i
                      className={`os-bar-fill${d.total > 0 && d.done === d.total ? ' is-done' : ''}`}
                      style={{ height: d.total === 0 ? '8%' : `${Math.max(14, fillPct)}%` }}
                    />
                  </span>
                  <span className="os-bar-lbl">{d.label}</span>
                </button>
              )
            })}
          </div>
        </section>
      )}
      {weekTotal > 0 && experience === 'storybook' && (
        <div className="sb-hearth-meter" aria-label={`Hearth fire: ${weekDone} of ${weekTotal} quests done`}>
          <div className="sb-hearth-flame-wrap" aria-hidden="true">
            <svg
              width="32"
              height="32"
              viewBox="0 0 36 36"
              fill="none"
              style={{ transform: `scale(${0.82 + (weekPct / 100) * 0.34})` }}
            >
              <path d="M18 6c3.2 4.8 7.5 7.6 7.5 13A7.5 7.5 0 0 1 18 26.5 7.5 7.5 0 0 1 10.5 19c0-5.4 4.3-8.2 7.5-13Z" fill="#e07a4c" />
              <path d="M18 13.5c1.6 2.4 3.6 3.9 3.6 6.4a3.6 3.6 0 0 1-7.2 0c0-2.5 2-4 3.6-6.4Z" fill="#ffcf70" />
            </svg>
          </div>
          <div className="sb-hearth-copy">
            <strong>{weekDone === weekTotal ? 'The hearth burns bright!' : `${weekDone} of ${weekTotal} weekly quests`}</strong>
            <div className="sb-fire-bar">
              <div className="sb-fire-fill" style={{ width: `${Math.max(10, weekPct)}%` }} />
            </div>
          </div>
          <span className="week-pulse-pct">{weekPct}%</span>
        </div>
      )}
      {weekTotal > 0 && experience !== 'os' && experience !== 'storybook' && (
        <div className="week-pulse-pill" aria-label={`Weekly chores: ${weekDone} of ${weekTotal} done`}>
          <svg className="week-pulse-ring" width="28" height="28" viewBox="0 0 28 28" aria-hidden="true">
            <circle className="week-pulse-track" cx="14" cy="14" r="11" fill="none" strokeWidth="3" />
            <circle
              className={`week-pulse-arc${weekDone === weekTotal ? ' is-done' : ''}`}
              cx="14"
              cy="14"
              r="11"
              fill="none"
              strokeWidth="3"
              strokeLinecap="round"
              strokeDasharray={ringCircumference}
              strokeDashoffset={ringOffset}
              transform="rotate(-90 14 14)"
            />
          </svg>
          <span className="week-pulse-copy">
            <strong>{weekDone === weekTotal ? 'All weekly chores done!' : `${weekDone} of ${weekTotal} done this week`}</strong>
          </span>
          <span className="week-pulse-pct">{weekPct}%</span>
        </div>
      )}
      <div className="section-row">
        <h2>{formatDayHeading(selected)}</h2>
        <button className="text-btn" type="button" onClick={() => setOpen(true)}>Repeating chores</button>
      </div>
      {dayItems.length > 0 && (
        <div className="chores-progress-row">
          <div className="progress-track" role="progressbar" aria-valuenow={dayDone} aria-valuemin={0} aria-valuemax={dayItems.length} aria-label="Day chore progress">
            <div
              className={`progress-fill${dayDone === dayItems.length ? ' is-done' : ''}`}
              style={{ width: `${Math.round((dayDone / dayItems.length) * 100)}%` }}
            />
          </div>
          <span className="chores-progress-label">
            {dayDone === dayItems.length ? '✓ All done' : `${dayDone}/${dayItems.length}`}
          </span>
        </div>
      )}
      {missingWeekChores(data, weekStart).length > 0 && <button className="btn secondary" type="button" onClick={() => api.planWeek(weekStart)}>Lay out the usual chores</button>}
      {dayItems.length === 0 && (
        <Empty title={catchUp ? 'Open for catch-up' : 'No chores planned'} />
      )}
      {dayItems.map((instance) => {
        const chore = data.chores.find((item) => item.id === instance.choreId)
        if (!chore) return null
        return (
          <ChoreCard
            key={instance.id}
            chore={chore}
            instance={instance}
            people={data.people}
            onAssign={(assigneeIds) => api.setInstance(instance.id, { assigneeIds })}
            onStatus={(status) => {
              navigator.vibrate?.(8)
              api.setInstance(instance.id, { status })
              if (status === 'done' && instance.status !== 'done') onCelebrate(chore.name)
            }}
            onRemove={() => api.removeInstance(instance.id)}
          />
        )
      })}
      {available.length > 0 && (
        <>
          <h3 className="subhead">Add to this day</h3>
          <div className="chips">
            {available.map((chore) => (
              <button key={chore.id} className="chip" type="button" onClick={() => api.addInstance(chore.id, selected, chore.assigneeIds)}>{chore.name}</button>
            ))}
          </div>
        </>
      )}
      <HoneyDoSection />
      <Sheet
        open={open}
        title="Repeating chores"
        onClose={() => {
          setOpen(false)
          setAddingNew(false)
          setEditingChoreId(null)
        }}
      >
        <div className="stack" style={{ gap: '12px' }}>
          {addingNew ? (
            <form
              className="card stack"
              onSubmit={(event) => {
                event.preventDefault()
                if (draft.days.length === 0 || !draft.name.trim()) return
                api.addChore({
                  name: draft.name,
                  timesPerWeek: draft.days.length,
                  durationMinutes: draft.minutes,
                  daysOfWeek: draft.days,
                  assigneeIds: draft.assigneeIds,
                })
                setDraft({ name: '', days: [], minutes: 30, assigneeIds: [] })
                setAddingNew(false)
              }}
            >
              <div className="section-row">
                <h3>New chore</h3>
                <button className="chore-inline-btn" type="button" onClick={() => setAddingNew(false)}>Cancel</button>
              </div>
              <label>Name
                <input value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} placeholder="Water plants" autoFocus />
              </label>
              <WeekdayPicker days={draft.days} onChange={(days) => setDraft({ ...draft, days })} />
              <label>Minutes
                <input type="number" min={1} max={480} step={1} value={draft.minutes} onChange={(event) => setDraft({ ...draft, minutes: Number(event.target.value) })} />
              </label>
              <div>
                <p className="kicker" style={{ marginBottom: '6px' }}>Usual assignees</p>
                <PersonMultiChips people={data.people} value={draft.assigneeIds} onChange={(ids) => setDraft({ ...draft, assigneeIds: ids })} emptyLabel="Anyone" />
              </div>
              <button className="btn btn-accent" type="submit" disabled={draft.days.length === 0 || !draft.name.trim()}>Add chore</button>
            </form>
          ) : (
            <button
              className="btn btn-accent"
              type="button"
              onClick={() => {
                setEditingChoreId(null)
                setAddingNew(true)
              }}
            >
              + New chore
            </button>
          )}

          <div className="stack" style={{ gap: '8px' }}>
            {data.chores.map((chore) => {
              const isOpen = editingChoreId === chore.id
              const sched = chore.daysOfWeek && chore.daysOfWeek.length > 0
                ? dayPickerLabel(chore.daysOfWeek)
                : frequencyLabel(chore.timesPerWeek)
              return (
                <div key={chore.id} className="card settings-group">
                  <button
                    type="button"
                    className="settings-group-toggle"
                    aria-expanded={isOpen}
                    onClick={() => {
                      setAddingNew(false)
                      setEditingChoreId(isOpen ? null : chore.id)
                    }}
                  >
                    <span className="settings-group-copy">
                      <strong>{chore.name}</strong>
                      <span>{sched}</span>
                    </span>
                    <span className="settings-group-right">
                      <span className="chore-time-pill">{chore.durationMinutes} min</span>
                      <span className={`settings-group-chevron${isOpen ? ' is-open' : ''}`} aria-hidden="true">
                        <ChevronIcon size={16} />
                      </span>
                    </span>
                  </button>
                  {isOpen && (
                    <div className="settings-group-body">
                      <ChoreEditor
                        chore={chore}
                        people={data.people}
                        onSaved={() => setEditingChoreId(null)}
                      />
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      </Sheet>
    </div>
  )
}

function ChoreEditor({
  chore,
  id = chore?.id ?? '',
  name = chore?.name ?? '',
  times = chore?.timesPerWeek ?? 1,
  minutes = chore?.durationMinutes ?? 30,
  people = [],
  onSaved,
}: {
  chore?: Chore
  id?: string
  name?: string
  times?: number
  minutes?: number
  people?: Person[]
  onSaved?: () => void
}) {
  const api = useHousehold()
  const choreObj: Chore = chore ?? {
    id,
    name,
    timesPerWeek: times,
    durationMinutes: minutes,
    sortOrder: 0,
    daysOfWeek: null,
  }
  const initialDays = choreSlots(choreObj)
  const [draft, setDraft] = useState({
    name: choreObj.name,
    days: initialDays,
    minutes: choreObj.durationMinutes,
    assigneeIds: choreObj.assigneeIds ?? [],
  })
  const [confirm, setConfirm] = useState(false)
  return (
    <form
      className="stack"
      style={{ paddingTop: '10px' }}
      onSubmit={(event) => {
        event.preventDefault()
        if (draft.days.length === 0 || !draft.name.trim()) return
        api.updateChore(choreObj.id, {
          name: draft.name,
          timesPerWeek: draft.days.length,
          durationMinutes: draft.minutes,
          daysOfWeek: draft.days,
          assigneeIds: draft.assigneeIds,
        })
        onSaved?.()
      }}
    >
      <label>Name
        <input value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} />
      </label>
      <WeekdayPicker days={draft.days} onChange={(days) => setDraft({ ...draft, days })} />
      <label>Minutes
        <input type="number" min={1} max={480} step={1} value={draft.minutes} onChange={(event) => setDraft({ ...draft, minutes: Number(event.target.value) })} />
      </label>
      <div>
        <p className="kicker" style={{ marginBottom: '4px' }}>Usual assignees</p>
        <PersonMultiChips people={people} value={draft.assigneeIds} onChange={(ids) => setDraft({ ...draft, assigneeIds: ids })} emptyLabel="Anyone" />
      </div>
      <div className="row-actions">
        <button className="btn secondary" type="submit" disabled={draft.days.length === 0 || !draft.name.trim()}>Save</button>
        {confirm ? (
          <>
            <button className="btn danger" type="button" onClick={() => api.removeChore(choreObj.id)}>Remove</button>
            <button className="text-btn" type="button" onClick={() => setConfirm(false)}>Keep</button>
          </>
        ) : <button className="text-btn" type="button" onClick={() => setConfirm(true)}>Remove</button>}
      </div>
    </form>
  )
}

function HoneyDoSection() {
  const api = useHousehold()
  const data = api.data
  const [newTitle, setNewTitle] = useState('')
  const [showDone, setShowDone] = useState(false)

  if (!data) return null

  const label = data.household.honeyDoLabel?.trim() || 'Honey-Do List'
  const items = data.honeyDoItems ?? []
  const openItems = items.filter((item) => !item.done)
  const doneItems = items.filter((item) => item.done)

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault()
    const clean = newTitle.trim()
    if (!clean) return
    const speaker = localStorage.getItem('hearth.speaker')
    const person = data.people.find((p) => p.id === speaker) ?? data.people[0] ?? null
    api.addHoneyDoItem(clean, person?.id ?? null)
    setNewTitle('')
  }

  return (
    <section className="stack" style={{ marginTop: '24px', gap: '12px' }}>
      <div className="section-row">
        <h3 className="subhead" style={{ margin: 0 }}>{label}</h3>
      </div>

      <form className="composer-row" onSubmit={handleAdd}>
        <input
          value={newTitle}
          onChange={(e) => setNewTitle(e.target.value)}
          placeholder={`Add to ${label}...`}
          aria-label="Honey-Do item"
        />
        <button className="btn" type="submit" disabled={!newTitle.trim()}>Add</button>
      </form>

      {openItems.length > 0 && (
        <ul className="stack" style={{ listStyle: 'none', padding: 0, margin: 0, gap: '8px' }}>
          {openItems.map((item) => (
            <HoneyDoItemCard
              key={item.id}
              item={item}
              details={(data.honeyDoDetails ?? []).filter((d) => d.itemId === item.id)}
            />
          ))}
        </ul>
      )}

      {doneItems.length > 0 && (
        <div className="stack" style={{ gap: '8px', marginTop: '4px' }}>
          <div className="section-row">
            <button
              type="button"
              className="text-btn"
              onClick={() => setShowDone((v) => !v)}
            >
              {showDone ? '▾' : '▸'} Done ({doneItems.length})
            </button>
            <button
              type="button"
              className="text-btn"
              onClick={() => api.clearDoneHoneyDoItems()}
            >
              Clear
            </button>
          </div>
          {showDone && (
            <ul className="stack" style={{ listStyle: 'none', padding: 0, margin: 0, gap: '8px' }}>
              {doneItems.map((item) => (
                <HoneyDoItemCard
                  key={item.id}
                  item={item}
                  details={(data.honeyDoDetails ?? []).filter((d) => d.itemId === item.id)}
                />
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  )
}

function AssistantBadge() {
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        padding: '1px 6px',
        borderRadius: '999px',
        background: '#ffe8dc',
        color: '#d4653b',
        fontSize: '0.7rem',
        fontWeight: 800,
        marginLeft: '6px',
        letterSpacing: '0.02em',
      }}
    >
      Assistant
    </span>
  )
}

function HoneyDoItemCard({ item, details }: { item: HoneyDoItem; details: HoneyDoDetail[] }) {
  const api = useHousehold()
  const [expanded, setExpanded] = useState(false)
  const [showAddPart, setShowAddPart] = useState(false)
  const [showAddLink, setShowAddLink] = useState(false)

  const parts = details.filter((d) => d.kind === 'part')
  const links = details.filter((d) => d.kind === 'link')
  const noteDetails = details.filter((d) => d.kind === 'note')

  const hasNotes = Boolean(item.notes?.trim()) || noteDetails.length > 0

  return (
    <li className={`card ${item.done ? 'is-done' : ''}`} style={{ padding: '12px 14px', margin: 0 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
        <input
          type="checkbox"
          checked={item.done}
          onChange={() => {
            navigator.vibrate?.(8)
            api.toggleHoneyDoItem(item.id)
          }}
        />
        <div
          style={{ flex: 1, minWidth: 0, cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: '4px' }}
          onClick={() => setExpanded((v) => !v)}
        >
          <span
            className={item.done ? 'struck' : ''}
            style={{ fontWeight: 700, fontSize: '0.95rem', wordBreak: 'break-word' }}
          >
            {item.title}
          </span>
          {!expanded && (parts.length > 0 || links.length > 0 || hasNotes) && (
            <div className="honeydo-badges">
              {parts.length > 0 && <span className="honeydo-badge">{parts.length} {parts.length === 1 ? 'part' : 'parts'}</span>}
              {links.length > 0 && <span className="honeydo-badge">{links.length} {links.length === 1 ? 'link' : 'links'}</span>}
              {hasNotes && <span className="honeydo-badge">Note</span>}
            </div>
          )}
        </div>
        <button
          type="button"
          className="text-btn"
          onClick={() => setExpanded((v) => !v)}
          aria-label={expanded ? 'Collapse' : 'Expand'}
          style={{ padding: '4px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            style={{ transform: expanded ? 'rotate(90deg)' : 'none', transition: 'transform 0.15s ease' }}
          >
            <polyline points="9 18 15 12 9 6" />
          </svg>
        </button>
      </div>

      {expanded && (
        <div className="stack" style={{ marginTop: '12px', paddingTop: '12px', borderTop: '1px solid rgba(0,0,0,0.08)', gap: '12px' }}>
          <div>
            <label style={{ fontSize: '0.85rem', fontWeight: 700, color: 'var(--soft)', display: 'block', marginBottom: '4px' }}>
              Notes
            </label>
            <textarea
              key={item.id + item.notes}
              defaultValue={item.notes}
              onBlur={(e) => {
                if (e.target.value !== item.notes) {
                  api.updateHoneyDoNotes(item.id, e.target.value)
                }
              }}
              placeholder="Add notes, dimensions, or details…"
              rows={2}
              style={{ width: '100%', resize: 'vertical' }}
            />
          </div>

          <div>
            <div className="section-row" style={{ marginBottom: '6px' }}>
              <h4 style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--soft)', margin: 0, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                Parts {parts.length > 0 && `(${parts.length})`}
              </h4>
              <button
                type="button"
                className="text-btn"
                onClick={() => setShowAddPart((v) => !v)}
                style={{ fontSize: '0.85rem' }}
              >
                {showAddPart ? 'Cancel' : '+ Add part'}
              </button>
            </div>
            {parts.length > 0 && (
              <ul className="stack" style={{ listStyle: 'none', padding: 0, margin: '0 0 8px 0', gap: '6px' }}>
                {parts.map((part) => {
                  const buyUrl = part.whereToBuy ? safeHttpUrl(part.whereToBuy) : null
                  return (
                    <li
                      key={part.id}
                      style={{
                        padding: '8px 10px',
                        borderRadius: '8px',
                        background: 'rgba(0,0,0,0.03)',
                        fontSize: '0.9rem',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', flexWrap: 'wrap', gap: '4px' }}>
                        <strong>{part.partName}</strong>
                        {part.partNumber && (
                          <span className="meta" style={{ fontSize: '0.8rem' }}>
                            Part #: {part.partNumber}
                          </span>
                        )}
                      </div>
                      {part.whereToBuy && (
                        <div style={{ fontSize: '0.85rem', marginTop: '2px' }}>
                          <span className="meta">Where to buy: </span>
                          {buyUrl ? (
                            <a href={buyUrl} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--leaf)', textDecoration: 'underline' }}>
                              {part.whereToBuy}
                            </a>
                          ) : (
                            <span>{part.whereToBuy}</span>
                          )}
                        </div>
                      )}
                      <div style={{ fontSize: '0.78rem', color: 'var(--soft)', marginTop: '4px', display: 'flex', alignItems: 'center' }}>
                        <span>added by {part.addedByName || (part.addedByType === 'assistant' ? (api.data?.household.assistantName || 'House Pip') : 'Family')}</span>
                        {part.addedByType === 'assistant' && <AssistantBadge />}
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
            {showAddPart && (
              <AddPartForm itemId={item.id} onDone={() => setShowAddPart(false)} />
            )}
          </div>

          <div>
            <div className="section-row" style={{ marginBottom: '6px' }}>
              <h4 style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--soft)', margin: 0, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                How-to links {links.length > 0 && `(${links.length})`}
              </h4>
              <button
                type="button"
                className="text-btn"
                onClick={() => setShowAddLink((v) => !v)}
                style={{ fontSize: '0.85rem' }}
              >
                {showAddLink ? 'Cancel' : '+ Add link'}
              </button>
            </div>
            {links.length > 0 && (
              <ul className="stack" style={{ listStyle: 'none', padding: 0, margin: '0 0 8px 0', gap: '6px' }}>
                {links.map((link) => {
                  const href = link.url ? (safeHttpUrl(link.url) ?? (link.url.startsWith('http') ? link.url : `https://${link.url}`)) : '#'
                  return (
                    <li
                      key={link.id}
                      style={{
                        padding: '8px 10px',
                        borderRadius: '8px',
                        background: 'rgba(0,0,0,0.03)',
                        fontSize: '0.9rem',
                      }}
                    >
                      <div>
                        <a
                          href={href}
                          target="_blank"
                          rel="noopener noreferrer"
                          style={{ color: 'var(--leaf)', textDecoration: 'underline', fontWeight: 600, wordBreak: 'break-word' }}
                        >
                          {link.linkTitle?.trim() || link.url}
                        </a>
                      </div>
                      <div style={{ fontSize: '0.78rem', color: 'var(--soft)', marginTop: '4px', display: 'flex', alignItems: 'center' }}>
                        <span>added by {link.addedByName || (link.addedByType === 'assistant' ? (api.data?.household.assistantName || 'House Pip') : 'Family')}</span>
                        {link.addedByType === 'assistant' && <AssistantBadge />}
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
            {showAddLink && (
              <AddLinkForm itemId={item.id} onDone={() => setShowAddLink(false)} />
            )}
          </div>

          {noteDetails.length > 0 && (
            <div>
              <h4 style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--soft)', margin: '0 0 6px 0', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                Detail Notes ({noteDetails.length})
              </h4>
              <ul className="stack" style={{ listStyle: 'none', padding: 0, margin: 0, gap: '6px' }}>
                {noteDetails.map((note) => (
                  <li
                    key={note.id}
                    style={{
                      padding: '8px 10px',
                      borderRadius: '8px',
                      background: 'rgba(0,0,0,0.03)',
                      fontSize: '0.9rem',
                    }}
                  >
                    <p style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{note.body}</p>
                    <div style={{ fontSize: '0.78rem', color: 'var(--soft)', marginTop: '4px', display: 'flex', alignItems: 'center' }}>
                      <span>added by {note.addedByName || (note.addedByType === 'assistant' ? (api.data?.household.assistantName || 'House Pip') : 'Family')}</span>
                      {note.addedByType === 'assistant' && <AssistantBadge />}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </li>
  )
}

function AddPartForm({ itemId, onDone }: { itemId: string; onDone: () => void }) {
  const api = useHousehold()
  const [partName, setPartName] = useState('')
  const [partNumber, setPartNumber] = useState('')
  const [whereToBuy, setWhereToBuy] = useState('')

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!partName.trim()) return
    const speaker = localStorage.getItem('hearth.speaker')
    const person = api.data?.people.find((p) => p.id === speaker) ?? api.data?.people[0] ?? null
    api.addHoneyDoDetail({
      itemId,
      kind: 'part',
      partName: partName.trim(),
      partNumber: partNumber.trim() || null,
      whereToBuy: whereToBuy.trim() || null,
      addedByType: 'person',
      personId: person?.id ?? null,
      addedByName: person?.name ?? 'Family',
    })
    onDone()
  }

  return (
    <form className="card stack" onSubmit={handleSubmit} style={{ background: '#fdfbf7', border: '1px dashed var(--line, #e2d9cd)', padding: '10px', gap: '8px' }}>
      <label style={{ fontSize: '0.85rem' }}>Part name
        <input value={partName} onChange={(e) => setPartName(e.target.value)} placeholder="e.g. O-ring #15" required />
      </label>
      <div className="split-fields">
        <label style={{ fontSize: '0.85rem' }}>Part # (optional)
          <input value={partNumber} onChange={(e) => setPartNumber(e.target.value)} placeholder="e.g. 1222" />
        </label>
        <label style={{ fontSize: '0.85rem' }}>Where to buy (store or URL)
          <input value={whereToBuy} onChange={(e) => setWhereToBuy(e.target.value)} placeholder="e.g. Ace Hardware or https://…" />
        </label>
      </div>
      <div className="row-actions">
        <button className="btn" type="submit">Add part</button>
        <button className="text-btn" type="button" onClick={onDone}>Cancel</button>
      </div>
    </form>
  )
}

function AddLinkForm({ itemId, onDone }: { itemId: string; onDone: () => void }) {
  const api = useHousehold()
  const [linkTitle, setLinkTitle] = useState('')
  const [url, setUrl] = useState('')

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!url.trim()) return
    const speaker = localStorage.getItem('hearth.speaker')
    const person = api.data?.people.find((p) => p.id === speaker) ?? api.data?.people[0] ?? null
    api.addHoneyDoDetail({
      itemId,
      kind: 'link',
      linkTitle: linkTitle.trim() || null,
      url: url.trim(),
      addedByType: 'person',
      personId: person?.id ?? null,
      addedByName: person?.name ?? 'Family',
    })
    onDone()
  }

  return (
    <form className="card stack" onSubmit={handleSubmit} style={{ background: '#fdfbf7', border: '1px dashed var(--line, #e2d9cd)', padding: '10px', gap: '8px' }}>
      <label style={{ fontSize: '0.85rem' }}>Title (optional)
        <input value={linkTitle} onChange={(e) => setLinkTitle(e.target.value)} placeholder="e.g. Repair tutorial video" />
      </label>
      <label style={{ fontSize: '0.85rem' }}>URL
        <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…" inputMode="url" required />
      </label>
      <div className="row-actions">
        <button className="btn" type="submit">Add link</button>
        <button className="text-btn" type="button" onClick={onDone}>Cancel</button>
      </div>
    </form>
  )
}
