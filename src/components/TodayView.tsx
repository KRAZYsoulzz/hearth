import { useState } from 'react'
import { formatClock, formatDue, formatLong } from '../dates.ts'
import { canSkipDate, describeDays, dueReminders, eventsOnDate, formatSpan, recipeTiming, repeatLabel, safeHttpUrl, visibleNotes } from '../schedule.ts'
import { useHousehold } from '../state/HouseholdContext.tsx'
import type { Meal, Tab } from '../types.ts'
import { ChoreCard, CooksLine, Empty } from './bits.tsx'
import { PersonMark } from './Face.tsx'
import { RecipeSheet } from './RecipeCard.tsx'

export function TodayView({ today, onOpen, onCelebrate }: { today: string; onOpen: (tab: Tab) => void; onCelebrate: (name: string) => void }) {
  const api = useHousehold()
  const data = api.data
  const [recipeMeal, setRecipeMeal] = useState<Meal | null>(null)
  if (!data) return null
  const notes = visibleNotes(data.notes, today)
  const chores = data.instances.filter((item) => item.date === today)
  const done = chores.filter((item) => item.status === 'done').length
  const meals = data.meals.filter((meal) => meal.date === today)
  const events = eventsOnDate(data.events, today)
  const reminders = dueReminders(data.reminders, today)
  return (
    <div className="stack">
      <p className="date-line">{formatLong(today)}</p>
      <section>
        <h2>From House Pip</h2>
        {notes.length === 0 && <Empty title="No morning note yet" body="When the house is connected, Pip can leave a debrief or a heads-up if the day bumps into itself." />}
        {notes.map((note) => (
          <article key={note.id} className={`note note-${note.noteType}`}>
            <p className="kicker">{note.noteType === 'debrief' ? 'Morning note' : note.noteType === 'conflict' ? 'Heads up' : 'Note'}</p>
            <h3>{note.title}</h3>
            <p>{note.body}</p>
            <button className="text-btn" type="button" onClick={() => api.dismissNote(note.id)}>Dismiss</button>
          </article>
        ))}
      </section>
      <section>
        <div className="section-row">
          <h2>Reminders</h2>
          <button className="text-btn" type="button" onClick={() => onOpen('inbox')}>Board</button>
        </div>
        {reminders.length === 0 && <p className="quiet">Nothing due today.</p>}
        {reminders.map((reminder) => {
          const person = data.people.find((item) => item.id === reminder.personId)
          const overdue = new Date(reminder.dueAt).getTime() < Date.now()
          return (
            <article key={reminder.id} className={`card reminder ${overdue ? 'is-overdue' : ''}`}>
              <div>
                <p className="kicker">{overdue ? 'Overdue' : repeatLabel(reminder.repeat)}</p>
                <h3>{reminder.body}</h3>
                <p className="meta face-line">{formatDue(reminder.dueAt)}{person ? <><PersonMark person={person} size={22} />{person.name}</> : null}</p>
              </div>
              <button className="btn" type="button" onClick={() => { api.completeReminder(reminder.id); api.setStatus(`${reminder.body} is done.`) }}>Done</button>
            </article>
          )
        })}
      </section>
      <section>
        <div className="section-row">
          <h2>Chores</h2>
          <span>{chores.length === 0 ? '' : `${done} of ${chores.length}`}</span>
        </div>
        {chores.length === 0 && <Empty title="Nothing to clean today" body="A clear day, or a good one for catch-up." />}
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
          <button className="text-btn" type="button" onClick={() => onOpen('week')}>Week</button>
        </div>
        {events.length === 0 && <p className="quiet">No plans on the calendar.</p>}
        <ul className="events">
          {events.map((event) => {
            const person = data.people.find((item) => item.id === event.personId)
            const isOwner = !event.ownerHouseholdId || event.ownerHouseholdId === data.household.id
            return (
              <li key={event.id} className="event-block">
                <div className="event-open">
                  <PersonMark person={person} size={34} />
                  <div>
                    <strong>{event.title}</strong>
                    <span>
                      {formatSpan(event)} · {person?.name ?? 'Everyone'} · {describeDays(event)}
                      {event.shareScope === 'global' && ' · 🌐 Global'}
                      {event.shareScope === 'household' && (event.ownerHouseholdName ? ` · 👥 From ${event.ownerHouseholdName}` : ' · 👥 Shared')}
                    </span>
                  </div>
                </div>
                {canSkipDate(event) && isOwner && (
                  <button className="text-btn event-skip" type="button" onClick={() => api.skipEventDate(event.id, today)}>Skip this day</button>
                )}
              </li>
            )
          })}
        </ul>
      </section>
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
