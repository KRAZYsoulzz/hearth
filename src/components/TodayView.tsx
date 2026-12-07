import { useEffect, useState } from 'react'
import { addDays, formatClock, formatDue, formatLong } from '../dates.ts'
import { dueChoresOn } from '../lib/dueChores.ts'
import { dueReminders, eventsOnDate, formatSpan, recipeTiming, repeatLabel, safeHttpUrl, visibleNotes } from '../schedule.ts'
import { filterHiddenEvents } from '../lib/hiddenEvents.ts'
import { computeUpNext, currentMinutesInZone } from '../lib/upNext.ts'
import { useExperience } from '../state/ExperienceContext.tsx'
import { useHousehold } from '../state/HouseholdContext.tsx'
import type { Chore, ChoreInstance, Data, Meal, NavTab, Reminder, Repeat } from '../types.ts'
import { ChevronIcon, ChoreCard, DinnerCard, Empty, PersonChips, PersonFilterBar, Sheet } from './bits.tsx'
import { Face, PersonMark } from './Face.tsx'
import { FormattedNote } from './FormattedNote.tsx'
import { WeatherCard } from './WeatherCard.tsx'
import { RecipeSheet } from './RecipeCard.tsx'
import { GlassTodayBento, KitchenTodayHero, OsTodayTimeline, StorybookTodayHero } from './TodayLayouts.tsx'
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
  const { experience } = useExperience()
  const data = api.data
  const [recipeMeal, setRecipeMeal] = useState<Meal | null>(null)
  const [draftEvent, setDraftEvent] = useState<Draft | null>(null)
  const [rawFilterPersonId, setRawFilterPersonId] = useState<string | null>(readSavedPersonFilter)
  const [addingReminder, setAddingReminder] = useState(initialComposeReminder)
  const [remBody, setRemBody] = useState('')
  const [remDue, setRemDue] = useState(() => defaultDueLocal())
  const [remPersonId, setRemPersonId] = useState<string | null>(null)
  const [remRepeat, setRemRepeat] = useState<Repeat>('none')
  const [nowTick, setNowTick] = useState(() => new Date())

  useEffect(() => {
    const id = window.setInterval(() => setNowTick(new Date()), 30_000)
    return () => window.clearInterval(id)
  }, [])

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

  const upNext = computeUpNext({
    events,
    meals,
    recipes: data.recipes,
    nowMinutes: currentMinutesInZone(nowTick, data.household.timezone),
  })
  const choreMap = new Map<string, Chore>(data.chores.map((c) => [c.id, c]))
  const heroProps = {
    today,
    householdName: data.household.name || 'Hearth',
    chores,
    choreMap,
    doneCount: done,
    meals,
    recipes: data.recipes,
    events,
    reminders,
    people,
    onToggleChoreDone: (instance: ChoreInstance, choreName: string) => {
      const nextStatus = instance.status === 'done' ? 'todo' : 'done'
      navigator.vibrate?.(10)
      api.setInstance(instance.id, { status: nextStatus })
      if (nextStatus === 'done') onCelebrate(choreName)
    },
    onOpenRecipe: (meal: Meal) => setRecipeMeal(meal),
    onOpenMealsTab: () => onOpen('meals'),
    onOpenEvent: (event: typeof events[number]) => setDraftEvent(fromEvent(event, today)),
    onCompleteReminder: (id: string) => api.completeReminder(id),
    onJump: (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
  }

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
      <PersonFilterBar
        people={people}
        value={filterPersonId}
        onChange={setFilterPersonId}
        subtitle="schedule & tasks"
      />
      <p className="date-line">{formatLong(today)}</p>
      {upNext && (
        <button
          type="button"
          className={`up-next-pill${upNext.urgent ? ' is-urgent' : ''}`}
          onClick={() => {
            if (upNext.meal && upNext.recipe) {
              setRecipeMeal(upNext.meal)
            } else if (upNext.kind === 'event') {
              document.getElementById('today-plans')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
            } else {
              document.getElementById('today-dinner')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
            }
          }}
        >
          <span className="up-next-icon" aria-hidden="true">
            {upNext.kind === 'cook' ? '🍳' : upNext.kind === 'dinner' ? '🍽️' : '⏰'}
          </span>
          <span className="up-next-copy">
            <strong>{upNext.label}</strong>
            {upNext.detail && <span>{upNext.detail}</span>}
          </span>
          <ChevronIcon size={15} />
        </button>
      )}
      {experience === 'kitchen' && <KitchenTodayHero {...heroProps} />}
      {experience === 'glass' && <GlassTodayBento {...heroProps} />}
      {experience === 'os' && <OsTodayTimeline {...heroProps} />}
      {experience === 'storybook' && <StorybookTodayHero {...heroProps} />}
      {experience === 'classic' && (
        <div className="today-glance" role="navigation" aria-label="Today at a glance">
          <button
            type="button"
            className={`glance-tile${chores.length > 0 && done === chores.length ? ' is-complete' : ''}`}
            onClick={() => document.getElementById('today-chores')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
          >
            <span className="glance-kicker">Chores</span>
            <strong className="glance-value">
              {chores.length === 0 ? 'All clear' : done === chores.length ? '✓ All done' : `${done} of ${chores.length}`}
            </strong>
          </button>
          <button
            type="button"
            className={`glance-tile${meals.length > 0 ? ' is-warm' : ''}`}
            onClick={() => document.getElementById('today-dinner')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
          >
            <span className="glance-kicker">Dinner</span>
            <strong className="glance-value">
              {meals[0]?.title ?? 'Not set'}
            </strong>
          </button>
          <button
            type="button"
            className="glance-tile"
            onClick={() => document.getElementById('today-plans')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
          >
            <span className="glance-kicker">Plans</span>
            <strong className="glance-value">
              {events.length === 0 ? 'Open day' : `${events.length} ${events.length === 1 ? 'plan' : 'plans'}`}
            </strong>
          </button>
        </div>
      )}
      <WeatherCard
        householdId={data.household.id}
        locationKey={`${data.household.locationName ?? ''}|${data.household.latitude ?? ''}|${data.household.longitude ?? ''}|${data.household.timezone ?? ''}`}
      />
      {notes.length > 0 && (
        <section className="stack">
          <h2>From {data.household.assistantName || 'House Pip'}</h2>
          {notes.map((note) => (
            <article key={note.id} className={`note note-${note.noteType}`}>
              <div className="note-head">
                <div className="note-author-badge">
                  <Face avatar="pip" color="#e8895a" size={22} />
                  <span className="kicker">{note.noteType === 'debrief' ? 'Morning note' : note.noteType === 'conflict' ? 'Heads up' : 'Note'}</span>
                </div>
                <button className="chore-inline-btn" type="button" onClick={() => api.dismissNote(note.id)}>Dismiss</button>
              </div>
              <h3>{note.title}</h3>
              <FormattedNote body={note.body} title={note.title} />
            </article>
          ))}
        </section>
      )}
      <section className={reminders.length === 0 && !addingReminder ? 'today-compact-row' : 'stack'}>
        <div className="section-row">
          <h2>Reminders</h2>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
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
        {reminders.map((reminder) => {
          const person = data.people.find((item) => item.id === reminder.personId)
          const overdue = new Date(reminder.dueAt).getTime() < Date.now()
          return (
            <article key={reminder.id} className={`card reminder-card${overdue ? ' is-overdue' : ''}`}>
              <div className="reminder-top">
                <div className="reminder-copy">
                  <span className={`kicker${overdue ? ' is-overdue' : ''}`}>
                    {overdue ? 'Overdue' : repeatLabel(reminder.repeat)}
                  </span>
                  <h3 className="reminder-title">{reminder.body}</h3>
                  <p className="meta face-line">
                    {formatDue(reminder.dueAt)}
                    {person ? (
                      <>
                        <PersonMark person={person} size={20} />
                        {person.name}
                      </>
                    ) : null}
                  </p>
                </div>
                <button
                  className="btn reminder-done-btn"
                  type="button"
                  onClick={() => {
                    api.completeReminder(reminder.id)
                    onCelebrate(reminder.body)
                  }}
                >
                  Done
                </button>
              </div>
              <div className="reminder-snooze-row">
                <span className="kicker">Snooze</span>
                <button className="chip carried-btn" type="button" onClick={() => handleSnoozeReminder(reminder, '1h')}>
                  +1 hr
                </button>
                <button className="chip carried-btn" type="button" onClick={() => handleSnoozeReminder(reminder, 'tomorrow')}>
                  Tomorrow 8am
                </button>
              </div>
            </article>
          )
        })}
      </section>
      <section className="stack" id="today-chores">
        <div className="section-row">
          <h2>Chores</h2>
          {chores.length > 0 && <span className={`pill${done === chores.length ? ' pill-done' : ''}`}>{done} of {chores.length}</span>}
        </div>
        {chores.length > 0 && (
          <div className="progress-track" role="progressbar" aria-valuenow={done} aria-valuemin={0} aria-valuemax={chores.length} aria-label="Chore progress">
            <div
              className={`progress-fill${done === chores.length ? ' is-done' : ''}`}
              style={{ width: `${Math.round((done / chores.length) * 100)}%` }}
            />
          </div>
        )}
        {carriedChores.length > 0 && (
          <div className="card carried-card">
            <p className="kicker">Carried over from yesterday</p>
            <div className="carried-list">
              {carriedChores.map((inst) => {
                const chore = data.chores.find((c) => c.id === inst.choreId)
                if (!chore) return null
                const assignees = inst.assigneeIds
                  .map((id) => data.people.find((p) => p.id === id))
                  .filter(Boolean)
                return (
                  <div key={inst.id} className="carried-row">
                    <div className="carried-copy">
                      <strong>{chore.name}</strong>
                      <span className="meta">
                        {chore.durationMinutes} min{assignees.length > 0 ? ` · ${assignees.map((p) => p!.name).join(', ')}` : ''}
                      </span>
                    </div>
                    <div className="carried-actions">
                      <button
                        className="chip carried-btn"
                        type="button"
                        onClick={() => handleMoveChoreToToday(inst.id, inst.choreId, inst.assigneeIds)}
                      >
                        Move to Today
                      </button>
                      <button
                        className="chip carried-btn carried-btn-done"
                        type="button"
                        onClick={() => {
                          api.setInstance(inst.id, { status: 'done' })
                          onCelebrate(chore.name)
                        }}
                      >
                        ✓ Done
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        )}
        {chores.length === 0 && carriedChores.length === 0 && <Empty title="No chores today" />}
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
                navigator.vibrate?.(8)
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
              <div className="card carried-card">
                <p className="kicker">Carried over from yesterday (Anyone)</p>
                <div className="carried-list">
                  {carriedUnassignedChores.map((inst) => {
                    const chore = data.chores.find((c) => c.id === inst.choreId)
                    if (!chore) return null
                    return (
                      <div key={inst.id} className="carried-row">
                        <div className="carried-copy">
                          <strong>{chore.name}</strong>
                          <span className="meta">{chore.durationMinutes} min</span>
                        </div>
                        <div className="carried-actions">
                          <button
                            className="chip carried-btn"
                            type="button"
                            onClick={() => handleMoveChoreToToday(inst.id, inst.choreId, inst.assigneeIds)}
                          >
                            Move to Today
                          </button>
                          <button
                            className="chip carried-btn carried-btn-done"
                            type="button"
                            onClick={() => {
                              api.setInstance(inst.id, { status: 'done' })
                              onCelebrate(chore.name)
                            }}
                          >
                            ✓ Done
                          </button>
                        </div>
                      </div>
                    )
                  })}
                </div>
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
      <section className="stack" id="today-dinner">
        <div className="section-row">
          <h2>Dinner</h2>
          <button className="text-btn" type="button" onClick={() => onOpen('meals')}>Plan</button>
        </div>
        {meals.length === 0 && <Empty title="No dinner planned" />}
        {meals.map((meal) => {
          const link = safeHttpUrl(meal.recipeUrl)
          const recipe = data.recipes.find((item) => item.id === meal.recipeId)
          const when = formatClock(meal.dinnerTime)
          const timing = recipe ? recipeTiming(recipe) : ''
          return (
            <DinnerCard
              key={meal.id}
              title={meal.title}
              when={when}
              people={data.people}
              cookIds={meal.cookIds}
              notes={meal.notes}
              link={link}
            >
              {recipe && (
                <button className="pip-peek" type="button" onClick={() => setRecipeMeal(meal)}>
                  <span className="pip-peek-emoji" aria-hidden="true">{recipe.emoji || '🍽'}</span>
                  <span className="pip-peek-copy">
                    <strong>{recipe.title}</strong>
                    <em>{recipe.subtitle || timing || 'Open recipe card'}</em>
                  </span>
                  <span className="pip-peek-chevron" aria-hidden="true">›</span>
                </button>
              )}
            </DinnerCard>
          )
        })}
      </section>
      <section className="stack" id="today-plans">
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
                <button
                  className="event-open"
                  type="button"
                  style={{ borderLeftColor: fallbackPerson?.color ?? '#d9bfa8' }}
                  onClick={() => setDraftEvent(fromEvent(event, today))}
                >
                  <PersonMark person={fallbackPerson} size={34} />
                  <div className="event-copy">
                    <strong>{event.title}</strong>
                    <span className="event-meta">
                      {formatSpan(event)} · {displayName}
                      {event.shareScope === 'global' && ' · 🌐'}
                      {(event.shareScope === 'household' || event.shareScope === 'multi') && ' · 👥'}
                    </span>
                  </div>
                  <span className="event-chevron" aria-hidden="true">
                    <ChevronIcon size={16} />
                  </span>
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
