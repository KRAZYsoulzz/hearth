import { useState } from 'react'
import { addDays, formatDayHeading } from '../dates.ts'
import { safeHttpUrl } from '../schedule.ts'
import { useHousehold } from '../state/HouseholdContext.tsx'
import { Empty, PersonChips } from './bits.tsx'
import { WeekBar, type DayMark } from './WeekBar.tsx'

export function MealsView({ weekStart, selected, today, onSelect, onShift, onToday }: { weekStart: string; selected: string; today: string; onSelect: (iso: string) => void; onShift: (dir: -1 | 1) => void; onToday: () => void }) {
  const api = useHousehold()
  const data = api.data
  const [pane, setPane] = useState<'dinner' | 'groceries'>('dinner')
  const [editing, setEditing] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  if (!data) return null
  const days = Array.from({ length: 8 }, (_, index) => addDays(weekStart, index))
  const marks: Record<string, DayMark> = {}
  for (const day of days) {
    const count = data.meals.filter((meal) => meal.date === day).length
    marks[day] = { count, done: count > 0 }
  }
  const meals = data.meals.filter((meal) => meal.date === selected)
  const groceries = [...data.groceries].sort((a, b) => Number(a.done) - Number(b.done) || a.sortOrder - b.sortOrder)
  return (
    <div className="stack">
      <WeekBar start={weekStart} selected={selected} today={today} marks={marks} onSelect={onSelect} onShift={onShift} onToday={onToday} />
      <div className="seg">
        <button type="button" aria-pressed={pane === 'dinner'} onClick={() => setPane('dinner')}>Dinners</button>
        <button type="button" aria-pressed={pane === 'groceries'} onClick={() => setPane('groceries')}>Groceries</button>
      </div>
      {pane === 'dinner' && (
        <>
          <h2>{formatDayHeading(selected)}</h2>
          {meals.length === 0 && !adding && <Empty title="No dinner yet" body="Add whatever is cooking, who is at the stove, and a recipe link if you have one." />}
          {meals.map((meal) => {
            const cook = data.people.find((person) => person.id === meal.cookId)
            const recipe = safeHttpUrl(meal.recipeUrl)
            if (editing === meal.id) {
              return <MealForm key={meal.id} date={selected} initial={{ id: meal.id, title: meal.title, notes: meal.notes, recipeUrl: meal.recipeUrl, cookId: meal.cookId }} onDone={() => setEditing(null)} />
            }
            return (
              <article key={meal.id} className="card">
                <h3>{meal.title}</h3>
                <p className="meta">{cook ? `${cook.name} is cooking` : 'Cook not set'}</p>
                {meal.notes && <p>{meal.notes}</p>}
                {recipe && <a href={recipe} target="_blank" rel="noreferrer">Recipe</a>}
                <div className="row-actions">
                  <button className="text-btn" type="button" onClick={() => setEditing(meal.id)}>Edit</button>
                  <button className="text-btn" type="button" onClick={() => api.removeMeal(meal.id)}>Remove</button>
                </div>
              </article>
            )
          })}
          {adding || meals.length === 0 ? (
            <MealForm date={selected} onDone={() => setAdding(false)} />
          ) : <button className="btn secondary" type="button" onClick={() => setAdding(true)}>Add another meal</button>}
        </>
      )}
      {pane === 'groceries' && (
        <>
          <GroceryAdd />
          {groceries.length === 0 && <Empty title="The list is empty" body="Add milk, or whatever dinner needs." />}
          <ul className="checks">
            {groceries.map((item) => (
              <li key={item.id}>
                <label>
                  <input type="checkbox" checked={item.done} onChange={() => api.toggleGrocery(item.id)} />
                  <span className={item.done ? 'struck' : ''}>{item.name}</span>
                </label>
                <button className="text-btn" type="button" onClick={() => api.removeGrocery(item.id)} aria-label={`Remove ${item.name}`}>Remove</button>
              </li>
            ))}
          </ul>
          {groceries.some((item) => item.done) && <button className="btn secondary" type="button" onClick={() => api.clearDoneGroceries()}>Clear done</button>}
        </>
      )}
    </div>
  )
}

function MealForm({ date, initial, onDone }: { date: string; initial?: { id: string; title: string; notes: string; recipeUrl: string; cookId: string | null }; onDone: () => void }) {
  const api = useHousehold()
  const people = api.data?.people ?? []
  const [title, setTitle] = useState(initial?.title ?? '')
  const [notes, setNotes] = useState(initial?.notes ?? '')
  const [recipeUrl, setRecipeUrl] = useState(initial?.recipeUrl ?? '')
  const [cookId, setCookId] = useState<string | null>(initial?.cookId ?? null)
  return (
    <form className="card stack" onSubmit={(event) => {
      event.preventDefault()
      if (!title.trim()) return
      api.saveMeal({ id: initial?.id, date, title, notes, recipeUrl, cookId })
      if (title.trim() && safeHttpUrl(recipeUrl) !== null) onDone()
    }}>
      <label>Dinner
        <input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Tacos" />
      </label>
      <p className="kicker">Who's cooking?</p>
      <PersonChips people={people} value={cookId} onChange={setCookId} allowClear emptyLabel="Anyone" />
      <label>Notes
        <textarea value={notes} onChange={(event) => setNotes(event.target.value)} rows={2} placeholder="Lilah likes them mild" />
      </label>
      <label>Recipe link
        <input value={recipeUrl} onChange={(event) => setRecipeUrl(event.target.value)} placeholder="https://" inputMode="url" />
      </label>
      <div className="row-actions">
        <button className="btn" type="submit">{initial ? 'Save dinner' : 'Add dinner'}</button>
        {initial && <button className="text-btn" type="button" onClick={onDone}>Cancel</button>}
      </div>
    </form>
  )
}

function GroceryAdd() {
  const api = useHousehold()
  const [name, setName] = useState('')
  return (
    <form className="composer" onSubmit={(event) => { event.preventDefault(); api.addGrocery(name); setName('') }}>
      <input value={name} onChange={(event) => setName(event.target.value)} placeholder="Add an item" aria-label="Grocery item" />
      <button className="btn" type="submit">Add</button>
    </form>
  )
}
