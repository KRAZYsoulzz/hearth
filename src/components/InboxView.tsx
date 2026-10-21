import { useEffect, useRef, useState, type FormEvent } from 'react'
import { combineLocal, formatDue, formatStamp, splitLocal, todayISO } from '../dates.ts'
import { repeatLabel } from '../schedule.ts'
import { useHousehold } from '../state/HouseholdContext.tsx'
import type { MessageAddressee, Reminder, Repeat } from '../types.ts'
import { PersonChips, Sheet } from './bits.tsx'
import { Face, PersonMark } from './Face.tsx'

export function InboxView({ active }: { active: boolean }) {
  const api = useHousehold()
  const data = api.data
  const [speaker, setSpeaker] = useState<string | null>(() => localStorage.getItem('hearth.speaker'))
  const [addressee, setAddressee] = useState<MessageAddressee>(() => {
    const saved = localStorage.getItem('hearth.addressee')
    return saved === 'pip' ? 'pip' : 'house_pip'
  })
  const [text, setText] = useState('')
  const [showDone, setShowDone] = useState(false)
  const [draft, setDraft] = useState<ReminderDraft | null>(null)
  const threadRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (active) api.markPipSeen()
  }, [active, api])
  useEffect(() => {
    const el = threadRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [active, data?.messages.length])
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    if (params.get('compose') !== 'reminder') return
    setDraft(blankReminder())
    params.delete('compose')
    const query = params.toString()
    window.history.replaceState(null, '', `${window.location.pathname}${query ? `?${query}` : ''}#inbox`)
  }, [])
  if (!data) return null
  const people = [...data.people].sort((a, b) => a.sortOrder - b.sortOrder)
  const chosen = speaker && people.some((person) => person.id === speaker) ? speaker : people[0]?.id ?? null
  const open = data.reminders.filter((reminder) => !reminder.done).sort((a, b) => a.dueAt.localeCompare(b.dueAt))
  const done = data.reminders.filter((reminder) => reminder.done).sort((a, b) => (b.completedAt ?? '').localeCompare(a.completedAt ?? ''))
  return (
    <div className="stack inbox">
      <div className="section-row">
        <h2>Family board</h2>
        <button className="btn secondary" type="button" onClick={() => setDraft(blankReminder())}>Reminder</button>
      </div>
      <section>
        <h3 className="subhead">Reminders</h3>
        {open.length === 0 && <p className="quiet">No open reminders. Add one for a gym bag, a pickup, or anything the day should not forget.</p>}
        {open.map((reminder) => <ReminderCard key={reminder.id} reminder={reminder} onEdit={() => setDraft(fromReminder(reminder))} />)}
        {done.length > 0 && <button className="text-btn" type="button" onClick={() => setShowDone((value) => !value)}>{showDone ? 'Hide done' : `Show done (${done.length})`}</button>}
        {showDone && done.map((reminder) => <ReminderCard key={reminder.id} reminder={reminder} onEdit={() => setDraft(fromReminder(reminder))} />)}
      </section>
      <section className="inbox-messages-card">
        <div className="inbox-messages-head">
          <div>
            <h3 className="subhead">Household Chat</h3>
            <p className="meta">Leave a note for {data.household.assistantName || 'House Pip'} or the family</p>
          </div>
          <div className="chips" role="group" aria-label="Addressing">
            <button
              type="button"
              className="chip inbox-bot-pill"
              aria-pressed={addressee === 'house_pip'}
              onClick={() => {
                setAddressee('house_pip')
                localStorage.setItem('hearth.addressee', 'house_pip')
              }}
            >
              <Face avatar="pip" color="#e8895a" size={20} />
              {data.household.assistantName || 'House Pip'}
            </button>
            <button
              type="button"
              className="chip inbox-bot-pill"
              aria-pressed={addressee === 'pip'}
              onClick={() => {
                setAddressee('pip')
                localStorage.setItem('hearth.addressee', 'pip')
              }}
            >
              <Face avatar="pip" color="#e8895a" size={20} />
              Pip
            </button>
          </div>
        </div>
        {data.messages.length === 0 ? (
          <div className="thread-empty">
            <Face avatar="pip" color="#e8895a" size={38} />
            <strong>The board is quiet</strong>
            <p className="meta">Ask {data.household.assistantName || 'House Pip'} to plan dinner, add to groceries, or leave a note for the house.</p>
          </div>
        ) : (
          <div ref={threadRef} className="thread">
            {data.messages.map((message) => {
              const person = data.people.find((item) => item.id === message.personId)
              const pip = message.authorKind === 'assistant'
              const name = pip ? (message.authorLabel || data.household.assistantName || 'House Pip') : (person?.name ?? message.authorLabel)
              return (
                <article key={message.id} className={`bubble-row ${pip ? 'is-pip' : 'is-person'}`}>
                  <div className="bubble-avatar">
                    {pip ? <Face avatar="pip" color="#e8895a" size={26} /> : <PersonMark person={person} size={26} />}
                  </div>
                  <div
                    className={`bubble ${pip ? 'pip' : 'person'}`}
                    style={pip ? undefined : { borderLeft: `3.5px solid ${person?.color ?? '#e8895a'}` }}
                  >
                    <div className="bubble-top">
                      <strong className="bubble-author">
                        {name}
                        {!pip && message.addressee === 'pip' && (
                          <span className="bubble-time"> to Pip</span>
                        )}
                      </strong>
                      <time className="bubble-time" dateTime={message.createdAt}>{formatStamp(message.createdAt)}</time>
                    </div>
                    <p className="bubble-body">{message.body}</p>
                    {!pip && (
                      <div className="bubble-meta">
                        <button
                          className={`status status-${message.status}`}
                          type="button"
                          onClick={() => api.setMessageStatus(message.id, nextStatus(message.status))}
                          aria-label={`Status ${message.status}`}
                        >
                          {message.status === 'handled' ? '✓ Handled' : message.status === 'seen' ? 'Seen' : 'New'}
                        </button>
                      </div>
                    )}
                  </div>
                </article>
              )
            })}
          </div>
        )}
        <form className="composer" onSubmit={(event) => {
          event.preventDefault()
          if (!chosen) return
          api.sendMessage(chosen, text, addressee)
          setText('')
          localStorage.setItem('hearth.speaker', chosen)
        }}>
          <div className="composer-who">
            <span className="kicker">Posting as</span>
            <PersonChips people={people} value={chosen} onChange={(id) => { if (id) { setSpeaker(id); localStorage.setItem('hearth.speaker', id) } }} />
          </div>
          <div className="composer-row">
            <input
              value={text}
              onChange={(event) => setText(event.target.value)}
              placeholder={!chosen ? 'Add a person first' : addressee === 'pip' ? 'Message Pip…' : `Message ${data.household.assistantName || 'House Pip'} or the family…`}
              aria-label="Message"
            />
            <button className="btn" type="submit" disabled={!chosen || !text.trim()}>Send</button>
          </div>
        </form>
      </section>
      <Sheet open={Boolean(draft)} title={draft?.id ? 'Edit reminder' : 'New reminder'} onClose={() => setDraft(null)}>
        {draft && <ReminderForm key={draft.id ?? 'new'} draft={draft} setDraft={setDraft} onClose={() => setDraft(null)} />}
      </Sheet>
    </div>
  )
}

function ReminderCard({ reminder, onEdit }: { reminder: Reminder; onEdit: () => void }) {
  const api = useHousehold()
  const person = api.data?.people.find((item) => item.id === reminder.personId)
  const overdue = !reminder.done && new Date(reminder.dueAt).getTime() < Date.now()
  return (
    <article className={`card reminder ${reminder.done ? 'is-done' : ''} ${overdue ? 'is-overdue' : ''}`}>
      <div>
        <p className="kicker">{reminder.done ? 'Done' : overdue ? 'Overdue' : repeatLabel(reminder.repeat)}</p>
        <h3>{reminder.body}</h3>
        <p className="meta face-line">{formatDue(reminder.dueAt)}{person ? <><PersonMark person={person} size={22} />{person.name}</> : null}</p>
      </div>
      <div className="row-actions">
        {reminder.done ? (
          <button className="btn secondary" type="button" onClick={() => api.reopenReminder(reminder.id)}>Undo</button>
        ) : (
          <button className="btn" type="button" onClick={() => { api.completeReminder(reminder.id); api.setStatus(`${reminder.body} is done.`) }}>Done</button>
        )}
        <button className="text-btn" type="button" onClick={onEdit}>Edit</button>
      </div>
    </article>
  )
}

type ReminderDraft = { id?: string; body: string; date: string; time: string; personId: string | null; repeat: Repeat }

function blankReminder(): ReminderDraft {
  const now = new Date()
  const hour = Math.min(23, now.getHours() + 1)
  return { body: '', date: todayISO(), time: `${String(hour).padStart(2, '0')}:00`, personId: null, repeat: 'none' }
}

function fromReminder(reminder: Reminder): ReminderDraft {
  const parts = splitLocal(reminder.dueAt)
  return { id: reminder.id, body: reminder.body, date: parts.date, time: parts.time, personId: reminder.personId, repeat: reminder.repeat }
}

function ReminderForm({ draft, setDraft, onClose }: { draft: ReminderDraft; setDraft: (draft: ReminderDraft | null) => void; onClose: () => void }) {
  const api = useHousehold()
  const people = api.data?.people ?? []
  const [error, setError] = useState('')
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const body = form.reminder.value
    const date = form.dueDate.value
    const time = form.dueTime.value
    const repeatValue = form.repeat.value
    const repeat: Repeat = repeatValue === 'daily' || repeatValue === 'weekly' ? repeatValue : 'none'
    if (!body.trim() || !date || !time) {
      setError('Add the reminder, a date, and a time.')
      return
    }
    api.saveReminder({
      id: draft.id,
      body,
      dueAt: combineLocal(date, time),
      personId: draft.personId,
      repeat,
    })
    onClose()
  }
  return (
    <form className="stack" onSubmit={save}>
      <label>Reminder
        <input name="reminder" defaultValue={draft.body} placeholder="Pack the gym bag" />
      </label>
      <div className="split-fields">
        <label>Date
          <input name="dueDate" type="date" defaultValue={draft.date} />
        </label>
        <label>Time
          <input name="dueTime" type="time" defaultValue={draft.time} />
        </label>
      </div>
      <p className="kicker">Who, if anyone</p>
      <PersonChips people={people} value={draft.personId} onChange={(personId) => setDraft({ ...draft, personId })} allowClear emptyLabel="Anyone" />
      <label>Repeat
        <select name="repeat" defaultValue={draft.repeat}>
          <option value="none">Does not repeat</option>
          <option value="daily">Daily</option>
          <option value="weekly">Weekly</option>
        </select>
      </label>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="row-actions">
        <button className="btn" type="submit">Save reminder</button>
        {draft.id && <button className="btn danger" type="button" onClick={() => { api.removeReminder(draft.id!); onClose() }}>Remove</button>}
      </div>
    </form>
  )
}

function nextStatus(status: 'new' | 'seen' | 'handled'): 'new' | 'seen' | 'handled' {
  if (status === 'new') return 'seen'
  if (status === 'seen') return 'handled'
  return 'new'
}
