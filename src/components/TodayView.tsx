import { formatDue, formatLong } from '../dates.ts'
import { describeDays, dueReminders, eventsOnDate, formatSpan, repeatLabel, safeHttpUrl, visibleNotes } from '../schedule.ts'
import { useHousehold } from '../state/HouseholdContext.tsx'
import type { Tab } from '../types.ts'
import { ChoreCard, Empty } from './bits.tsx'

export function TodayView({ today, onOpen, onCelebrate }: { today: string; onOpen: (tab: Tab) => void; onCelebrate: (name: string) => void }) {
  const api = useHousehold()
  const data = api.data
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
                <p className="meta">{formatDue(reminder.dueAt)}{person ? ` · ${person.name}` : ''}</p>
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
              onAssign={(assigneeId) => api.setInstance(instance.id, { assigneeId })}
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
          const cook = data.people.find((person) => person.id === meal.cookId)
          const recipe = safeHttpUrl(meal.recipeUrl)
          return (
            <article key={meal.id} className="card">
              <h3>{meal.title}</h3>
              <p className="meta">{cook ? `${cook.name} is cooking` : 'Cook not set'}</p>
              {meal.notes && <p>{meal.notes}</p>}
              {recipe && <a href={recipe} target="_blank" rel="noreferrer">Recipe</a>}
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
            return (
              <li key={event.id}>
                <i style={{ background: person?.color ?? '#e7d3c3' }} />
                <div>
                  <strong>{event.title}</strong>
                  <span>{formatSpan(event)} · {person?.name ?? 'Everyone'} · {describeDays(event.daysOfWeek, event.eventDate)}</span>
                  {event.notes && <em>{event.notes}</em>}
                </div>
              </li>
            )
          })}
        </ul>
      </section>
    </div>
  )
}
