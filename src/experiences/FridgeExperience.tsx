import { useState } from 'react'
import { addDays, formatClock, formatDue, formatMonthDay } from '../dates.ts'
import { dueChoresOn } from '../lib/dueChores.ts'
import { filterHiddenEvents } from '../lib/hiddenEvents.ts'
import { dueReminders, eventsOnDate, visibleNotes } from '../schedule.ts'
import { useHousehold } from '../state/HouseholdContext.tsx'
import type { Meal } from '../types.ts'
import { GearIcon, Sheet } from '../components/bits.tsx'
import { ChoresView } from '../components/ChoresView.tsx'
import { DinnerRouletteSheet } from '../components/DinnerRouletteSheet.tsx'
import { PaletteIcon } from '../components/ExperiencePicker.tsx'
import { PersonMark } from '../components/Face.tsx'
import { FormattedNote } from '../components/FormattedNote.tsx'
import { MealsView } from '../components/MealsView.tsx'
import { RecipeSheet } from '../components/RecipeCard.tsx'
import { RecipesView } from '../components/RecipesView.tsx'
import { UsView } from '../components/UsView.tsx'
import { blank, EventForm, fromEvent, WeekView, type Draft } from '../components/WeekView.tsx'
import type { WorldProps } from './worldTypes.ts'

type FridgeTab = 'door' | 'postits' | 'menu' | 'calendar' | 'board'

const MAGNET_COLORS = ['#d9483b', '#2b7fd4', '#e5a422', '#2f965d', '#9b51c9', '#e06e34']
const POSTIT_TONES = ['yellow', 'mint', 'blush', 'sky'] as const

export function FridgeExperience(p: WorldProps) {
  const api = useHousehold()
  const data = api.data
  const [view, setView] = useState<FridgeTab>(() => {
    if (p.tab === 'chores') return 'postits'
    if (p.tab === 'meals') return 'menu'
    if (p.tab === 'week') return 'calendar'
    if (p.tab === 'us') return 'board'
    return 'door'
  })
  const [menuMode, setMenuMode] = useState<'plan' | 'recipes'>(p.mealsSubView)
  const [filterPersonId, setFilterPersonId] = useState<string | null>(null)
  const [quickGrocery, setQuickGrocery] = useState('')
  const [recipeMeal, setRecipeMeal] = useState<Meal | null>(null)
  const [rouletteOpen, setRouletteOpen] = useState(false)
  const [draftEvent, setDraftEvent] = useState<Draft | null>(null)

  if (!data) return null

  const people = [...data.people].sort((a, b) => a.sortOrder - b.sortOrder)
  const titleWord = (data.household.name || 'HEARTH').toUpperCase().replace(/\s+/g, '').slice(0, 10)
  const letters = titleWord.split('')

  const allChores = dueChoresOn(data, p.today).instances
  const chores = filterPersonId ? allChores.filter((i) => i.assigneeIds.includes(filterPersonId)) : allChores
  const meals = data.meals.filter((m) => m.date === p.today)
  const tonight = meals[0] ?? null
  const tonightRecipe = tonight?.recipeId ? data.recipes.find((r) => r.id === tonight.recipeId) ?? null : null
  const events = filterHiddenEvents(eventsOnDate(data.events, p.today)).filter(
    (e) => !filterPersonId || !e.personId || e.personId === filterPersonId
  )
  const reminders = dueReminders(data.reminders, p.today, data.household.timezone)
  const notes = visibleNotes(data.notes, p.today)
  const groceries = [...data.groceries].sort((a, b) => Number(a.done) - Number(b.done) || a.sortOrder - b.sortOrder)
  const uncheckedCount = groceries.filter((g) => !g.done).length
  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(p.weekStart, i))

  const goTab = (next: FridgeTab) => {
    navigator.vibrate?.(8)
    setView(next)
    if (next === 'door') p.onSelectTab('today')
    else if (next === 'postits') p.onSelectTab('chores')
    else if (next === 'menu') p.onSelectTab('meals', menuMode)
    else if (next === 'calendar') p.onSelectTab('week')
    else if (next === 'board') p.onSelectTab('us')
  }

  const isBoard = view === 'board'

  return (
    <div className={`world-fridge${isBoard ? ' is-board-lock' : ''}`}>
      {/* Magnetic Alphabet Fridge Header */}
      <header className="fridge-top">
        <div className="fridge-magnets" aria-label={data.household.name || 'Hearth'}>
          {letters.map((ch, idx) => (
            <span
              key={`${ch}-${idx}`}
              className="fridge-letter"
              style={{
                color: MAGNET_COLORS[idx % MAGNET_COLORS.length],
                transform: `rotate(${idx % 2 === 0 ? -5 : 5}deg)`,
              }}
            >
              {ch}
            </span>
          ))}
        </div>
        <div className="fridge-top-pins">
          <button type="button" className="fridge-pin-btn" onClick={p.onRefresh} title="Refresh" aria-label="Refresh">
            <i className={`fridge-pin-dot${api.mode === 'local' ? ' is-local' : ''}`} />
          </button>
          <button type="button" className="fridge-pin-btn is-accent" onClick={p.onOpenStyle} aria-label="Switch app style and layout" title="Switch app style">
            <PaletteIcon size={15} />
          </button>
          <button type="button" className="fridge-pin-btn" onClick={p.onOpenOptions} aria-label="Options and settings" title="Settings">
            <GearIcon size={15} />
          </button>
        </div>
      </header>

      <main className={`fridge-surface${isBoard ? ' is-board-surface' : ''}`}>
        {view === 'door' && (
          <div className="fridge-door">
            {/* Tilted Instant Polaroid Family Magnets */}
            <div className="fridge-polaroids" role="group" aria-label="Filter by family member">
              <button
                type="button"
                className={`fridge-polaroid${filterPersonId === null ? ' is-on' : ''}`}
                style={{ transform: 'rotate(-2.5deg)' }}
                onClick={() => setFilterPersonId(null)}
              >
                <i className="fridge-dot-mag" style={{ background: '#d9483b' }} />
                <span className="fridge-pol-pic">🏠</span>
                <em>All</em>
              </button>
              {people.map((person, idx) => (
                <button
                  key={person.id}
                  type="button"
                  className={`fridge-polaroid${filterPersonId === person.id ? ' is-on' : ''}`}
                  style={{ transform: `rotate(${idx % 2 === 0 ? 2.5 : -2}deg)` }}
                  onClick={() => setFilterPersonId(filterPersonId === person.id ? null : person.id)}
                >
                  <i className="fridge-dot-mag" style={{ background: person.color }} />
                  <span className="fridge-pol-pic">
                    <PersonMark person={person} size={32} />
                  </span>
                  <em>{person.name}</em>
                </button>
              ))}
            </div>

            {/* Framed Chalkboard Tonight's Special */}
            <section className="fridge-chalkboard" aria-label="Tonight's dinner special">
              <div className="fridge-chalk-head">
                <span>★ TONIGHT&apos;S SPECIAL · {formatMonthDay(p.today).toUpperCase()}</span>
                <button type="button" className="fridge-chalk-spin" onClick={() => setRouletteOpen(true)}>
                  🎲 Spin
                </button>
              </div>
              <button
                type="button"
                className="fridge-chalk-main"
                onClick={() => {
                  if (tonight && tonightRecipe) setRecipeMeal(tonight)
                  else goTab('menu')
                }}
              >
                <strong>{tonight ? tonight.title : 'Chef’s Choice — Tap to plan!'}</strong>
                <span>
                  {tonight
                    ? `${tonight.dinnerTime ? formatClock(tonight.dinnerTime) : 'Tonight'}${tonightRecipe ? ' · Tap for recipe card ›' : ''}`
                    : 'Open the Menu tab or hit Spin'}
                </span>
              </button>
            </section>

            {/* Pip Pinned Note Slip (if any) */}
            {notes.map((note) => (
              <article key={note.id} className="fridge-torn-slip is-pip">
                <i className="fridge-tape" aria-hidden="true" />
                <div className="fridge-slip-head">
                  <strong>📌 {note.title}</strong>
                  <button type="button" onClick={() => api.dismissNote(note.id)}>Tear off</button>
                </div>
                <FormattedNote body={note.body} title={note.title} />
              </article>
            ))}

            {/* 2-Column Pinned Post-It Sticky Notes for Chores */}
            <section className="fridge-postits-section" aria-label="Sticky note chores">
              <div className="fridge-sec-label">
                <span>STICKY NOTES · {chores.filter((c) => c.status === 'done').length}/{chores.length} STAMPED</span>
                <button type="button" onClick={() => goTab('postits')}>All chores ›</button>
              </div>
              {chores.length === 0 ? (
                <div className="fridge-postit is-yellow" style={{ transform: 'rotate(-1deg)' }}>
                  <i className="fridge-tape" />
                  <strong>All clear today! 🎉</strong>
                  <span>No chores pinned for today.</span>
                </div>
              ) : (
                <div className="fridge-postit-grid">
                  {chores.map((inst, idx) => {
                    const chore = data.chores.find((c) => c.id === inst.choreId)
                    if (!chore) return null
                    const isDone = inst.status === 'done'
                    const tone = POSTIT_TONES[idx % POSTIT_TONES.length]
                    const assigned = inst.assigneeIds
                      .map((id) => people.find((x) => x.id === id)?.name)
                      .filter(Boolean)
                      .join(', ')
                    return (
                      <button
                        key={inst.id}
                        type="button"
                        className={`fridge-postit is-${tone}${isDone ? ' is-done' : ''}`}
                        style={{ transform: `rotate(${idx % 2 === 0 ? -1.4 : 1.5}deg)` }}
                        onClick={() => {
                          const next = isDone ? 'todo' : 'done'
                          navigator.vibrate?.(14)
                          api.setInstance(inst.id, { status: next })
                          if (next === 'done') p.onCelebrate(chore.name)
                        }}
                      >
                        <i className="fridge-tape" aria-hidden="true" />
                        {isDone && <span className="fridge-stamp" aria-hidden="true">DONE!</span>}
                        <strong>{chore.name}</strong>
                        <span className="fridge-postit-meta">
                          {assigned || 'Anyone'} · {chore.durationMinutes}m
                        </span>
                      </button>
                    )
                  })}
                </div>
              )}
            </section>

            {/* Torn Agenda Slip (Plans + Reminders) */}
            <section className="fridge-torn-slip" aria-label="Today's plans and reminders">
              <i className="fridge-dot-mag is-corner" style={{ background: '#2b7fd4' }} />
              <div className="fridge-slip-head">
                <strong>📅 ON THE DOOR TODAY</strong>
                <button type="button" onClick={() => setDraftEvent(blank(p.today))}>+ Add</button>
              </div>
              {events.length === 0 && reminders.length === 0 ? (
                <p className="fridge-slip-empty">Nothing pinned to the schedule.</p>
              ) : (
                <ul className="fridge-slip-list">
                  {events.map((ev) => (
                    <li key={ev.id}>
                      <button type="button" onClick={() => setDraftEvent(fromEvent(ev, p.today))}>
                        <span className="fridge-slip-time">{ev.startTime ? formatClock(ev.startTime) : 'All day'}</span>
                        <strong>{ev.title}</strong>
                      </button>
                    </li>
                  ))}
                  {reminders.map((rem) => (
                    <li key={rem.id}>
                      <button type="button" onClick={() => api.completeReminder(rem.id)}>
                        <span className="fridge-slip-time">🔔 {formatDue(rem.dueAt)}</span>
                        <strong>{rem.body}</strong>
                        <em>Done</em>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {/* Perforated Thermal Supermarket Receipt (Groceries!) */}
            <section className="fridge-receipt" aria-label="Grocery receipt">
              <div className="fridge-receipt-head">
                <strong>*** GROCERY LIST ***</strong>
                <span>{uncheckedCount} TO GRAB</span>
              </div>
              <form
                className="fridge-receipt-add"
                onSubmit={(e) => {
                  e.preventDefault()
                  if (!quickGrocery.trim()) return
                  api.addGrocery(quickGrocery.trim())
                  setQuickGrocery('')
                }}
              >
                <input
                  value={quickGrocery}
                  onChange={(e) => setQuickGrocery(e.target.value)}
                  placeholder="+ Write item on list…"
                  aria-label="Add grocery item"
                />
                <button type="submit" disabled={!quickGrocery.trim()}>ADD</button>
              </form>
              {groceries.length === 0 ? (
                <p className="fridge-receipt-empty">LIST EMPTY — READY FOR KROGER</p>
              ) : (
                <ul className="fridge-receipt-lines">
                  {groceries.slice(0, 8).map((item) => (
                    <li key={item.id} className={item.done ? 'is-done' : ''}>
                      <button type="button" onClick={() => api.toggleGrocery(item.id)}>
                        <span>{item.done ? '[X]' : '[ ]'}</span>
                        <strong>{item.name}</strong>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {groceries.length > 8 && (
                <button type="button" className="fridge-receipt-more" onClick={() => { setMenuMode('plan'); goTab('menu') }}>
                  VIEW ALL {groceries.length} ITEMS ›
                </button>
              )}
              <div className="fridge-receipt-foot">--------------------------------</div>
            </section>
          </div>
        )}

        {view === 'postits' && (
          <div className="fridge-sub-wrap">
            <ChoresView
              weekStart={p.weekStart}
              selected={p.selected}
              today={p.today}
              onSelect={p.onSelectDay}
              onShift={p.onShiftWeek}
              onToday={p.onJumpToday}
              onCelebrate={p.onCelebrate}
            />
          </div>
        )}

        {view === 'menu' && (
          <div className="fridge-sub-wrap">
            <div className="fridge-sub-seg" role="group" aria-label="Menu mode">
              <button type="button" aria-pressed={menuMode === 'plan'} onClick={() => setMenuMode('plan')}>
                Chalkboard &amp; Receipt
              </button>
              <button type="button" aria-pressed={menuMode === 'recipes'} onClick={() => setMenuMode('recipes')}>
                Recipe Index Cards
              </button>
            </div>
            {menuMode === 'plan' ? (
              <MealsView
                weekStart={p.weekStart}
                selected={p.selected}
                today={p.today}
                onSelect={p.onSelectDay}
                onShift={p.onShiftWeek}
                onToday={p.onJumpToday}
              />
            ) : (
              <RecipesView initialRecipeId={p.recipeIdFromHash} />
            )}
          </div>
        )}

        {view === 'calendar' && (
          <div className="fridge-sub-wrap">
            <WeekView
              weekStart={p.weekStart}
              selected={p.selected}
              today={p.today}
              onSelect={p.onSelectDay}
              onShift={p.onShiftWeek}
              onToday={p.onJumpToday}
              onOpenCarry={() => {}}
              onOpenMeals={() => goTab('menu')}
            />
          </div>
        )}

        {view === 'board' && (
          <div className="fridge-board-wrap">
            <UsView
              active
              focusMessageId={p.focusMessageId}
              onFocusHandled={p.onFocusHandled}
              onOpenOptions={p.onOpenOptions}
            />
          </div>
        )}
      </main>

      {/* Physical Brass/Manila Index Folder Tabs along Bottom */}
      <nav className="fridge-tabs" aria-label="Fridge sections">
        {([
          { id: 'door', label: 'Door', ico: '🧲' },
          { id: 'postits', label: 'Notes', ico: '📝' },
          { id: 'menu', label: 'Menu', ico: '🍳' },
          { id: 'calendar', label: 'Week', ico: '📅' },
          { id: 'board', label: 'Board', ico: '💬' },
        ] as const).map((t) => (
          <button
            key={t.id}
            type="button"
            className={view === t.id ? 'is-on' : ''}
            onClick={() => goTab(t.id)}
          >
            <span>{t.ico}</span>
            <em>{t.label}</em>
            {t.id === 'board' && p.badge > 0 && <b>{p.badge > 9 ? '9+' : p.badge}</b>}
          </button>
        ))}
      </nav>

      <DinnerRouletteSheet
        open={rouletteOpen}
        recipes={data.recipes}
        plannedIds={new Set(weekDays.flatMap((d) => data.meals.filter((m) => m.date === d).map((m) => m.recipeId)).filter((id): id is string => Boolean(id)))}
        targetDate={p.today}
        onPlan={(rec, date) => api.planRecipe(rec.id, date)}
        onClose={() => setRouletteOpen(false)}
      />

      {recipeMeal && (
        <RecipeSheet
          meal={recipeMeal}
          recipe={data.recipes.find((r) => r.id === recipeMeal.recipeId) ?? null}
          onClose={() => setRecipeMeal(null)}
        />
      )}

      <Sheet open={Boolean(draftEvent)} title={draftEvent?.isNew ? 'Pin a plan' : 'Edit plan'} onClose={() => setDraftEvent(null)}>
        {draftEvent && <EventForm key={draftEvent.id ?? `new-${p.today}`} initial={draftEvent} selected={p.today} onClose={() => setDraftEvent(null)} />}
      </Sheet>
    </div>
  )
}
