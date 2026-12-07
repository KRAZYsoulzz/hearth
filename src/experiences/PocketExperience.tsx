import { useEffect, useState } from 'react'
import { addDays, formatClock, formatDue, formatMonthDay, WEEKDAY_SHORT, weekdayIndex } from '../dates.ts'
import { dueChoresOn } from '../lib/dueChores.ts'
import { filterHiddenEvents } from '../lib/hiddenEvents.ts'
import { fetchWeather, type WeatherResult } from '../lib/weather.ts'
import { dueReminders, eventsOnDate, visibleNotes } from '../schedule.ts'
import { useHousehold } from '../state/HouseholdContext.tsx'
import type { Meal, Repeat } from '../types.ts'
import { GearIcon, Sheet } from '../components/bits.tsx'
import { ChoresView } from '../components/ChoresView.tsx'
import { DinnerRouletteSheet } from '../components/DinnerRouletteSheet.tsx'
import { PaletteIcon } from '../components/ExperiencePicker.tsx'
import { FormattedNote } from '../components/FormattedNote.tsx'
import { MealsView } from '../components/MealsView.tsx'
import { RecipeSheet } from '../components/RecipeCard.tsx'
import { RecipesView } from '../components/RecipesView.tsx'
import { UsView } from '../components/UsView.tsx'
import { blank, EventForm, fromEvent, WeekView, type Draft } from '../components/WeekView.tsx'
import type { WorldProps } from './worldTypes.ts'

type DeckMode = 'day' | 'ops' | 'fuel' | 'cal' | 'comms'

function defaultDueLocal(): string {
  const d = new Date()
  d.setHours(d.getHours() + 1, 0, 0, 0)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export function PocketExperience(p: WorldProps) {
  const api = useHousehold()
  const data = api.data
  const [mode, setMode] = useState<DeckMode>(() => {
    if (p.tab === 'chores') return 'ops'
    if (p.tab === 'meals') return 'fuel'
    if (p.tab === 'week') return 'cal'
    if (p.tab === 'us') return 'comms'
    return 'day'
  })
  const [fuelSub, setFuelSub] = useState<'plan' | 'recipes'>(p.mealsSubView)
  const [weather, setWeather] = useState<WeatherResult | null>(null)
  const [rouletteOpen, setRouletteOpen] = useState(false)
  const [remSheetOpen, setRemSheetOpen] = useState(false)
  const [remBody, setRemBody] = useState('')
  const [remDue, setRemDue] = useState(() => defaultDueLocal())
  const [remRepeat, setRemRepeat] = useState<Repeat>('none')
  const [recipeMeal, setRecipeMeal] = useState<Meal | null>(null)
  const [draftEvent, setDraftEvent] = useState<Draft | null>(null)

  const householdId = data?.household.id
  useEffect(() => {
    if (!householdId) return
    let alive = true
    void fetchWeather(householdId).then((res) => {
      if (alive) setWeather(res)
    })
    return () => { alive = false }
  }, [householdId])

  if (!data) return null

  const people = [...data.people].sort((a, b) => a.sortOrder - b.sortOrder)
  const todayChores = dueChoresOn(data, p.today).instances
  const choresDone = todayChores.filter((i) => i.status === 'done').length
  const choresPct = todayChores.length > 0 ? Math.round((choresDone / todayChores.length) * 100) : 100
  const rawMeals = data.meals.filter((m) => m.date === p.today)
  const meals = rawMeals.filter((meal, idx, arr) => {
    const key = meal.title.trim().toLowerCase()
    return arr.findIndex((other) => other.title.trim().toLowerCase() === key) === idx
  })
  const tonight = meals[0] ?? null
  const tonightRecipe = tonight?.recipeId ? data.recipes.find((r) => r.id === tonight.recipeId) ?? null : null
  const events = filterHiddenEvents(eventsOnDate(data.events, p.today))
  const reminders = dueReminders(data.reminders, p.today, data.household.timezone)
  const notes = visibleNotes(data.notes, p.today)
  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(p.weekStart, i))
  const ledSegments = 10
  const litSegments = Math.round((choresPct / 100) * ledSegments)

  const goMode = (next: DeckMode) => {
    navigator.vibrate?.(10)
    setMode(next)
    if (next === 'day') p.onSelectTab('today')
    else if (next === 'ops') p.onSelectTab('chores')
    else if (next === 'fuel') p.onSelectTab('meals', fuelSub)
    else if (next === 'cal') p.onSelectTab('week')
    else if (next === 'comms') p.onSelectTab('us')
  }

  const isComms = mode === 'comms'

  return (
    <div className={`world-pocket${isComms ? ' is-comms-lock' : ''}`}>
      {/* Physical Hardware Top Bezel (Speaker Grille + Model ID + Hardware Keys) */}
      <header className="pocket-bezel">
        <div className="pocket-brand">
          <div className="pocket-grille" aria-hidden="true">
            {Array.from({ length: 12 }).map((_, i) => <i key={i} />)}
          </div>
          <div className="pocket-model">
            <strong>HEARTH // P-01</strong>
            <span>{(data.household.name || 'HOME UNIT').toUpperCase()}</span>
          </div>
        </div>
        <div className="pocket-hw-btns">
          <button type="button" className="pocket-mini-key" onClick={p.onRefresh} aria-label="Sync" title="Sync">
            <i className={`pocket-led${api.mode === 'local' ? ' is-amber' : ' is-green'}`} />
            <span>SYNC</span>
          </button>
          <button type="button" className="pocket-mini-key is-orange" onClick={p.onOpenStyle} aria-label="Switch app style and layout" title="Switch style">
            <PaletteIcon size={14} />
          </button>
          <button type="button" className="pocket-mini-key" onClick={p.onOpenOptions} aria-label="Options and settings" title="Settings">
            <GearIcon size={14} />
          </button>
        </div>
      </header>

      {/* Recessed Dark OLED Matrix Screen */}
      <section className="pocket-oled" aria-label="Live household readout">
        <div className="pocket-oled-row">
          <span className="oled-hi">{formatMonthDay(p.today).toUpperCase()}</span>
          <span>{weather?.available && weather.high != null ? `${Math.round(weather.high)}°F` : 'READY'}</span>
          <span className="oled-green">OPS {choresDone}/{todayChores.length}</span>
        </div>
        <div className="pocket-oled-main">
          {tonight
            ? `FUEL: ${tonight.title.toUpperCase()}${tonight.dinnerTime ? ` @ ${formatClock(tonight.dinnerTime)?.toUpperCase()}` : ''}`
            : events[0]
              ? `NEXT: ${events[0].title.toUpperCase()}`
              : 'STATUS: ALL SYSTEMS NOMINAL'}
        </div>
        <div className="pocket-oled-meter" aria-hidden="true">
          {Array.from({ length: ledSegments }).map((_, idx) => (
            <i key={idx} className={idx < litSegments ? (choresPct === 100 ? 'is-green' : 'is-lit') : ''} />
          ))}
        </div>
      </section>

      {/* 3D Mechanical Keycap Bank (TOP NAVIGATION — ZERO BOTTOM BAR!) */}
      <nav className="pocket-keybank" aria-label="Device modes">
        {([
          { id: 'day', num: '01', lbl: 'DAY' },
          { id: 'ops', num: '02', lbl: 'OPS' },
          { id: 'fuel', num: '03', lbl: 'FUEL' },
          { id: 'cal', num: '04', lbl: 'CAL' },
          { id: 'comms', num: '05', lbl: 'COMMS' },
        ] as const).map((k) => (
          <button
            key={k.id}
            type="button"
            className={`pocket-keycap${mode === k.id ? ' is-pressed' : ''}`}
            onClick={() => goMode(k.id)}
          >
            <span className="pocket-key-num">{k.num}</span>
            <strong className="pocket-key-lbl">{k.lbl}</strong>
            {k.id === 'comms' && p.badge > 0 && (
              <em className="pocket-key-badge">{p.badge > 9 ? '9+' : p.badge}</em>
            )}
          </button>
        ))}
      </nav>

      {/* Main Device Deck Body */}
      <main className={`pocket-deck-body${isComms ? ' is-comms-body' : ''}`}>
        {mode === 'day' && (
          <div className="pocket-cockpit">
            {/* 2x2 Tactile Macro Pad */}
            <div className="pocket-macro-grid" role="group" aria-label="Quick hardware actions">
              <button type="button" className="pocket-macro is-orange" onClick={() => setRouletteOpen(true)}>
                <span>🎲</span>
                <strong>SPIN FUEL</strong>
              </button>
              <button type="button" className="pocket-macro is-dark" onClick={() => setRemSheetOpen(true)}>
                <span>🔔</span>
                <strong>+ REMIND</strong>
              </button>
              <button type="button" className="pocket-macro" onClick={() => setDraftEvent(blank(p.today))}>
                <span>📅</span>
                <strong>+ PLAN</strong>
              </button>
              <button type="button" className="pocket-macro is-mustard" onClick={() => goMode('comms')}>
                <span>📻</span>
                <strong>COMMS{p.badge > 0 ? ` (${p.badge})` : ''}</strong>
              </button>
            </div>

            {notes.map((note) => (
              <article key={note.id} className="pocket-module is-alert">
                <div className="pocket-mod-head">
                  <span>MSG // {note.title.toUpperCase()}</span>
                  <button type="button" onClick={() => api.dismissNote(note.id)}>CLR</button>
                </div>
                <FormattedNote body={note.body} title={note.title} />
              </article>
            ))}

            {/* Physical Rocker-Switch Chore Bank */}
            <section className="pocket-module" aria-label="Chore switches">
              <div className="pocket-mod-head">
                <span>CHORE SWITCHBANK</span>
                <span>{choresDone}/{todayChores.length} ON</span>
              </div>
              {todayChores.length === 0 ? (
                <p className="pocket-empty">NO SWITCHES ARMED TODAY</p>
              ) : (
                <div className="pocket-switches">
                  {todayChores.map((inst) => {
                    const chore = data.chores.find((c) => c.id === inst.choreId)
                    if (!chore) return null
                    const isDone = inst.status === 'done'
                    const isDoing = inst.status === 'in_progress'
                    const who = inst.assigneeIds
                      .map((id) => people.find((x) => x.id === id)?.name)
                      .filter(Boolean)
                      .join(', ')
                    return (
                      <div key={inst.id} className={`pocket-switch-row${isDone ? ' is-done' : ''}`}>
                        <i className={`pocket-led${isDone ? ' is-green' : isDoing ? ' is-amber' : ''}`} />
                        <div className="pocket-sw-copy">
                          <strong>{chore.name}</strong>
                          <span>{(who || 'ANY').toUpperCase()} · {chore.durationMinutes}M</span>
                        </div>
                        <button
                          type="button"
                          className={`pocket-rocker${isDone ? ' is-on' : ''}`}
                          aria-pressed={isDone}
                          aria-label={`Toggle ${chore.name}`}
                          onClick={() => {
                            const next = isDone ? 'todo' : 'done'
                            navigator.vibrate?.(12)
                            api.setInstance(inst.id, { status: next })
                            if (next === 'done') p.onCelebrate(chore.name)
                          }}
                        >
                          <span>{isDone ? 'ON' : 'OFF'}</span>
                        </button>
                      </div>
                    )
                  })}
                </div>
              )}
            </section>

            {/* Recessed Schedule & Fuel Readout Module */}
            <section className="pocket-module is-dark-log" aria-label="Schedule readout">
              <div className="pocket-mod-head">
                <span>SCHEDULE &amp; FUEL LOG</span>
                <span>{events.length + meals.length + reminders.length} REC</span>
              </div>
              <div className="pocket-log-list">
                {events.map((ev) => (
                  <button key={ev.id} type="button" className="pocket-log-row" onClick={() => setDraftEvent(fromEvent(ev, p.today))}>
                    <span className="log-t">{ev.startTime ? formatClock(ev.startTime) : 'ALLDAY'}</span>
                    <strong>{ev.title}</strong>
                    <span className="log-tag">CAL</span>
                  </button>
                ))}
                {meals.map((meal) => (
                  <button
                    key={meal.id}
                    type="button"
                    className="pocket-log-row is-fuel"
                    onClick={() => (meal.recipeId ? setRecipeMeal(meal) : goMode('fuel'))}
                  >
                    <span className="log-t">{meal.dinnerTime ? formatClock(meal.dinnerTime) : 'DINNER'}</span>
                    <strong>{meal.title}</strong>
                    <span className="log-tag">{tonightRecipe ? 'REC' : 'FUEL'}</span>
                  </button>
                ))}
                {reminders.map((rem) => (
                  <button key={rem.id} type="button" className="pocket-log-row" onClick={() => api.completeReminder(rem.id)}>
                    <span className="log-t">{formatDue(rem.dueAt)}</span>
                    <strong>{rem.body}</strong>
                    <span className="log-tag is-done">DONE</span>
                  </button>
                ))}
                {events.length === 0 && meals.length === 0 && reminders.length === 0 && (
                  <p className="pocket-empty">TIMELINE CLEAR</p>
                )}
              </div>
            </section>
          </div>
        )}

        {mode === 'ops' && (
          <div className="pocket-sub-wrap">
            {/* 7-Column LED VU-Meter Equalizer */}
            <section className="pocket-module is-dark-log" aria-label="Weekly LED equalizer">
              <div className="pocket-mod-head">
                <span>7-DAY OPS VU-METER</span>
                <span>TAP COL TO SELECT</span>
              </div>
              <div className="pocket-vu-grid">
                {weekDays.map((dayIso) => {
                  const items = data.instances.filter((i) => i.date === dayIso)
                  const doneCount = items.filter((i) => i.status === 'done').length
                  const lit = items.length > 0 ? Math.max(1, Math.round((doneCount / items.length) * 6)) : 0
                  const allDone = items.length > 0 && doneCount === items.length
                  return (
                    <button
                      key={dayIso}
                      type="button"
                      className={`pocket-vu-col${dayIso === p.selected ? ' is-sel' : ''}${dayIso === p.today ? ' is-today' : ''}`}
                      onClick={() => p.onSelectDay(dayIso)}
                    >
                      <span className="pocket-vu-stack" aria-hidden="true">
                        {Array.from({ length: 6 }).map((_, idx) => {
                          const brickIdx = 5 - idx
                          const on = brickIdx < lit
                          return (
                            <i
                              key={idx}
                              className={on ? (allDone ? 'is-green' : brickIdx >= 4 ? 'is-orange' : 'is-amber') : ''}
                            />
                          )
                        })}
                      </span>
                      <em>{WEEKDAY_SHORT[weekdayIndex(dayIso)].slice(0, 1)}</em>
                    </button>
                  )
                })}
              </div>
            </section>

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

        {mode === 'fuel' && (
          <div className="pocket-sub-wrap">
            <div className="pocket-sub-keys" role="group" aria-label="Fuel modes">
              <button type="button" aria-pressed={fuelSub === 'plan'} onClick={() => setFuelSub('plan')}>
                PLAN &amp; SUPPLY
              </button>
              <button type="button" aria-pressed={fuelSub === 'recipes'} onClick={() => setFuelSub('recipes')}>
                RECIPE DECK
              </button>
            </div>
            {fuelSub === 'plan' ? (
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

        {mode === 'cal' && (
          <div className="pocket-sub-wrap">
            <WeekView
              weekStart={p.weekStart}
              selected={p.selected}
              today={p.today}
              onSelect={p.onSelectDay}
              onShift={p.onShiftWeek}
              onToday={p.onJumpToday}
              onOpenCarry={() => {}}
              onOpenMeals={() => goMode('fuel')}
            />
          </div>
        )}

        {mode === 'comms' && (
          <div className="pocket-comms-wrap">
            <UsView
              active
              focusMessageId={p.focusMessageId}
              onFocusHandled={p.onFocusHandled}
              onOpenOptions={p.onOpenOptions}
            />
          </div>
        )}
      </main>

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

      <Sheet open={remSheetOpen} title="NEW REMINDER" onClose={() => setRemSheetOpen(false)}>
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault()
            if (!remBody.trim()) return
            api.saveReminder({
              body: remBody.trim(),
              dueAt: new Date(remDue).toISOString(),
              personId: null,
              repeat: remRepeat,
            })
            setRemBody('')
            setRemSheetOpen(false)
          }}
        >
          <input value={remBody} onChange={(e) => setRemBody(e.target.value)} placeholder="Reminder label…" required />
          <div className="split-fields">
            <input type="datetime-local" value={remDue} onChange={(e) => setRemDue(e.target.value)} required />
            <select value={remRepeat} onChange={(e) => setRemRepeat(e.target.value as Repeat)}>
              <option value="none">Once</option>
              <option value="daily">Daily</option>
              <option value="weekly">Weekly</option>
            </select>
          </div>
          <button type="submit" className="btn btn-accent">ARM REMINDER</button>
        </form>
      </Sheet>

      <Sheet open={Boolean(draftEvent)} title={draftEvent?.isNew ? 'NEW PLAN' : 'EDIT PLAN'} onClose={() => setDraftEvent(null)}>
        {draftEvent && <EventForm key={draftEvent.id ?? `new-${p.today}`} initial={draftEvent} selected={p.today} onClose={() => setDraftEvent(null)} />}
      </Sheet>
    </div>
  )
}
