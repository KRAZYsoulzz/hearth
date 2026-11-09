import { useState } from 'react'
import { addDays, formatDayHeading } from '../dates.ts'
import { useHousehold } from '../state/HouseholdContext.tsx'
import { ChoreCard, Empty, PersonMultiChips, Sheet } from './bits.tsx'
import type { Person } from '../types.ts'
import { WeekBar, type DayMark } from './WeekBar.tsx'

export function ChoresView({ weekStart, selected, today, onSelect, onShift, onToday, onCelebrate }: { weekStart: string; selected: string; today: string; onSelect: (iso: string) => void; onShift: (dir: -1 | 1) => void; onToday: () => void; onCelebrate: (name: string) => void }) {
  const api = useHousehold()
  const data = api.data
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState<{ name: string; times: number; minutes: number; assigneeIds: string[] }>({ name: '', times: 1, minutes: 30, assigneeIds: [] })
  if (!data) return null
  const days = Array.from({ length: 7 }, (_, index) => addDays(weekStart, index))
  const marks: Record<string, DayMark> = {}
  for (const day of days) {
    const items = data.instances.filter((item) => item.date === day)
    marks[day] = { count: items.length, done: items.length > 0 && items.every((item) => item.status === 'done') }
  }
  const dayItems = data.instances.filter((item) => item.date === selected)
  const core = days
  const coreEmpty = !data.instances.some((item) => core.includes(item.date))
  const available = data.chores.filter((chore) => !dayItems.some((item) => item.choreId === chore.id))
  const catchUp = selected === addDays(weekStart, 6)
  return (
    <div className="stack">
      <WeekBar start={weekStart} selected={selected} today={today} marks={marks} onSelect={onSelect} onShift={onShift} onToday={onToday} />
      <div className="section-row">
        <h2>{formatDayHeading(selected)}</h2>
        <button className="text-btn" type="button" onClick={() => setOpen(true)}>Repeating chores</button>
      </div>
      {coreEmpty && <button className="btn secondary" type="button" onClick={() => api.planWeek(weekStart)}>Lay out the usual chores</button>}
      {dayItems.length === 0 && (
        <Empty title={catchUp ? 'Open for catch-up' : 'Nothing planned'} body={catchUp ? 'Saturday can hold whatever slipped earlier in the week.' : 'Add a repeating chore to this day, or leave it quiet.'} />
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
              api.setInstance(instance.id, { status })
              if (status === 'done' && instance.status !== 'done') onCelebrate(chore.name)
            }}
            onRemove={() => api.removeInstance(instance.id)}
          />
        )
      })}
      <h3 className="subhead">Add to this day</h3>
      {available.length === 0 && <p className="quiet">Everything repeating is already on this day.</p>}
      <div className="chips">
        {available.map((chore) => (
          <button key={chore.id} className="chip" type="button" onClick={() => api.addInstance(chore.id, selected, chore.assigneeIds)}>{chore.name}</button>
        ))}
      </div>
      <Sheet open={open} title="Repeating chores" onClose={() => setOpen(false)}>
        <form className="stack" onSubmit={(event) => { event.preventDefault(); api.addChore({ name: draft.name, timesPerWeek: draft.times, durationMinutes: draft.minutes, assigneeIds: draft.assigneeIds }); setDraft({ name: '', times: 1, minutes: 30, assigneeIds: [] }) }}>
          <label>New chore
            <input value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} placeholder="Water plants" />
          </label>
          <div className="split-fields">
            <label>Times a week
              <input type="number" min={1} max={14} value={draft.times} onChange={(event) => setDraft({ ...draft, times: Number(event.target.value) })} />
            </label>
            <label>Minutes
              <input type="number" min={1} max={480} step={1} value={draft.minutes} onChange={(event) => setDraft({ ...draft, minutes: Number(event.target.value) })} />
            </label>
          </div>
          <div>
            <p className="kicker" style={{ marginBottom: '4px' }}>Usual assignees</p>
            <PersonMultiChips people={data.people} value={draft.assigneeIds} onChange={(ids) => setDraft({ ...draft, assigneeIds: ids })} emptyLabel="Anyone" />
          </div>
          <button className="btn" type="submit">Add chore</button>
        </form>
        {data.chores.map((chore) => <ChoreEditor key={chore.id} id={chore.id} name={chore.name} times={chore.timesPerWeek} minutes={chore.durationMinutes} assigneeIds={chore.assigneeIds} people={data.people} />)}
      </Sheet>
    </div>
  )
}

function ChoreEditor({ id, name, times, minutes, assigneeIds = [], people }: { id: string; name: string; times: number; minutes: number; assigneeIds?: string[]; people: Person[] }) {
  const api = useHousehold()
  const [draft, setDraft] = useState({ name, times, minutes, assigneeIds })
  const [confirm, setConfirm] = useState(false)
  return (
    <form className="card" onSubmit={(event) => { event.preventDefault(); api.updateChore(id, { name: draft.name, timesPerWeek: draft.times, durationMinutes: draft.minutes, assigneeIds: draft.assigneeIds }) }}>
      <label>Name
        <input value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} />
      </label>
      <div className="split-fields">
        <label>Times a week
          <input type="number" min={1} max={14} value={draft.times} onChange={(event) => setDraft({ ...draft, times: Number(event.target.value) })} />
        </label>
        <label>Minutes
          <input type="number" min={1} max={480} step={1} value={draft.minutes} onChange={(event) => setDraft({ ...draft, minutes: Number(event.target.value) })} />
        </label>
      </div>
      <div>
        <p className="kicker" style={{ marginBottom: '4px' }}>Usual assignees</p>
        <PersonMultiChips people={people} value={draft.assigneeIds} onChange={(ids) => setDraft({ ...draft, assigneeIds: ids })} emptyLabel="Anyone" />
      </div>
      <div className="row-actions">
        <button className="btn secondary" type="submit">Save</button>
        {confirm ? (
          <>
            <button className="btn danger" type="button" onClick={() => api.removeChore(id)}>Remove</button>
            <button className="text-btn" type="button" onClick={() => setConfirm(false)}>Keep</button>
          </>
        ) : <button className="text-btn" type="button" onClick={() => setConfirm(true)}>Remove</button>}
      </div>
    </form>
  )
}
