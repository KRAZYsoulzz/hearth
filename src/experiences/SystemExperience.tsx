import { useEffect, useState } from 'react'
import { addDays, formatClock, formatDayHeading, formatDue, formatMonthDay, WEEKDAY_SHORT, weekdayIndex } from '../dates.ts'
import { AISLE_LABELS, AISLE_ORDER, classifyAisle, type Aisle } from '../lib/groceries.ts'
import { dueChoresOn } from '../lib/dueChores.ts'
import { filterHiddenEvents } from '../lib/hiddenEvents.ts'
import { playSystemPing, playSystemQuestClear } from '../lib/manorSound.ts'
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

type SystemTab = 'status' | 'quests' | 'provisions' | 'timeline' | 'guild'

function defaultDueLocal(): string {
  const d = new Date()
  d.setMinutes(0, 0, 0)
  d.setHours(d.getHours() + 2)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function rankFromPct(pct: number): { label: string; isS: boolean } {
  if (pct >= 100) return { label: 'S-RANK', isS: true }
  if (pct >= 75) return { label: 'A-RANK', isS: false }
  if (pct >= 50) return { label: 'B-RANK', isS: false }
  if (pct >= 25) return { label: 'C-RANK', isS: false }
  return { label: 'E-RANK', isS: false }
}

/** Renders bespoke Nano Banana studio artwork if present; hides cleanly if not yet downloaded. */
function SystemArtLayer({ src }: { src: string }) {
  const [hidden, setHidden] = useState(false)
  if (hidden) return null
  return <img src={src} alt="" className="sys-art-layer" onError={() => setHidden(true)} />
}

/**
 * WORLD 4: THE SYSTEM — SOLO LEVELING / MODERN ACTION-RPG HOLOGRAPHIC HUD
 * Translucent chamfered cyan/violet System windows, organic mana-flicker voltage pulses,
 * sweeping holographic scanlines, live Player Rank & Daily Quest XP bar, +25 XP surge toasts,
 * Inventory loot-checklist, Dungeon Schedule radar, and locked-viewport Guild Comms.
 */
export function SystemExperience(p: WorldProps) {
  const api = useHousehold()
  const data = api.data

  const [tab, setTab] = useState<SystemTab>(() => {
    if (p.tab === 'chores') return 'quests'
    if (p.tab === 'meals') return 'provisions'
    if (p.tab === 'week') return 'timeline'
    if (p.tab === 'us') return 'guild'
    return 'status'
  })
  const [provSub, setProvSub] = useState<'plan' | 'inventory' | 'grimoire'>(
    p.mealsSubView === 'recipes' ? 'grimoire' : 'plan',
  )
  const [weather, setWeather] = useState<WeatherResult | null>(null)
  const [xpPop, setXpPop] = useState<{ key: number; text: string } | null>(null)
  const [invInput, setInvInput] = useState('')
  const [invToast, setInvToast] = useState<string | null>(null)
  const [showQuestMgr, setShowQuestMgr] = useState(false)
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
    return () => {
      alive = false
    }
  }, [householdId])

  if (!data) return null

  const people = [...data.people].sort((a, b) => a.sortOrder - b.sortOrder)
  const todayChores = dueChoresOn(data, p.today).instances
  const choresDone = todayChores.filter((i) => i.status === 'done').length
  const choresPct = todayChores.length > 0 ? Math.round((choresDone / todayChores.length) * 100) : 100
  const rank = rankFromPct(choresPct)

  const totalCleared = data.instances.filter((i) => i.status === 'done').length
  const playerLevel = Math.max(1, 1 + Math.floor(totalCleared / 4))

  const selectedChores = dueChoresOn(data, p.selected).instances
  const selectedDone = selectedChores.filter((i) => i.status === 'done').length
  const selectedPct = selectedChores.length > 0 ? Math.round((selectedDone / selectedChores.length) * 100) : 100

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

  const groceries = [...data.groceries].sort((a, b) => Number(a.done) - Number(b.done) || a.sortOrder - b.sortOrder)
  const openInv = groceries.filter((g) => !g.done)
  const doneInv = groceries.filter((g) => g.done)
  const byAisle = new Map<Aisle, GroceryItem[]>()
  for (const item of openInv) {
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

  const goTab = (next: SystemTab) => {
    navigator.vibrate?.(10)
    playSystemPing()
    setTab(next)
    if (next === 'status') p.onSelectTab('today')
    else if (next === 'quests') p.onSelectTab('chores')
    else if (next === 'provisions') p.onSelectTab('meals', provSub === 'grimoire' ? 'recipes' : 'plan')
    else if (next === 'timeline') p.onSelectTab('week')
    else if (next === 'guild') p.onSelectTab('us')
  }

  const triggerXpPop = (text: string) => {
    setXpPop((curr) => {
      const nextKey = (curr?.key ?? 0) + 1
      window.setTimeout(() => {
        setXpPop((latest) => (latest?.key === nextKey ? null : latest))
      }, 950)
      return { key: nextKey, text }
    })
  }

  const toggleQuest = (inst: ChoreInstance, choreName: string, list: ChoreInstance[]) => {
    const next = inst.status === 'done' ? 'todo' : 'done'
    navigator.vibrate?.(next === 'done' ? [12, 24, 18] : 8)
    api.setInstance(inst.id, { status: next })
    if (next === 'done') {
      const doneAfter = list.filter((x) => (x.id === inst.id ? true : x.status === 'done')).length
      const allCleared = list.length > 0 && doneAfter >= list.length
      playSystemQuestClear(allCleared)
      triggerXpPop(allCleared ? 'DAILY QUEST CLEARED!' : '+25 XP')
      p.onCelebrate(choreName)
    } else {
      playSystemPing()
    }
  }

  const handleSyncWeekIngredients = () => {
    let count = 0
    for (const rid of weekRecipeIds) {
      const rec = data.recipes.find((r) => r.id === rid)
      if (rec && rec.ingredients.length > 0) {
        api.addIngredientsToGroceries(rid, 1)
        count += rec.ingredients.length
      }
    }
    playSystemQuestClear(false)
    setInvToast(count > 0 ? `SYNCED ${weekRecipeIds.length} RECIPE MATS` : 'NO LINKED RECIPES THIS WEEK')
    window.setTimeout(() => setInvToast(null), 2600)
  }

  const isGuild = tab === 'guild'

  return (
    <div className={`world-system${isGuild ? ' is-guild-lock' : ''}`}>
      {/* Ambient floating mana particles */}
      <div className="sys-motes" aria-hidden="true">
        <i /><i /><i /><i /><i />
      </div>

      {/* Floating Holographic Top Command Bar */}
      <header className="sys-topbar">
        <div className="sys-brand">
          <span className="sys-sigil" aria-hidden="true"><span>!</span></span>
          <div className="sys-brand-copy">
            <span className="sys-brand-kicker">[ SYSTEM // LVL {playerLevel} ]</span>
            <strong className="sys-brand-title">{(data.household.name || 'Hilltop Hearth').toUpperCase()}</strong>
          </div>
        </div>
        <div className="sys-top-actions">
          <span className={`sys-rank-pill${rank.isS ? ' is-s' : ''}`}>{rank.label}</span>
          <button
            type="button"
            className="sys-icon-btn is-accent"
            onClick={() => {
              playSystemPing()
              p.onOpenStyle()
            }}
            aria-label="Switch style"
            title="Switch style"
          >
            <PaletteIcon size={16} />
          </button>
          <button
            type="button"
            className="sys-icon-btn"
            onClick={() => {
              playSystemPing()
              p.onOpenOptions()
            }}
            aria-label="Settings"
            title="Settings"
          >
            <GearIcon size={16} />
          </button>
        </div>
      </header>

      {/* Main Stage */}
      <main className={`sys-stage${isGuild ? ' is-guild-body' : ''}`} key={tab}>
        {/* 01 STATUS (TODAY) */}
        {tab === 'status' && (
          <>
            <section className="sys-hero" aria-label="System status notification">
              <SystemArtLayer src="/assets/system/system-hero.webp" />
              <div className="sys-scanline" aria-hidden="true" />
              <div className="sys-hero-inner">
                <div className="sys-notif-bar">
                  <span className="sys-notif-tag">[ ! ] SYSTEM NOTIFICATION</span>
                  <span className="sys-telemetry">
                    {formatMonthDay(p.today).toUpperCase()}
                    {weather?.available && weather.high != null ? ` // ${Math.round(weather.high)}°F` : ''}
                  </span>
                </div>

                <div className="sys-hero-title-row">
                  <div>
                    <h1>{choresPct === 100 ? 'Daily Quest Complete' : 'Daily Quest Active'}</h1>
                    <p className="sys-hero-sub">
                      {tonight
                        ? `Buff Meal: ${tonight.title}${tonight.dinnerTime ? ` (${formatClock(tonight.dinnerTime)})` : ''}`
                        : events[0]
                          ? `Next Raid: ${events[0].title}`
                          : 'All household systems standing by.'}
                    </p>
                  </div>
                  <div className="sys-lvl-box">
                    <span>LEVEL</span>
                    <strong>{playerLevel}</strong>
                  </div>
                </div>

                <div className="sys-xp-wrap">
                  <div className="sys-xp-labels">
                    <span>QUEST PROGRESS</span>
                    <strong>
                      {choresDone}/{todayChores.length} ({choresPct}%)
                    </strong>
                  </div>
                  <div className="sys-xp-track" role="progressbar" aria-valuenow={choresPct} aria-valuemin={0} aria-valuemax={100}>
                    <div
                      className={`sys-xp-fill${choresPct === 100 ? ' is-clear' : ''}`}
                      style={{ width: `${choresPct}%` }}
                    />
                  </div>
                </div>

                <div className="sys-quick-grid" role="group" aria-label="Quick System actions">
                  <button type="button" className="sys-quick-btn is-violet" onClick={() => { playSystemPing(); setRouletteOpen(true) }}>
                    <span>🎲</span>
                    <strong>ROULETTE</strong>
                  </button>
                  <button type="button" className="sys-quick-btn" onClick={() => { playSystemPing(); setRemSheetOpen(true) }}>
                    <span>⚡</span>
                    <strong>+ PING</strong>
                  </button>
                  <button type="button" className="sys-quick-btn" onClick={() => { playSystemPing(); setDraftEvent(blank(p.today)) }}>
                    <span>📅</span>
                    <strong>+ RAID</strong>
                  </button>
                  <button type="button" className="sys-quick-btn" onClick={() => goTab('guild')}>
                    <span>💬</span>
                    <strong>GUILD{p.badge > 0 ? ` (${p.badge})` : ''}</strong>
                  </button>
                </div>
              </div>
            </section>

            {/* System Logs (Morning Notes) */}
            {notes.map((note) => (
              <article key={note.id} className="sys-window is-alert">
                <div className="sys-win-head">
                  <span className="sys-win-label">LOG // {note.title}</span>
                  <button type="button" className="sys-win-action" onClick={() => api.dismissNote(note.id)}>
                    DISMISS
                  </button>
                </div>
                <FormattedNote body={note.body} title={note.title} />
              </article>
            ))}

            {/* Active Daily Quests (Chores) */}
            <section className="sys-window" aria-label="Daily quests">
              <div className="sys-win-head">
                <span className="sys-win-label">DAILY QUESTS</span>
                <button type="button" className="sys-win-action" onClick={() => goTab('quests')}>
                  ALL ({todayChores.length}) ›
                </button>
              </div>
              {todayChores.length === 0 ? (
                <p className="sys-empty">No daily quests assigned today — rest day buff active!</p>
              ) : (
                <div className="sys-quest-list">
                  {todayChores.slice(0, 6).map((inst) => {
                    const chore = data.chores.find((c) => c.id === inst.choreId)
                    if (!chore) return null
                    const isDone = inst.status === 'done'
                    const who = inst.assigneeIds
                      .map((id) => people.find((x) => x.id === id)?.name)
                      .filter(Boolean)
                      .join(', ')
                    return (
                      <div key={inst.id} className={`sys-quest-row${isDone ? ' is-done' : ''}`}>
                        <button
                          type="button"
                          className={`sys-quest-check${isDone ? ' is-done' : ''}`}
                          onClick={() => toggleQuest(inst, chore.name, todayChores)}
                          aria-label={`${isDone ? 'Uncheck' : 'Complete'} ${chore.name}`}
                        >
                          {isDone ? <span>✓</span> : null}
                        </button>
                        <div className="sys-quest-info">
                          <span className="sys-quest-name">{chore.name}</span>
                          <button
                            type="button"
                            className="sys-quest-who"
                            onClick={() => {
                              playSystemPing()
                              setAssigning(inst)
                            }}
                          >
                            {who || 'Unassigned · tap to assign'}
                          </button>
                        </div>
                        <span className="sys-xp-tag">{isDone ? 'CLEAR' : '+25 XP'}</span>
                      </div>
                    )
                  })}
                </div>
              )}
            </section>

            {/* Tonight's Buff Meal */}
            <section className="sys-window" aria-label="Tonight's dinner">
              <div className="sys-win-head">
                <span className="sys-win-label">TONIGHT&apos;S BUFF MEAL</span>
                <button type="button" className="sys-win-action" onClick={() => goTab('provisions')}>
                  PROVISIONS ›
                </button>
              </div>
              {tonight ? (
                <div className="sys-meal-card">
                  <div>
                    <h3 className="sys-meal-title">{tonight.title}</h3>
                    <p className="sys-meal-meta">
                      {tonight.dinnerTime ? `Ready by ${formatClock(tonight.dinnerTime)}` : 'Planned for tonight'}
                      {tonightRecipe ? ` · ${tonightRecipe.ingredients.length} ingredients` : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="sys-win-action"
                    onClick={() => {
                      playSystemPing()
                      if (tonightRecipe) setRecipeMeal(tonight)
                      else goTab('provisions')
                    }}
                  >
                    {tonightRecipe ? 'RECIPE' : 'OPEN'}
                  </button>
                </div>
              ) : (
                <div className="sys-meal-card">
                  <div>
                    <h3 className="sys-meal-title">No dinner queued yet</h3>
                    <p className="sys-meal-meta">Spin Dinner Roulette or open Provisions.</p>
                  </div>
                  <button type="button" className="sys-win-action" onClick={() => { playSystemPing(); setRouletteOpen(true) }}>
                    ROULETTE
                  </button>
                </div>
              )}
            </section>

            {/* Today's Raids (Calendar Events) */}
            <section className="sys-window" aria-label="Today's events">
              <div className="sys-win-head">
                <span className="sys-win-label">TODAY&apos;S RAIDS</span>
                <button type="button" className="sys-win-action" onClick={() => { playSystemPing(); setDraftEvent(blank(p.today)) }}>
                  + ADD
                </button>
              </div>
              {events.length === 0 ? (
                <p className="sys-empty">No scheduled raids today.</p>
              ) : (
                <div className="sys-event-list">
                  {events.map((ev) => (
                    <button
                      key={ev.id}
                      type="button"
                      className="sys-event-row"
                      style={{ width: '100%', textAlign: 'left', border: 'none', borderLeft: '3px solid var(--sys-cyan)', cursor: 'pointer' }}
                      onClick={() => {
                        playSystemPing()
                        setDraftEvent(fromEvent(ev, p.today))
                      }}
                    >
                      <span className="sys-event-time">
                        {ev.allDay ? 'ALL DAY' : formatClock(ev.startTime) || 'TIME'}
                      </span>
                      <span className="sys-event-title">{ev.title}</span>
                    </button>
                  ))}
                </div>
              )}
            </section>

            {/* Ping Alerts (Reminders) */}
            {reminders.length > 0 && (
              <section className="sys-window is-alert" aria-label="Reminders">
                <div className="sys-win-head">
                  <span className="sys-win-label">ACTIVE PINGS</span>
                  <span className="sys-win-meta">{reminders.length} DUE</span>
                </div>
                <div className="sys-quest-list">
                  {reminders.map((rem) => (
                    <div key={rem.id} className="sys-quest-row">
                      <button
                        type="button"
                        className="sys-quest-check"
                        onClick={() => {
                          playSystemQuestClear(false)
                          api.completeReminder(rem.id)
                        }}
                        aria-label={`Complete reminder ${rem.body}`}
                      />
                      <div className="sys-quest-info">
                        <span className="sys-quest-name">{rem.body}</span>
                        <span className="sys-quest-who">{formatDue(rem.dueAt)}</span>
                      </div>
                      <span className="sys-xp-tag">PING</span>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </>
        )}

        {/* 02 QUESTS (CHORES) */}
        {tab === 'quests' && (
          <>
            <header className="sys-mod-banner">
              <SystemArtLayer src="/assets/system/system-quests.webp" />
              <div className="sys-scanline" aria-hidden="true" />
              <div className="sys-mod-copy">
                <span className="sys-mod-code">MOD 02 // QUEST LOG</span>
                <h2>Daily Quests</h2>
                <span className="sys-mod-sub">
                  {selectedDone}/{selectedChores.length} cleared · {selectedPct}% XP
                </span>
              </div>
              <button
                type="button"
                className="sys-win-action"
                style={{ position: 'relative', zIndex: 2 }}
                onClick={() => {
                  playSystemPing()
                  setShowQuestMgr((v) => !v)
                }}
              >
                {showQuestMgr ? 'HIDE MGR' : 'MANAGE'}
              </button>
            </header>

            <div className="sys-day-stepper">
              <button type="button" className="sys-win-action" onClick={() => { playSystemPing(); p.onSelectDay(addDays(p.selected, -1)) }}>
                ‹ PREV
              </button>
              <strong>{formatDayHeading(p.selected)}</strong>
              <button type="button" className="sys-win-action" onClick={() => { playSystemPing(); p.onSelectDay(addDays(p.selected, 1)) }}>
                NEXT ›
              </button>
            </div>

            <section className="sys-window" aria-label="Quest checklist">
              <div className="sys-xp-wrap" style={{ marginBottom: 12 }}>
                <div className="sys-xp-labels">
                  <span>DAY XP GAUGE</span>
                  <strong>{selectedPct}%</strong>
                </div>
                <div className="sys-xp-track">
                  <div
                    className={`sys-xp-fill${selectedPct === 100 ? ' is-clear' : ''}`}
                    style={{ width: `${selectedPct}%` }}
                  />
                </div>
              </div>

              {selectedChores.length === 0 ? (
                <p className="sys-empty">No quests scheduled for this day.</p>
              ) : (
                <div className="sys-quest-list">
                  {selectedChores.map((inst) => {
                    const chore = data.chores.find((c) => c.id === inst.choreId)
                    if (!chore) return null
                    const isDone = inst.status === 'done'
                    const who = inst.assigneeIds
                      .map((id) => people.find((x) => x.id === id)?.name)
                      .filter(Boolean)
                      .join(', ')
                    return (
                      <div key={inst.id} className={`sys-quest-row${isDone ? ' is-done' : ''}`}>
                        <button
                          type="button"
                          className={`sys-quest-check${isDone ? ' is-done' : ''}`}
                          onClick={() => toggleQuest(inst, chore.name, selectedChores)}
                          aria-label={`${isDone ? 'Uncheck' : 'Complete'} ${chore.name}`}
                        >
                          {isDone ? <span>✓</span> : null}
                        </button>
                        <div className="sys-quest-info">
                          <span className="sys-quest-name">{chore.name}</span>
                          <button
                            type="button"
                            className="sys-quest-who"
                            onClick={() => {
                              playSystemPing()
                              setAssigning(inst)
                            }}
                          >
                            {who || 'Unassigned · tap to assign'}
                          </button>
                        </div>
                        <span className="sys-xp-tag">{isDone ? 'CLEAR' : '+25 XP'}</span>
                      </div>
                    )
                  })}
                </div>
              )}
            </section>

            {showQuestMgr && (
              <div className="sys-window">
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
          </>
        )}

        {/* 03 PROVISIONS (MEALS / INVENTORY / GRIMOIRE) */}
        {tab === 'provisions' && (
          <>
            <header className="sys-mod-banner">
              <SystemArtLayer src="/assets/system/system-inventory.webp" />
              <div className="sys-scanline" aria-hidden="true" />
              <div className="sys-mod-copy">
                <span className="sys-mod-code">MOD 03 // PROVISIONS</span>
                <h2>Buffs &amp; Inventory</h2>
                <span className="sys-mod-sub">
                  {tonight ? `Tonight: ${tonight.title}` : `${openInv.length} supplies queued`}
                </span>
              </div>
              <button
                type="button"
                className="sys-win-action"
                style={{ position: 'relative', zIndex: 2 }}
                onClick={() => {
                  playSystemPing()
                  setRouletteOpen(true)
                }}
              >
                ROULETTE
              </button>
            </header>

            <div className="sys-subtabs" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={provSub === 'plan'}
                className={`sys-subtab${provSub === 'plan' ? ' is-active' : ''}`}
                onClick={() => {
                  playSystemPing()
                  setProvSub('plan')
                }}
              >
                BUFF PLAN
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={provSub === 'inventory'}
                className={`sys-subtab${provSub === 'inventory' ? ' is-active' : ''}`}
                onClick={() => {
                  playSystemPing()
                  setProvSub('inventory')
                }}
              >
                INV ({openInv.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={provSub === 'grimoire'}
                className={`sys-subtab${provSub === 'grimoire' ? ' is-active' : ''}`}
                onClick={() => {
                  playSystemPing()
                  setProvSub('grimoire')
                }}
              >
                RECIPES
              </button>
            </div>

            {provSub === 'plan' && (
              <div className="sys-window">
                <MealsView
                  weekStart={p.weekStart}
                  selected={p.selected}
                  today={p.today}
                  onSelect={p.onSelectDay}
                  onShift={p.onShiftWeek}
                  onToday={p.onJumpToday}
                />
              </div>
            )}

            {provSub === 'inventory' && (
              <section className="sys-window" aria-label="Grocery inventory">
                <div className="sys-win-head">
                  <span className="sys-win-label">ITEM INVENTORY</span>
                  {weekRecipeIds.length > 0 && (
                    <button type="button" className="sys-win-action" onClick={handleSyncWeekIngredients}>
                      SYNC WEEK ({weekRecipeIds.length})
                    </button>
                  )}
                </div>

                {invToast && (
                  <p className="sys-win-meta" style={{ color: 'var(--sys-emerald)', marginBottom: 8 }}>
                    {invToast}
                  </p>
                )}

                <form
                  className="sys-inv-form"
                  onSubmit={(e) => {
                    e.preventDefault()
                    const trimmed = invInput.trim()
                    if (!trimmed) return
                    api.addGrocery(trimmed)
                    playSystemPing()
                    setInvInput('')
                  }}
                >
                  <input
                    value={invInput}
                    onChange={(e) => setInvInput(e.target.value)}
                    placeholder="Add grocery item…"
                    aria-label="Add grocery item"
                  />
                  <button type="submit" className="sys-win-action">+ ADD</button>
                </form>

                {openInv.length === 0 ? (
                  <p className="sys-empty">Inventory list cleared!</p>
                ) : (
                  AISLE_ORDER.map((aisle) => {
                    const items = byAisle.get(aisle)
                    if (!items || items.length === 0) return null
                    return (
                      <div key={aisle}>
                        <div className="sys-aisle-head">// {AISLE_LABELS[aisle]}</div>
                        <div className="sys-quest-list">
                          {items.map((item) => (
                            <div key={item.id} className="sys-quest-row">
                              <button
                                type="button"
                                className="sys-quest-check"
                                onClick={() => {
                                  playSystemQuestClear(false)
                                  api.toggleGrocery(item.id)
                                }}
                                aria-label={`Mark ${item.name} acquired`}
                              />
                              <div className="sys-quest-info">
                                <span className="sys-quest-name">{item.name}</span>
                              </div>
                              <button
                                type="button"
                                className="sys-win-action"
                                onClick={() => api.removeGrocery(item.id)}
                                aria-label={`Remove ${item.name}`}
                              >
                                ×
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    )
                  })
                )}

                {doneInv.length > 0 && (
                  <div style={{ marginTop: 14 }}>
                    <div className="sys-win-head">
                      <span className="sys-win-label">ACQUIRED ({doneInv.length})</span>
                      <button type="button" className="sys-win-action" onClick={() => api.clearDoneGroceries()}>
                        CLEAR
                      </button>
                    </div>
                    <div className="sys-quest-list">
                      {doneInv.map((item) => (
                        <div key={item.id} className="sys-quest-row is-done">
                          <button
                            type="button"
                            className="sys-quest-check is-done"
                            onClick={() => {
                              playSystemPing()
                              api.toggleGrocery(item.id)
                            }}
                            aria-label={`Uncheck ${item.name}`}
                          >
                            <span>✓</span>
                          </button>
                          <div className="sys-quest-info">
                            <span className="sys-quest-name">{item.name}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </section>
            )}

            {provSub === 'grimoire' && (
              <div className="sys-window">
                <RecipesView initialRecipeId={p.recipeIdFromHash} />
              </div>
            )}
          </>
        )}

        {/* 04 TIMELINE (WEEK / CALENDAR) */}
        {tab === 'timeline' && (
          <>
            <header className="sys-mod-banner">
              <SystemArtLayer src="/assets/system/system-timeline.webp" />
              <div className="sys-scanline" aria-hidden="true" />
              <div className="sys-mod-copy">
                <span className="sys-mod-code">MOD 04 // TIMELINE RADAR</span>
                <h2>Dungeon Schedule</h2>
                <span className="sys-mod-sub">{formatDayHeading(p.selected)}</span>
              </div>
              <button
                type="button"
                className="sys-win-action"
                style={{ position: 'relative', zIndex: 2 }}
                onClick={() => {
                  playSystemPing()
                  setDraftEvent(blank(p.selected))
                }}
              >
                + RAID
              </button>
            </header>

            <div className="sys-radar-strip" role="group" aria-label="7-day holographic schedule radar">
              {weekDays.map((iso) => {
                const dayEvs = filterHiddenEvents(eventsOnDate(data.events, iso))
                const dayCh = dueChoresOn(data, iso).instances
                const dayNum = iso.slice(8).replace(/^0/, '')
                const wd = WEEKDAY_SHORT[weekdayIndex(iso)]
                return (
                  <button
                    key={iso}
                    type="button"
                    className={`sys-radar-day${iso === p.selected ? ' is-selected' : ''}${iso === p.today ? ' is-today' : ''}`}
                    onClick={() => {
                      playSystemPing()
                      p.onSelectDay(iso)
                    }}
                  >
                    <span>{wd}</span>
                    <strong>{dayNum}</strong>
                    <div className="sys-radar-pips" aria-hidden="true">
                      {dayEvs.length > 0 && <i />}
                      {dayCh.length > 0 && <i className="is-violet" />}
                    </div>
                  </button>
                )
              })}
            </div>

            <div className="sys-window">
              <WeekView
                weekStart={p.weekStart}
                selected={p.selected}
                today={p.today}
                onSelect={p.onSelectDay}
                onShift={p.onShiftWeek}
                onToday={p.onJumpToday}
                onOpenCarry={() => p.onOpenOptions()}
                onOpenMeals={() => goTab('provisions')}
              />
            </div>
          </>
        )}

        {/* 05 GUILD (US CHAT — LOCKED VIEWPORT) */}
        {tab === 'guild' && (
          <>
            <header className="sys-mod-banner" style={{ padding: '10px 12px', flexShrink: 0 }}>
              <SystemArtLayer src="/assets/system/system-guild.webp" />
              <div className="sys-mod-copy">
                <span className="sys-mod-code">MOD 05 // GUILD CHANNEL</span>
                <h2 style={{ fontSize: '0.98rem' }}>Party Comms</h2>
              </div>
              <span className="sys-win-meta" style={{ position: 'relative', zIndex: 2 }}>
                {p.badge > 0 ? `${p.badge} NEW` : 'ONLINE'}
              </span>
            </header>
            <div className="sys-guild-wrap">
              <UsView
                active
                focusMessageId={p.focusMessageId}
                onFocusHandled={p.onFocusHandled}
                onOpenOptions={p.onOpenOptions}
              />
            </div>
          </>
        )}
      </main>

      {/* Floating Holographic Bottom Action Deck */}
      <nav className="sys-dock" aria-label="System HUD navigation">
        {(
          [
            { id: 'status', icon: '◈', label: 'STATUS' },
            { id: 'quests', icon: '⚔', label: 'QUESTS' },
            { id: 'provisions', icon: '🧪', label: 'ITEMS' },
            { id: 'timeline', icon: '⌖', label: 'RADAR' },
            { id: 'guild', icon: '❖', label: 'GUILD' },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            className={`sys-dock-btn${tab === item.id ? ' is-active' : ''}`}
            onClick={() => goTab(item.id)}
            aria-current={tab === item.id ? 'page' : undefined}
          >
            <span className="sys-dock-ico" aria-hidden="true">{item.icon}</span>
            <span className="sys-dock-lbl">{item.label}</span>
            {item.id === 'guild' && p.badge > 0 && <b className="sys-dock-badge">{p.badge}</b>}
          </button>
        ))}
      </nav>

      {/* Floating +XP Pop Notification */}
      {xpPop && (
        <div key={xpPop.key} className="sys-xp-toast" aria-live="polite">
          {xpPop.text}
        </div>
      )}

      {/* Shared Interactive Sheets (100% Feature Parity) */}
      <DinnerRouletteSheet
        open={rouletteOpen}
        recipes={data.recipes}
        plannedIds={new Set(data.meals.filter((m) => m.date === p.today && m.recipeId).map((m) => m.recipeId as string))}
        targetDate={p.today}
        onPlan={(recipe, date) => {
          api.planRecipe(recipe.id, date)
          playSystemQuestClear(false)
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

      <Sheet open={assigning !== null} onClose={() => setAssigning(null)} title="Assign party member">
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

      <Sheet open={draftEvent !== null} title={draftEvent?.id ? 'Edit raid event' : 'Schedule raid event'} onClose={() => setDraftEvent(null)}>
        {draftEvent && (
          <EventForm
            initial={draftEvent}
            selected={p.selected}
            onClose={() => setDraftEvent(null)}
          />
        )}
      </Sheet>

      <Sheet open={remSheetOpen} title="Add system ping" onClose={() => setRemSheetOpen(false)}>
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
            playSystemQuestClear(false)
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
          <button type="submit" className="btn btn-accent">Save ping</button>
        </form>
      </Sheet>
    </div>
  )
}
