import { useEffect, useState } from 'react'
import { addDays, formatClock, formatDue, formatLong } from '../dates.ts'
import { dueChoresOn } from '../lib/dueChores.ts'
import { dueReminders, eventsOnDate, formatSpan, recipeTiming, repeatLabel, safeHttpUrl, visibleNotes } from '../schedule.ts'
import { filterHiddenEvents } from '../lib/hiddenEvents.ts'
import { useHousehold } from '../state/HouseholdContext.tsx'
import type { ChoreInstance, Data, Meal, NavTab, Reminder, Repeat } from '../types.ts'
import { ChoreCard, CooksLine, Empty, PersonChips, Sheet } from './bits.tsx'
import { PersonMark } from './Face.tsx'
import { FormattedNote } from './FormattedNote.tsx'
import { WeatherCard } from './WeatherCard.tsx'
import { RecipeSheet } from './RecipeCard.tsx'
import { blank, EventForm, fromEvent, type Draft } from './WeekView.tsx'

export function choresForToday(
  data: Pick<Data, 'chores' | 'instances'>,
  today: string,
  filterPersonId: string | null = null,
): ChoreInstance[] {
  const { instances: allChores } = dueChoresOn(data, today)
  // A person filter shows only chores assigned to that person; unassigned chores get the "Anyone" section.
  return filterPersonId
    ? allChores.filter((item) => item.assigneeIds.includes(filterPersonId))
    : allChores
}

function defaultDueLocal(): string {
  const d = new Date()
  d.setHours(d.getHours() + 1, 0, 0, 0)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

const PERSON_FILTER_KEY = 'hearth.personFilter'

function readSavedPersonFilter(): string | null {
  try {
    if (typeof localStorage === 'undefined') return null
    return localStorage.getItem(PERSON_FILTER_KEY) || null
  } catch {
    return null
  }
}

function savePersonFilter(id: string | null) {
  try {
    if (typeof localStorage === 'undefined') return
    if (id) localStorage.setItem(PERSON_FILTER_KEY, id)
    else localStorage.removeItem(PERSON_FILTER_KEY)
  } catch {
    // ignore
  }
}

export function TodayView({
  today,
  onOpen,
  onCelebrate,
  initialComposeReminder = false,
  onComposeHandled,
}: {
  today: string
  onOpen: (tab: NavTab) => void
  onCelebrate: (name: string) => void
  initialComposeReminder?: boolean
  onComposeHandled?: () => void
}) {
  const api = useHousehold()
  const data = api.data
  const [recipeMeal, setRecipeMeal] = useState<Meal | null>(null)
  const [draftEvent, setDraftEvent] = useState<Draft | null>(null)
  const [rawFilterPersonId, setRawFilterPersonId] = useState<string | null>(readSavedPersonFilter)
  const [addingReminder, setAddingReminder] = useState(initialComposeReminder)
  const [remBody, setRemBody] = useState('')
  const [remDue, setRemDue] = useState(() => defaultDueLocal())
  const [remPersonId, setRemPersonId] = useState<string | null>(null)
  const [remRepeat, setRemRepeat] = useState<Repeat>('none')

  useEffect(() => {
    if (initialComposeReminder) {
      setAddingReminder(true)
      onComposeHandled?.()
    }
  }, [initialComposeReminder, onComposeHandled])

  const setFilterPersonId = (id: string | null) => {
    setRawFilterPersonId(id)
    savePersonFilter(id)
  }

  if (!data) return null
  const people = [...data.people].sort((a, b) => a.sortOrder - b.sortOrder)
  const activePerson = rawFilterPersonId ? people.find((p) => p.id === rawFilterPersonId) ?? null : null
  const filterPersonId = activePerson?.id ?? null

  const notes = visibleNotes(data.notes, today)
  const { instances: allChores } = dueChoresOn(data, today)
  const chores = choresForToday(data, today, filterPersonId)
  // With a person filter, unassigned chores show in their own "Anyone" section.
  const unassignedChores = filterPersonId
    ? allChores.filter((item) => item.assigneeIds.length === 0)
    : []
  const done = chores.filter((item) => item.status === 'done').length
  const unassignedDone = unassignedChores.filter((item) => item.status === 'done').length

  const yesterday = addDays(today, -1)
  const todayChoreIds = new Set(allChores.map((item) => item.choreId))
  const allCarriedChores = data.instances.filter(
    (item) => item.date === yesterday && item.status !== 'done' && !todayChoreIds.has(item.choreId)
  )
  const carriedChores = filterPersonId
    ? allCarriedChores.filter((item) => item.assigneeIds.includes(filterPersonId))
    : allCarriedChores
  const carriedUnassignedChores = filterPersonId
    ? allCarriedChores.filter((item) => item.assigneeIds.length === 0)
    : []

  const allMeals = data.meals.filter((meal) => meal.date === today)
  const meals = filterPersonId
    ? allMeals.filter((meal) => meal.cookIds.length === 0 || meal.cookIds.includes(filterPersonId))
    : allMeals

  const allEvents = filterHiddenEvents(eventsOnDate(data.events, today))
  const events = filterPersonId
    ? allEvents.filter((event) => !event.personId || event.personId === filterPersonId)
    : allEvents

  const allReminders = dueReminders(data.reminders, today, data.household.timezone)
  const reminders = filterPersonId
    ? allReminders.filter((rem) => !rem.personId || rem.personId === filterPersonId)
    : allReminders

  function handleMoveChoreToToday(yesterdayInstanceId: string, choreId: string, assigneeIds: string[]) {
    if (api.moveInstanceToDate) {
      api.moveInstanceToDate(yesterdayInstanceId, today)
    } else {
      api.removeInstance(yesterdayInstanceId)
      api.addInstance(choreId, today, assigneeIds)
    }
  }

  function handleSnoozeReminder(reminder: Reminder, mode: '1h' | 'tomorrow') {
    let nextDue: Date
    if (mode === '1h') {
      nextDue = new Date(Date.now() + 60 * 60 * 1000)
    } else {
      const tomorrowIso = addDays(today, 1)
      nextDue = new Date(`${tomorrowIso}T08:00:00`)
    }
    api.saveReminder({
      id: reminder.id,
      body: reminder.body,
      dueAt: nextDue.toISOString(),
      personId: reminder.personId,
      repeat: reminder.repeat,
    })
  }

  return (
    <div className="stack">
      {people.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <ul className="legend" style={{ padding: '0 0 2px', margin: 0 }}>
            {people.map((person) => {
              const selected = filterPersonId === person.id
              return (
                <li key={person.id}>
                  <button
                    type="button"
                    onClick={() => setFilterPersonId(selected ? null : person.id)}
                    aria-pressed={selected}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                      padding: '4px 10px 4px 5px',
                      borderRadius: '999px',
                      border: selected ? `2px solid ${person.color}` : '1px solid transparent',
                      background: selected ? '#fff6df' : 'transparent',
                      fontWeight: selected ? 800 : 600,
                      cursor: 'pointer',
                    }}
                  >
                    <PersonMark person={person} size={34} bob={selected} />
                    <span>{person.name}</span>
                  </button>
                </li>
              )
            })}
          </ul>
          {activePerson && (
            <div className="section-row" style={{ padding: '2px 4px' }}>
              <span className="meta">
                Showing <strong>{activePerson.name}&apos;s</strong> schedule &amp; tasks
              </span>
              <button className="text-btn" type="button" onClick={() => setFilterPersonId(null)}>
                Show everyone
              </button>
            </div>
          )}
        </div>
      )}
      <p className="date-line">{formatLong(today)}</p>
      <WeatherCard
        householdId={data.household.id}
        locationKey={`${data.household.locationName ?? ''}|${data.household.latitude ?? ''}|${data.household.longitude ?? ''}|${data.household.timezone ?? ''}`}
      />
      <section>
        <h2>From {data.household.assistantName || 'House Pip'}</h2>
        {notes.length === 0 && <Empty title="No morning note yet" body="When the house is connected, Pip can leave a debrief or a heads-up if the day bumps into itself." />}
        {notes.map((note) => (
          <article key={note.id} className={`note note-${note.noteType}`}>
            <p className="kicker">{note.noteType === 'debrief' ? 'Morning note' : note.noteType === 'conflict' ? 'Heads up' : 'Note'}</p>
            <h3>{note.title}</h3>
            <FormattedNote body={note.body} title={note.title} />
            <button className="text-btn" type="button" onClick={() => api.dismissNote(note.id)}>Dismiss</button>
          </article>
        ))}
      </section>
      <section>
        <div className="section-row">
          <h2>Reminders</h2>
          <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
            <button
              className="text-btn"
              type="button"
              onClick={() => {
                setRemDue(defaultDueLocal())
                setRemPersonId(filterPersonId)
                setAddingReminder((v) => !v)
              }}
            >
              {addingReminder ? 'Cancel' : '+ Reminder'}
            </button>
            <button className="text-btn" type="button" onClick={() => onOpen('inbox')}>Board</button>
          </div>
        </div>
        {addingReminder && (
          <form
            className="card stack"
            onSubmit={(e) => {
              e.preventDefault()
              if (!remBody.trim()) return
              api.saveReminder({
                body: remBody.trim(),
                dueAt: new Date(remDue).toISOString(),
                personId: remPersonId,
                repeat: remRepeat,
              })
              setRemBody('')
              setAddingReminder(false)
            }}
          >
            <label>
              What to remember
              <input
                value={remBody}
                onChange={(e) => setRemBody(e.target.value)}
                placeholder="Take out the trash, call dentist..."
                autoFocus
                required
              />
            </label>
            <div className="split-fields">
              <label>
                When
                <input type="datetime-local" value={remDue} onChange={(e) => setRemDue(e.target.value)} required />
              </label>
              <label>
                Repeat
                <select value={remRepeat} onChange={(e) => setRemRepeat(e.target.value as Repeat)}>
                  <option value="none">Once</option>
                  <option value="daily">Daily</option>
                  <option value="weekly">Weekly</option>
                </select>
              </label>
            </div>
            <p className="kicker">For who?</p>
            <PersonChips people={people} value={remPersonId} onChange={setRemPersonId} allowClear emptyLabel="Everyone" />
            <button className="btn" type="submit">Save reminder</button>
          </form>
        )}
        {reminders.length === 0 && !addingReminder && <p className="quiet">Nothing due today.</p>}
        {reminders.map((reminder) => {
          const person = data.people.find((item) => item.id === reminder.personId)
          const overdue = new Date(reminder.dueAt).getTime() < Date.now()
          return (
            <article key={reminder.id} className={`card reminder ${overdue ? 'is-overdue' : ''}`} style={{ flexDirection: 'column', alignItems: 'stretch', gap: '10px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '10px' }}>
                <div>
                  <p className="kicker">{overdue ? 'Overdue' : repeatLabel(reminder.repeat)}</p>
                  <h3>{reminder.body}</h3>
                  <p className="meta face-line">{formatDue(reminder.dueAt)}{person ? <><PersonMark person={person} size={22} />{person.name}</> : null}</p>
                </div>
                <button
                  className="btn"
                  type="button"
                  onClick={() => {
                    api.completeReminder(reminder.id)
                    onCelebrate(reminder.body)
                  }}
                >
                  Done
                </button>
              </div>
              <div className="row-actions" style={{ justifyContent: 'flex-start', gap: '8px', borderTop: '1px solid var(--line)', paddingTop: '8px' }}>
                <span className="kicker" style={{ marginRight: '4px' }}>Snooze:</span>
                <button className="chip" type="button" onClick={() => handleSnoozeReminder(reminder, '1h')} style={{ padding: '4px 10px', fontSize: '0.8rem' }}>
                  +1 hr
                </button>
                <button className="chip" type="button" onClick={() => handleSnoozeReminder(reminder, 'tomorrow')} style={{ padding: '4px 10px', fontSize: '0.8rem' }}>
                  Tomorrow 8am
                </button>
              </div>
            </article>
          )
        })}
      </section>
      <section>
        <div className="section-row">
          <h2>Chores</h2>
          <span>{chores.length === 0 ? '' : `${done} of ${chores.length}`}</span>
        </div>
        {carriedChores.length > 0 && (
          <div className="card stack" style={{ background: '#fff8eb', border: '1px solid rgba(230, 180, 110, 0.4)' }}>
            <p className="kicker">Carried over from yesterday</p>
            {carriedChores.map((inst) => {
              const chore = data.chores.find((c) => c.id === inst.choreId)
              if (!chore) return null
              const assignees = inst.assigneeIds
                .map((id) => data.people.find((p) => p.id === id))
                .filter(Boolean)
              return (
                <div key={inst.id} className="section-row" style={{ gap: '8px', flexWrap: 'wrap' }}>
                  <div>
                    <strong>{chore.name}</strong>
                    <span className="meta" style={{ marginLeft: '6px' }}>
                      ({chore.durationMinutes} min{assignees.length > 0 ? ` · ${assignees.map((p) => p!.name).join(', ')}` : ''})
                    </span>
                  </div>
                  <div style={{ display: 'flex', gap: '6px' }}>
                    <button
                      className="chip"
                      type="button"
                      onClick={() => handleMoveChoreToToday(inst.id, inst.choreId, inst.assigneeIds)}
                      style={{ padding: '5px 10px', fontSize: '0.82rem', fontWeight: 700 }}
                    >
                      Move to Today
                    </button>
                    <button
                      className="chip"
                      type="button"
                      onClick={() => {
                        api.setInstance(inst.id, { status: 'done' })
                        onCelebrate(chore.name)
                      }}
                      style={{ padding: '5px 10px', fontSize: '0.82rem' }}
                    >
                      ✓ Done
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        )}
        {chores.length === 0 && carriedChores.length === 0 && <Empty title="Nothing to clean today" body="A clear day, or a good one for catch-up." />}
        {chores.map((instance) => {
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
            />
          )
        })}
        {filterPersonId && (unassignedChores.length > 0 || carriedUnassignedChores.length > 0) && (
          <div className="stack" style={{ marginTop: '16px' }}>
            <div className="section-row">
              <h3 style={{ margin: 0, fontSize: '1.05rem', color: 'var(--text-sub, #666)' }}>Anyone</h3>
              <span>{unassignedChores.length === 0 ? '' : `${unassignedDone} of ${unassignedChores.length}`}</span>
            </div>
            {carriedUnassignedChores.length > 0 && (
              <div className="card stack" style={{ background: '#fff8eb', border: '1px solid rgba(230, 180, 110, 0.4)' }}>
                <p className="kicker">Carried over from yesterday (Anyone)</p>
                {carriedUnassignedChores.map((inst) => {
                  const chore = data.chores.find((c) => c.id === inst.choreId)
                  if (!chore) return null
                  return (
                    <div key={inst.id} className="section-row" style={{ gap: '8px', flexWrap: 'wrap' }}>
                      <div>
                        <strong>{chore.name}</strong>
                        <span className="meta" style={{ marginLeft: '6px' }}>({chore.durationMinutes} min)</span>
                      </div>
                      <div style={{ display: 'flex', gap: '6px' }}>
                        <button
                          className="chip"
                          type="button"
                          onClick={() => handleMoveChoreToToday(inst.id, inst.choreId, inst.assigneeIds)}
                          style={{ padding: '5px 10px', fontSize: '0.82rem', fontWeight: 700 }}
                        >
                          Move to Today
                        </button>
                        <button
                          className="chip"
                          type="button"
                          onClick={() => {
                            api.setInstance(inst.id, { status: 'done' })
                            onCelebrate(chore.name)
                          }}
                          style={{ padding: '5px 10px', fontSize: '0.82rem' }}
                        >
                          ✓ Done
                        </button>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
            {unassignedChores.map((instance) => {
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
                />
              )
            })}
          </div>
        )}
      </section>
      <section>
        <div className="section-row">
          <h2>Dinner</h2>
          <button className="text-btn" type="button" onClick={() => onOpen('meals')}>Plan</button>
        </div>
        {meals.length === 0 && <Empty title="Dinner isn't planned" body="Add it on the meals tab when you know what's cooking." />}
        {meals.map((meal) => {
          const link = safeHttpUrl(meal.recipeUrl)
          const recipe = data.recipes.find((item) => item.id === meal.recipeId)
          const when = formatClock(meal.dinnerTime)
          const timing = recipe ? recipeTiming(recipe) : ''
          return (
            <article key={meal.id} className="card">
              <p className="kicker">{when ? `Dinner at ${when}` : 'Dinner'}</p>
              <h3>{meal.title}</h3>
              <CooksLine people={data.people} cookIds={meal.cookIds} />
              {meal.notes && <p>{meal.notes}</p>}
              {link && <a href={link} target="_blank" rel="noreferrer">Recipe link</a>}
              {recipe && (
                <button className="pip-peek" type="button" onClick={() => setRecipeMeal(meal)}>
                  <span className="pip-peek-emoji" aria-hidden="true">{recipe.emoji || '🍽'}</span>
                  <span>
                    <strong>{recipe.title}</strong>
                    <em>{recipe.subtitle || timing || 'Recipe card'}</em>
                  </span>
                </button>
              )}
            </article>
          )
        })}
      </section>
      <section>
        <div className="section-row">
          <h2>Plans</h2>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <button className="text-btn" type="button" onClick={() => setDraftEvent(blank(today))}>+ Plan</button>
            <button className="text-btn" type="button" onClick={() => onOpen('week')}>Week</button>
          </div>
        </div>
        {events.length === 0 && <p className="quiet">No plans on the calendar.</p>}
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
                <button className="event-open" type="button" onClick={() => setDraftEvent(fromEvent(event, today))}>
                  <PersonMark person={fallbackPerson} size={34} />
                  <div>
                    <strong>{event.title}</strong>
                    <span>
                      {formatSpan(event)} · {displayName}
                      {event.shareScope === 'global' && ' · 🌐'}
                      {(event.shareScope === 'household' || event.shareScope === 'multi') && ' · 👥'}
                    </span>
                  </div>
                </button>
              </li>
            )
          })}
        </ul>
      </section>
      <Sheet open={Boolean(draftEvent)} title={draftEvent && ((draftEvent.householdId && draftEvent.householdId !== data.household.id) || (draftEvent.ownerHouseholdId && draftEvent.ownerHouseholdId !== data.household.id)) ? 'Shared plan' : (!draftEvent?.isNew && draftEvent?.id) ? 'Edit plan' : 'Add a plan'} onClose={() => setDraftEvent(null)}>
        {draftEvent && <EventForm key={draftEvent.id ?? `new-${today}`} initial={draftEvent} selected={today} onClose={() => setDraftEvent(null)} />}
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
