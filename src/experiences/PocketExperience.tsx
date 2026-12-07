import { useEffect, useState } from 'react'
import { addDays, formatClock, formatDayHeading, formatDue, formatMonthDay, WEEKDAY_SHORT, weekdayIndex } from '../dates.ts'
import { AISLE_LABELS, AISLE_ORDER, classifyAisle, type Aisle } from '../lib/groceries.ts'
import { dueChoresOn } from '../lib/dueChores.ts'
import { filterHiddenEvents } from '../lib/hiddenEvents.ts'
import { playMechClick, playSynthToggle } from '../lib/manorSound.ts'
import { fetchWeather, type WeatherResult } from '../lib/weather.ts'
import { dueReminders, eventsOnDate, visibleNotes } from '../schedule.ts'
import { useHousehold } from '../state/HouseholdContext.tsx'
import type { ChoreInstance, GroceryItem, Meal, Repeat } from '../types.ts'
import { GearIcon, PersonMultiChips, Sheet } from '../components/bits.tsx'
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
const DECK_ORDER: DeckMode[] = ['day', 'ops', 'fuel', 'cal', 'comms']

const DECK_FACEPLATES: Record<Exclude<DeckMode, 'day'>, { img: string; code: string; label: string }> = {
  ops: { img: '/assets/pocket/pocket-ops.webp', code: 'MOD 02 // SEQUENCER', label: 'OPS SWITCHBANK' },
  fuel: { img: '/assets/pocket/pocket-fuel.webp', code: 'MOD 03 // THERMAL', label: 'FUEL & SUPPLY' },
  cal: { img: '/assets/pocket/pocket-cal.webp', code: 'MOD 04 // TAPE DECK', label: 'TIMELINE REEL' },
  comms: { img: '/assets/pocket/pocket-comms.webp', code: 'MOD 05 // FIELD TX', label: 'HOUSE PIP COMMS' },
}

function PocketFaceplate({
  mode,
  meta,
  rightSlot,
}: {
  mode: Exclude<DeckMode, 'day'>
  meta: string
  rightSlot?: React.ReactNode
}) {
  const fp = DECK_FACEPLATES[mode]
  return (
    <header className={`pocket-faceplate is-${mode}`}>
      <img src={fp.img} alt="" className="pocket-fp-img" />
      <div className="pocket-fp-scrim" aria-hidden="true" />
      <div className="pocket-fp-inner">
        <div className="pocket-fp-copy">
          <span className="pocket-fp-code">{fp.code}</span>
          <h2>{fp.label}</h2>
          <span className="pocket-fp-meta">{meta}</span>
        </div>
        {rightSlot}
      </div>
    </header>
  )
}

function defaultDueLocal(): string {
  const d = new Date()
  d.setMinutes(0, 0, 0)
  d.setHours(d.getHours() + 2)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/**
 * WORLD 3: POCKET DECK (HEARTH // P-01 — Nano Banana Pro Industrial Hardware Edition)
 * Teenage Engineering anodized aluminum hardware synth: live rotating CNC knurled orange
 * rotary encoder dial, recessed OLED display, top 3D mechanical keycap bank, bespoke hardware
 * module faceplates for every mode, glowing 7-day LED VU-meter sequencer, physical chore
 * rocker switchbank, OLED Supply Manifest, tape transport calendar & field radio comms.
 */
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
  const [fuelSub, setFuelSub] = useState<'plan' | 'supply' | 'recipes'>(
    p.mealsSubView === 'recipes' ? 'recipes' : 'plan',
  )
  const [weather, setWeather] = useState<WeatherResult | null>(null)
  const [supplyInput, setSupplyInput] = useState('')
  const [supplyToast, setSupplyToast] = useState<string | null>(null)
  const [showOpsMgr, setShowOpsMgr] = useState(false)
  const [assigning, setAssigning] = useState<ChoreInstance | null>(null)
  const [rouletteOpen, setRouletteOpen] = useState(false)
  const [recipeMeal, setRecipeMeal] = useState<Meal | null>(null)
  const [draftEvent, setDraftEvent] = useState<Draft | null>(null)
  const [remSheetOpen, setRemSheetOpen] = useState(false)
  const [remBody, setRemBody] = useState('')
  const [remDue, setRemDue] = useState(() => defaultDueLocal())
  const [remRepeat, setRemRepeat] = useState<Repeat>('none')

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

  const selectedChores = dueChoresOn(data, p.selected).instances
  const selectedDone = selectedChores.filter((i) => i.status === 'done').length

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

  const groceries = [...data.groceries].sort((a, b) => Number(a.done) - Number(b.done) || a.sortOrder - b.sortOrder)
  const openSupply = groceries.filter((g) => !g.done)
  const doneSupply = groceries.filter((g) => g.done)
  const supplyPct = groceries.length > 0 ? Math.round((doneSupply.length / groceries.length) * 100) : 0
  const byAisle = new Map<Aisle, GroceryItem[]>()
  for (const item of openSupply) {
    const aisle = classifyAisle(item.name)
    const list = byAisle.get(aisle) ?? []
    list.push(item)
    byAisle.set(aisle, list)
  }
  const weekRecipeIds = Array.from(
    new Set(
      weekDays.flatMap((d) =>
        data.meals.filter((m) => m.date === d && m.recipeId).map((m) => m.recipeId as string),
      ),
    ),
  )

  const dialDeg = DECK_ORDER.indexOf(mode) * 72

  const goMode = (next: DeckMode) => {
    navigator.vibrate?.(10)
    playMechClick()
    setMode(next)
    if (next === 'day') p.onSelectTab('today')
    else if (next === 'ops') p.onSelectTab('chores')
    else if (next === 'fuel') p.onSelectTab('meals', fuelSub === 'recipes' ? 'recipes' : 'plan')
    else if (next === 'cal') p.onSelectTab('week')
    else if (next === 'comms') p.onSelectTab('us')
  }

  const cycleDial = () => {
    const nextIdx = (DECK_ORDER.indexOf(mode) + 1) % DECK_ORDER.length
    goMode(DECK_ORDER[nextIdx])
  }

  const toggleSwitch = (inst: ChoreInstance, choreName: string) => {
    const next = inst.status === 'done' ? 'todo' : 'done'
    navigator.vibrate?.(12)
    playSynthToggle(next === 'done')
    api.setInstance(inst.id, { status: next })
    if (next === 'done') p.onCelebrate(choreName)
  }

  const handleSyncWeekSupply = () => {
    let count = 0
    for (const rid of weekRecipeIds) {
      const rec = data.recipes.find((r) => r.id === rid)
      if (rec && rec.ingredients.length > 0) {
        api.addIngredientsToGroceries(rid, 1)
        count += rec.ingredients.length
      }
    }
    playSynthToggle(true)
    setSupplyToast(count > 0 ? `SYNCED ${weekRecipeIds.length} RECIPE MANIFESTS` : 'NO LINKED RECIPES THIS WEEK')
    window.setTimeout(() => setSupplyToast(null), 2600)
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
          <button type="button" className="pocket-mini-key" onClick={() => { playMechClick(); p.onRefresh() }} aria-label="Sync" title="Sync">
            <i className={`pocket-led${api.mode === 'local' ? ' is-amber' : ' is-green'}`} />
            <span>SYNC</span>
          </button>
          <button type="button" className="pocket-mini-key is-orange" onClick={() => { playMechClick(); p.onOpenStyle() }} aria-label="Switch style" title="Switch style">
            <PaletteIcon size={14} />
          </button>
          <button type="button" className="pocket-mini-key" onClick={() => { playMechClick(); p.onOpenOptions() }} aria-label="Settings" title="Settings">
            <GearIcon size={14} />
          </button>
        </div>
      </header>

      {/* Recessed Dark OLED Matrix Screen + Live Rotating CNC Knurled Dial */}
      <section className="pocket-oled-strip" aria-label="Live household readout and rotary dial">
        <div className="pocket-oled">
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
        </div>

        <button
          type="button"
          className="pocket-rotary-btn"
          onClick={cycleDial}
          aria-label="Turn rotary mode dial"
          title="Tap to turn rotary dial to next mode"
        >
          <img
            src="/assets/pocket/pocket-dial.webp"
            alt=""
            className="pocket-rotary-img"
            style={{ transform: `scale(1.18) rotate(${dialDeg}deg)` }}
          />
          <span className="pocket-rotary-cap">MODE</span>
        </button>
      </section>

      {/* TOP 3D Mechanical Keycap Navigation Bank (ZERO Bottom Tab Bar!) */}
      <nav className="pocket-keybank" aria-label="Pocket Deck modes">
        {(
          [
            { id: 'day', num: '01', label: 'DAY' },
            { id: 'ops', num: '02', label: 'OPS' },
            { id: 'fuel', num: '03', label: 'FUEL' },
            { id: 'cal', num: '04', label: 'CAL' },
            { id: 'comms', num: '05', label: 'COMMS' },
          ] as const
        ).map((key) => (
          <button
            key={key.id}
            type="button"
            className={`pocket-keycap${mode === key.id ? ' is-pressed' : ''}`}
            onClick={() => goMode(key.id)}
          >
            <span className="pocket-key-num">{key.num}</span>
            <strong className="pocket-key-lbl">{key.label}</strong>
            {key.id === 'comms' && p.badge > 0 && <b className="pocket-key-badge">{p.badge}</b>}
          </button>
        ))}
      </nav>

      {/* Main Hardware Stage */}
      <main className={`pocket-deck-body${isComms ? ' is-comms-body' : ''}`} key={mode}>
        {mode === 'day' && (
          <div className="pocket-cockpit">
            {/* 2x2 Tactile Hardware Macro Pad */}
            <div className="pocket-macro-grid" role="group" aria-label="Quick hardware actions">
              <button type="button" className="pocket-macro is-orange" onClick={() => { playMechClick(); setRouletteOpen(true) }}>
                <span>🎲</span>
                <strong>SPIN FUEL</strong>
              </button>
              <button type="button" className="pocket-macro is-dark" onClick={() => { playMechClick(); setRemSheetOpen(true) }}>
                <span>🔔</span>
                <strong>+ REMIND</strong>
              </button>
              <button type="button" className="pocket-macro" onClick={() => { playMechClick(); setDraftEvent(blank(p.today)) }}>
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
                          onClick={() => toggleSwitch(inst, chore.name)}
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

        {/* 02 OPS: CNC SEQUENCER FACEPLATE + 7-DAY LED VU-METER + HARDWARE SWITCHBANK */}
        {mode === 'ops' && (
          <div className="pocket-sub-wrap">
            <PocketFaceplate
              mode="ops"
              meta={`${selectedDone}/${selectedChores.length} ARMED · ${formatDayHeading(p.selected).toUpperCase()}`}
              rightSlot={
                <button type="button" className="pocket-fp-btn" onClick={() => { playMechClick(); setShowOpsMgr((v) => !v) }}>
                  {showOpsMgr ? 'CLOSE MGR' : '+ MGR'}
                </button>
              }
            />

            {/* 7-Column LED VU-Meter Equalizer */}
            <section className="pocket-module is-dark-log" aria-label="Weekly LED equalizer">
              <div className="pocket-mod-head">
                <span>7-DAY OPS VU-METER</span>
                <div className="pocket-vu-nav">
                  <button type="button" onClick={() => { playMechClick(); p.onShiftWeek(-1) }}>‹ WK</button>
                  <button type="button" onClick={() => { playMechClick(); p.onShiftWeek(1) }}>WK ›</button>
                </div>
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
                      onClick={() => { playMechClick(); p.onSelectDay(dayIso) }}
                    >
                      <div className="pocket-vu-stack" aria-hidden="true">
                        {Array.from({ length: 6 }).map((_, seg) => {
                          const level = 6 - seg
                          const on = level <= lit && items.length > 0
                          const tone = allDone ? 'is-green' : level >= 5 ? 'is-orange' : 'is-amber'
                          return <i key={seg} className={on ? tone : ''} />
                        })}
                      </div>
                      <em>{WEEKDAY_SHORT[weekdayIndex(dayIso)].slice(0, 1)}</em>
                    </button>
                  )
                })}
              </div>
            </section>

            {/* Hardware Switchbank for Selected Day */}
            <section className="pocket-module" aria-label="Selected day switchbank">
              <div className="pocket-mod-head">
                <span>BANK // {formatDayHeading(p.selected).toUpperCase()}</span>
                <span>{selectedDone}/{selectedChores.length} ON</span>
              </div>
              {selectedChores.length === 0 ? (
                <p className="pocket-empty">NO SWITCHES ASSIGNED — TAP + MGR ABOVE</p>
              ) : (
                <div className="pocket-switches">
                  {selectedChores.map((inst) => {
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
                          <button type="button" className="pocket-assign-tag" onClick={() => setAssigning(inst)}>
                            {(who || 'ASSIGN').toUpperCase()} · {chore.durationMinutes}M ▾
                          </button>
                        </div>
                        <button
                          type="button"
                          className={`pocket-rocker${isDone ? ' is-on' : ''}`}
                          aria-pressed={isDone}
                          onClick={() => toggleSwitch(inst, chore.name)}
                        >
                          <span>{isDone ? 'ON' : 'OFF'}</span>
                        </button>
                      </div>
                    )
                  })}
                </div>
              )}
            </section>

            {showOpsMgr && (
              <ChoresView
                weekStart={p.weekStart}
                selected={p.selected}
                today={p.today}
                onSelect={p.onSelectDay}
                onShift={p.onShiftWeek}
                onToday={p.onJumpToday}
                onCelebrate={p.onCelebrate}
              />
            )}
          </div>
        )}

        {/* 03 FUEL: ANALOG THERMAL FACEPLATE + 3-KEY BANK + OLED SUPPLY MANIFEST */}
        {mode === 'fuel' && (
          <div className="pocket-sub-wrap">
            <PocketFaceplate
              mode="fuel"
              meta={tonight ? `TONIGHT: ${tonight.title.toUpperCase()}` : 'DINNER PLAN, SUPPLY MANIFEST & RECIPES'}
              rightSlot={
                <button type="button" className="pocket-fp-btn is-hot" onClick={() => { playMechClick(); setRouletteOpen(true) }}>
                  SPIN
                </button>
              }
            />

            <div className="pocket-sub-keys is-three">
              <button
                type="button"
                aria-pressed={fuelSub === 'plan'}
                onClick={() => { playMechClick(); setFuelSub('plan') }}
              >
                01 DINNER
              </button>
              <button
                type="button"
                aria-pressed={fuelSub === 'supply'}
                onClick={() => { playMechClick(); setFuelSub('supply') }}
              >
                02 SUPPLY ({openSupply.length})
              </button>
              <button
                type="button"
                aria-pressed={fuelSub === 'recipes'}
                onClick={() => { playMechClick(); setFuelSub('recipes') }}
              >
                03 RECIPES
              </button>
            </div>

            {fuelSub === 'plan' && (
              <MealsView
                weekStart={p.weekStart}
                selected={p.selected}
                today={p.today}
                onSelect={p.onSelectDay}
                onShift={p.onShiftWeek}
                onToday={p.onJumpToday}
              />
            )}

            {fuelSub === 'supply' && (
              <section className="pocket-module is-dark-log" aria-label="Supply manifest">
                <div className="pocket-mod-head">
                  <span>SUPPLY MANIFEST</span>
                  <span className="oled-green">{doneSupply.length}/{groceries.length} ({supplyPct}%)</span>
                </div>
                <div className="pocket-oled-meter" aria-hidden="true" style={{ marginBottom: 10 }}>
                  {Array.from({ length: 10 }).map((_, idx) => (
                    <i key={idx} className={idx < Math.round(supplyPct / 10) ? 'is-green' : ''} />
                  ))}
                </div>

                <form
                  className="pocket-supply-add"
                  onSubmit={(e) => {
                    e.preventDefault()
                    const trimmed = supplyInput.trim()
                    if (!trimmed) return
                    api.addGrocery(trimmed)
                    playMechClick()
                    setSupplyInput('')
                  }}
                >
                  <input
                    value={supplyInput}
                    onChange={(e) => setSupplyInput(e.target.value)}
                    placeholder="ADD SUPPLY ITEM…"
                    aria-label="Add supply item"
                  />
                  <button type="submit">+ ADD</button>
                </form>

                {weekRecipeIds.length > 0 && (
                  <button type="button" className="pocket-sync-recipes" onClick={handleSyncWeekSupply}>
                    ↻ SYNC WEEK DINNER INGREDIENTS ({weekRecipeIds.length})
                  </button>
                )}
                {supplyToast && <div className="pocket-supply-toast">{supplyToast}</div>}

                <div className="pocket-log-list">
                  {openSupply.length === 0 ? (
                    <p className="pocket-empty">SUPPLY MANIFEST CLEAR</p>
                  ) : (
                    AISLE_ORDER.map((aisle) => {
                      const items = byAisle.get(aisle)
                      if (!items || items.length === 0) return null
                      return (
                        <div key={aisle} className="pocket-supply-aisle">
                          <span className="pocket-aisle-code">// {AISLE_LABELS[aisle].toUpperCase()}</span>
                          {items.map((item) => (
                            <div key={item.id} className="pocket-supply-row">
                              <button
                                type="button"
                                className="pocket-log-row"
                                onClick={() => { playSynthToggle(true); api.toggleGrocery(item.id) }}
                              >
                                <span className="log-tag">[ ]</span>
                                <strong>{item.name}</strong>
                              </button>
                              <button type="button" className="pocket-supply-del" onClick={() => api.removeGrocery(item.id)} aria-label={`Remove ${item.name}`}>
                                ×
                              </button>
                            </div>
                          ))}
                        </div>
                      )
                    })
                  )}

                  {doneSupply.length > 0 && (
                    <div className="pocket-supply-aisle">
                      <div className="pocket-mod-head" style={{ marginTop: 8 }}>
                        <span>PACKED ({doneSupply.length})</span>
                        <button type="button" onClick={() => api.clearDoneGroceries()}>CLR ALL</button>
                      </div>
                      {doneSupply.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          className="pocket-log-row is-packed"
                          onClick={() => { playSynthToggle(false); api.toggleGrocery(item.id) }}
                        >
                          <span className="log-tag is-done">OK</span>
                          <strong>{item.name}</strong>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </section>
            )}

            {fuelSub === 'recipes' && <RecipesView initialRecipeId={p.recipeIdFromHash} />}
          </div>
        )}

        {/* 04 CAL: REEL-TO-REEL TAPE TRANSPORT TIMELINE */}
        {mode === 'cal' && (
          <div className="pocket-sub-wrap">
            <PocketFaceplate mode="cal" meta={formatDayHeading(p.selected).toUpperCase()} />
            <WeekView
              weekStart={p.weekStart}
              selected={p.selected}
              today={p.today}
              onSelect={p.onSelectDay}
              onShift={p.onShiftWeek}
              onToday={p.onJumpToday}
              onOpenCarry={() => p.onOpenOptions()}
              onOpenMeals={() => goMode('fuel')}
            />
          </div>
        )}

        {/* 05 COMMS: FIELD RADIO TRANSCEIVER + LOCKED-VIEWPORT HOUSE PIP CHAT */}
        {mode === 'comms' && (
          <div className="pocket-comms-wrap">
            <PocketFaceplate
              mode="comms"
              meta={p.badge > 0 ? `${p.badge} INCOMING TRANSMISSIONS` : 'CHANNEL CLEAR · HOUSE PIP'}
            />
            <div className="pocket-comms-chat">
              <UsView
                active
                focusMessageId={p.focusMessageId}
                onFocusHandled={p.onFocusHandled}
                onOpenOptions={p.onOpenOptions}
              />
            </div>
          </div>
        )}
      </main>

      <DinnerRouletteSheet
        open={rouletteOpen}
        recipes={data.recipes}
        plannedIds={new Set(data.meals.filter((m) => m.date === p.today && m.recipeId).map((m) => m.recipeId as string))}
        targetDate={p.today}
        onPlan={(recipe, date) => {
          api.planRecipe(recipe.id, date)
          setRouletteOpen(false)
        }}
        onOpenRecipe={(recipe) => {
          setRouletteOpen(false)
          setRecipeMeal({
            id: `preview-${recipe.id}`,
            date: p.today,
            title: recipe.title,
            cookId: null,
            cookIds: [],
            notes: '',
            recipeUrl: '',
            recipeId: recipe.id,
            dinnerTime: null,
          })
        }}
        onClose={() => setRouletteOpen(false)}
      />

      <RecipeSheet
        meal={recipeMeal}
        recipe={recipeMeal?.recipeId ? data.recipes.find((r) => r.id === recipeMeal.recipeId) ?? null : null}
        onClose={() => setRecipeMeal(null)}
      />

      <Sheet open={assigning !== null} onClose={() => setAssigning(null)} title="Assign switch operator">
        {assigning && (
          <div className="stack">
            <PersonMultiChips
              people={people}
              value={assigning.assigneeIds}
              onChange={(ids) => {
                api.setInstance(assigning.id, { assigneeIds: ids })
                setAssigning({ ...assigning, assigneeIds: ids })
              }}
            />
            <button type="button" className="btn btn-accent" onClick={() => setAssigning(null)}>Confirm</button>
          </div>
        )}
      </Sheet>

      <Sheet open={draftEvent !== null} title={draftEvent?.id ? 'Edit event' : 'Log new event'} onClose={() => setDraftEvent(null)}>
        {draftEvent && (
          <EventForm
            initial={draftEvent}
            selected={p.today}
            onClose={() => setDraftEvent(null)}
          />
        )}
      </Sheet>

      <Sheet open={remSheetOpen} title="Add reminder" onClose={() => setRemSheetOpen(false)}>
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault()
            if (!remBody.trim()) return
            api.saveReminder({
              body: remBody.trim(),
              personId: null,
              dueAt: new Date(remDue).toISOString(),
              repeat: remRepeat,
            })
            playSynthToggle(true)
            setRemBody('')
            setRemSheetOpen(false)
          }}
        >
          <input value={remBody} onChange={(e) => setRemBody(e.target.value)} placeholder="Reminder note…" />
          <input type="datetime-local" value={remDue} onChange={(e) => setRemDue(e.target.value)} />
          <select value={remRepeat} onChange={(e) => setRemRepeat(e.target.value as Repeat)}>
            <option value="none">One-time</option>
            <option value="daily">Daily</option>
            <option value="weekly">Weekly</option>
          </select>
          <button type="submit" className="btn btn-accent">Save reminder</button>
        </form>
      </Sheet>
    </div>
  )
}
