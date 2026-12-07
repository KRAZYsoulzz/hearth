import { useState } from 'react'
import { addDays, formatClock, formatDayHeading, formatDue, formatMonthDay, WEEKDAY_SHORT, weekdayIndex } from '../dates.ts'
import { AISLE_LABELS, AISLE_ORDER, classifyAisle, type Aisle } from '../lib/groceries.ts'
import { dueChoresOn } from '../lib/dueChores.ts'
import { filterHiddenEvents } from '../lib/hiddenEvents.ts'
import { playSoftTap, playStampThump } from '../lib/manorSound.ts'
import { dueReminders, eventsOnDate, visibleNotes } from '../schedule.ts'
import { useHousehold } from '../state/HouseholdContext.tsx'
import type { ChoreInstance, GroceryItem, Meal } from '../types.ts'
import { GearIcon, PersonMultiChips, Sheet } from '../components/bits.tsx'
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

const FRIDGE_HEROES: Record<Exclude<FridgeTab, 'door'>, { img: string; title: string }> = {
  postits: { img: '/assets/fridge/fridge-corkboard.webp', title: 'Sticky Notes Wall' },
  menu: { img: '/assets/fridge/fridge-pantry.webp', title: 'Kitchen Menu & Receipt' },
  calendar: { img: '/assets/fridge/fridge-calendar.webp', title: 'Kitchen Planner' },
  board: { img: '/assets/fridge/fridge-familyboard.webp', title: 'Family Message Board' },
}

function FridgeHeroBanner({
  tab,
  subtitle,
  onBack,
  rightSlot,
}: {
  tab: Exclude<FridgeTab, 'door'>
  subtitle: string
  onBack: () => void
  rightSlot?: React.ReactNode
}) {
  const meta = FRIDGE_HEROES[tab]
  return (
    <header className={`fridge-studio-hero is-${tab}`}>
      <img src={meta.img} alt="" className="fridge-studio-hero-img" />
      <div className="fridge-studio-hero-scrim" aria-hidden="true" />
      <div className="fridge-studio-hero-inner">
        <button type="button" className="fridge-back-magnet" onClick={onBack}>
          ← Door
        </button>
        <div className="fridge-studio-hero-copy">
          <h2>{meta.title}</h2>
          <span>{subtitle}</span>
        </div>
        {rightSlot}
      </div>
    </header>
  )
}

/**
 * WORLD 2: THE FRIDGE (Nano Banana Pro Tactile Edition)
 * Real photographed oak chalkboard, sunlit corkboard Sticky Notes Wall, kitchen pantry
 * Menu & Thermal Supermarket Receipt, sunlit linen planner, Polaroid family board,
 * wooden rubber-stamp DONE! thump + spring slam, and physical brass folder index tabs.
 */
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
  const [menuTab, setMenuTab] = useState<'plan' | 'receipt' | 'recipes'>(
    p.mealsSubView === 'recipes' ? 'recipes' : 'plan',
  )
  const [filterPersonId, setFilterPersonId] = useState<string | null>(null)
  const [quickGrocery, setQuickGrocery] = useState('')
  const [receiptToast, setReceiptToast] = useState<string | null>(null)
  const [showManageChores, setShowManageChores] = useState(false)
  const [assigning, setAssigning] = useState<ChoreInstance | null>(null)
  const [rouletteOpen, setRouletteOpen] = useState(false)
  const [recipeMeal, setRecipeMeal] = useState<Meal | null>(null)
  const [draftEvent, setDraftEvent] = useState<Draft | null>(null)

  if (!data) return null

  const people = [...data.people].sort((a, b) => a.sortOrder - b.sortOrder)
  const allTodayChores = dueChoresOn(data, p.today).instances
  const todayChores = filterPersonId
    ? allTodayChores.filter((i) => i.assigneeIds.includes(filterPersonId))
    : allTodayChores
  const choresDone = todayChores.filter((i) => i.status === 'done').length

  const selectedChores = dueChoresOn(data, p.selected).instances
  const selectedDone = selectedChores.filter((i) => i.status === 'done').length
  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(p.weekStart, i))

  const tonight = data.meals.find((m) => m.date === p.today) ?? null
  const tonightRecipe = tonight?.recipeId ? data.recipes.find((r) => r.id === tonight.recipeId) ?? null : null
  const events = filterHiddenEvents(eventsOnDate(data.events, p.today))
  const reminders = dueReminders(data.reminders, p.today, data.household.timezone)
  const notes = visibleNotes(data.notes, p.today)
  const groceries = [...data.groceries].sort((a, b) => Number(a.done) - Number(b.done) || a.sortOrder - b.sortOrder)
  const openGroceries = groceries.filter((g) => !g.done)
  const doneGroceries = groceries.filter((g) => g.done)

  const byAisle = new Map<Aisle, GroceryItem[]>()
  for (const item of openGroceries) {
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

  const brandText = (data.household.name || 'OUR HEARTH').trim().toUpperCase()
  const brandWords = brandText.split(/\s+/).filter(Boolean)
  const brandLen = brandText.length
  const brandSizeClass = brandLen >= 15 ? ' is-long' : brandLen >= 11 ? ' is-med' : ''

  const goView = (next: FridgeTab) => {
    navigator.vibrate?.(10)
    playSoftTap()
    setView(next)
    if (next === 'door') p.onSelectTab('today')
    else if (next === 'postits') p.onSelectTab('chores')
    else if (next === 'menu') p.onSelectTab('meals', menuTab === 'recipes' ? 'recipes' : 'plan')
    else if (next === 'calendar') p.onSelectTab('week')
    else if (next === 'board') p.onSelectTab('us')
  }

  const toggleSticky = (inst: ChoreInstance, choreName: string) => {
    const next = inst.status === 'done' ? 'todo' : 'done'
    navigator.vibrate?.(next === 'done' ? [18, 30, 12] : 8)
    api.setInstance(inst.id, { status: next })
    if (next === 'done') {
      playStampThump()
      p.onCelebrate(choreName)
    } else {
      playSoftTap()
    }
  }

  const handlePullWeekGroceries = () => {
    let added = 0
    for (const rid of weekRecipeIds) {
      const rec = data.recipes.find((r) => r.id === rid)
      if (rec && rec.ingredients.length > 0) {
        api.addIngredientsToGroceries(rid, 1)
        added += rec.ingredients.length
      }
    }
    playStampThump()
    setReceiptToast(
      added > 0
        ? `Printed ${weekRecipeIds.length} dinner recipe${weekRecipeIds.length === 1 ? '' : 's'} onto receipt!`
        : 'No linked dinner recipes this week yet.',
    )
    window.setTimeout(() => setReceiptToast(null), 2600)
  }

  const isBoard = view === 'board'

  return (
    <div className={`world-fridge${isBoard ? ' is-board-lock' : ''}`}>
      {/* Magnetic Plastic Alphabet Header */}
      <header className="fridge-top">
        <button
          type="button"
          className={`fridge-magnets${brandSizeClass}`}
          style={{ border: 0, background: 'transparent', padding: 0 }}
          onClick={() => goView('door')}
          aria-label={data.household.name || 'Hearth'}
        >
          {(() => {
            let colorIdx = 0
            return brandWords.map((word, wIdx) => (
              <span key={`${word}-${wIdx}`} className="fridge-word">
                {word.split('').map((ch, cIdx) => {
                  const i = colorIdx++
                  return (
                    <span
                      key={`${ch}-${cIdx}`}
                      className="fridge-letter"
                      style={{
                        color: MAGNET_COLORS[i % MAGNET_COLORS.length],
                        transform: `rotate(${(i % 2 === 0 ? -1 : 1) * (2.5 + (i % 4))}deg)`,
                      }}
                    >
                      {ch}
                    </span>
                  )
                })}
              </span>
            ))
          })()}
        </button>

        <div className="fridge-top-pins">
          <button type="button" className="fridge-pin-btn" onClick={p.onRefresh} aria-label="Refresh" title="Refresh">
            <span className={`fridge-pin-dot${api.mode === 'local' ? ' is-local' : ''}`} />
          </button>
          <button type="button" className="fridge-pin-btn is-accent" onClick={p.onOpenStyle} aria-label="Switch style" title="Switch style">
            <PaletteIcon size={15} />
          </button>
          <button type="button" className="fridge-pin-btn" onClick={p.onOpenOptions} aria-label="Settings" title="Settings">
            <GearIcon size={15} />
          </button>
        </div>
      </header>

      <main className={`fridge-surface${isBoard ? ' is-board-surface' : ''}`} key={view}>
        {view === 'door' && (
          <div className="fridge-door">
            {/* Tilted Instant Polaroid Family Magnets */}
            <div className="fridge-polaroids" role="group" aria-label="Filter by family member">
              <button
                type="button"
                className={`fridge-polaroid${filterPersonId === null ? ' is-on' : ''}`}
                style={{ transform: 'rotate(-2.5deg)' }}
                onClick={() => { playSoftTap(); setFilterPersonId(null) }}
              >
                <span className="fridge-dot-mag" style={{ background: '#d9483b' }} />
                <div className="fridge-pol-pic is-all">
                  <img src="/assets/fridge/fridge-magnet-badge.webp" alt="" className="polaroid-all-art" />
                </div>
                <em>All</em>
              </button>
              {people.map((person, i) => (
                <button
                  key={person.id}
                  type="button"
                  className={`fridge-polaroid${filterPersonId === person.id ? ' is-on' : ''}`}
                  style={{ transform: `rotate(${i % 2 === 0 ? 2.2 : -1.8}deg)` }}
                  onClick={() => { playSoftTap(); setFilterPersonId((cur) => (cur === person.id ? null : person.id)) }}
                >
                  <span className="fridge-dot-mag" style={{ background: person.color || MAGNET_COLORS[(i + 1) % MAGNET_COLORS.length] }} />
                  <div className="fridge-pol-pic">
                    <PersonMark person={person} size={34} />
                  </div>
                  <em>{person.name}</em>
                </button>
              ))}
            </div>

            {/* Real Photographed Oak-Framed Slate Blackboard: Tonight's Special */}
            <section className="fridge-chalkboard has-photo" aria-label="Tonight's dinner chalkboard">
              <img src="/assets/fridge/fridge-chalkboard.webp" alt="" className="fridge-chalk-photo" />
              <div className="fridge-chalk-scrim" aria-hidden="true" />
              <div className="fridge-chalk-content">
                <div className="fridge-chalk-head">
                  <span>★ TONIGHT&apos;S SPECIAL · {formatMonthDay(p.today).toUpperCase()}</span>
                  <button
                    type="button"
                    className="fridge-chalk-spin"
                    onClick={() => { playSoftTap(); setRouletteOpen(true) }}
                  >
                    🎲 Spin
                  </button>
                </div>
                {tonight ? (
                  <button
                    type="button"
                    className="fridge-chalk-main"
                    onClick={() => (tonightRecipe ? setRecipeMeal(tonight) : goView('menu'))}
                  >
                    <strong>{tonight.title}</strong>
                    <span>
                      {tonight.dinnerTime ? formatClock(tonight.dinnerTime) : 'Tap to open kitchen menu'}
                      {tonightRecipe ? ' · View recipe & timers ›' : ''}
                    </span>
                  </button>
                ) : (
                  <button type="button" className="fridge-chalk-main" onClick={() => setRouletteOpen(true)}>
                    <strong>Nothing on the board yet</strong>
                    <span>Tap to spin Dinner Roulette or plan tonight ›</span>
                  </button>
                )}
              </div>
            </section>

            {/* Pip Notes Pinned as Cream Index Cards */}
            {notes.map((note) => (
              <article key={note.id} className="fridge-index-card">
                <span className="fridge-clip" aria-hidden="true" />
                <div className="fridge-index-head">
                  <strong>{note.title}</strong>
                  <button type="button" onClick={() => api.dismissNote(note.id)}>Tear off</button>
                </div>
                <FormattedNote body={note.body} title={note.title} />
              </article>
            ))}

            {/* 2-Column Angled Post-It Sticky Note Chores (Tap to slam red DONE! rubber stamp!) */}
            <section className="fridge-postits-section" aria-label="Chore sticky notes">
              <div className="fridge-sec-label">
                <span>STICKY NOTES · {choresDone}/{todayChores.length} STAMPED</span>
                <button type="button" onClick={() => goView('postits')}>Full wall ›</button>
              </div>
              {todayChores.length === 0 ? (
                <div className="fridge-postit is-yellow">
                  <span className="fridge-tape" />
                  <strong>No chores stuck up today!</strong>
                  <span className="fridge-postit-meta">Enjoy the clean fridge door.</span>
                </div>
              ) : (
                <div className="fridge-postit-grid">
                  {todayChores.map((inst, idx) => {
                    const chore = data.chores.find((c) => c.id === inst.choreId)
                    if (!chore) return null
                    const isDone = inst.status === 'done'
                    const who = inst.assigneeIds
                      .map((id) => people.find((x) => x.id === id)?.name)
                      .filter(Boolean)
                      .join(', ')
                    return (
                      <button
                        key={inst.id}
                        type="button"
                        className={`fridge-postit is-${POSTIT_TONES[idx % POSTIT_TONES.length]}${isDone ? ' is-done' : ''}`}
                        style={{ transform: `rotate(${idx % 2 === 0 ? -1.4 : 1.5}deg)` }}
                        onClick={() => toggleSticky(inst, chore.name)}
                      >
                        <span className="fridge-tape" />
                        <strong>{chore.name}</strong>
                        <span className="fridge-postit-meta">{who || 'Anyone'} · {chore.durationMinutes}m</span>
                        {isDone && <span className="fridge-stamp">DONE!</span>}
                      </button>
                    )
                  })}
                </div>
              )}
            </section>

            {/* Torn Paper Agenda Slip (Events + Reminders) */}
            <section className="fridge-torn-slip" aria-label="Today's plans and reminders">
              <span className="slip-magnet-art" aria-hidden="true">
                <img src="/assets/fridge/fridge-magnet-badge.webp" alt="" />
              </span>
              <div className="fridge-slip-head">
                <strong>ON THE DOOR TODAY</strong>
                <button type="button" onClick={() => setDraftEvent(blank(p.today))}>+ Add</button>
              </div>
              {events.length === 0 && reminders.length === 0 ? (
                <p className="fridge-slip-empty">Clear schedule on the door today.</p>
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
                        <span className="fridge-slip-time">{formatDue(rem.dueAt)}</span>
                        <strong>{rem.body}</strong>
                        <em>Done ✓</em>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {/* Perforated Thermal Supermarket Receipt Grocery List */}
            <section className="fridge-receipt" aria-label="Grocery receipt">
              <div className="fridge-receipt-head">
                <strong>*** GROCERY LIST ***</strong>
                <span>{openGroceries.length} TO GRAB</span>
              </div>
              <form
                className="fridge-receipt-add"
                onSubmit={(e) => {
                  e.preventDefault()
                  const trimmed = quickGrocery.trim()
                  if (!trimmed) return
                  api.addGrocery(trimmed)
                  playSoftTap()
                  setQuickGrocery('')
                }}
              >
                <input
                  value={quickGrocery}
                  onChange={(e) => setQuickGrocery(e.target.value)}
                  placeholder="+ Write item on list…"
                  aria-label="Add grocery item"
                />
                <button type="submit">ADD</button>
              </form>
              <ul className="fridge-receipt-lines">
                {groceries.slice(0, 8).map((item) => (
                  <li key={item.id} className={item.done ? 'is-done' : ''}>
                    <button
                      type="button"
                      onClick={() => { playSoftTap(); api.toggleGrocery(item.id) }}
                    >
                      <span>{item.done ? '[X]' : '[ ]'}</span>
                      <strong>{item.name}</strong>
                    </button>
                  </li>
                ))}
              </ul>
              {groceries.length === 0 && (
                <p className="fridge-receipt-empty">RECEIPT CLEAR — TAP ABOVE TO ADD</p>
              )}
              {groceries.length > 8 && (
                <button
                  type="button"
                  className="fridge-receipt-more"
                  onClick={() => { setMenuTab('receipt'); goView('menu') }}
                >
                  SEE ALL {groceries.length} ITEMS ON FULL RECEIPT ›
                </button>
              )}
              <div className="fridge-receipt-foot">--------------------------------</div>
            </section>
          </div>
        )}

        {/* CUSTOM STICKY NOTES WALL (NOTES TAB) */}
        {view === 'postits' && (
          <div className="fridge-sub-wrap">
            <FridgeHeroBanner
              tab="postits"
              subtitle={`${selectedDone} of ${selectedChores.length} stamped · ${formatDayHeading(p.selected)}`}
              onBack={() => goView('door')}
            />

            <section className="fridge-day-strip" aria-label="Choose day">
              <button type="button" className="fridge-wk-arrow" onClick={() => p.onShiftWeek(-1)} aria-label="Previous week">‹</button>
              <div className="fridge-day-cells">
                {weekDays.map((dayIso) => {
                  const items = data.instances.filter((i) => i.date === dayIso)
                  const done = items.filter((i) => i.status === 'done').length
                  const complete = items.length > 0 && done === items.length
                  return (
                    <button
                      key={dayIso}
                      type="button"
                      className={`fridge-day-cell${dayIso === p.selected ? ' is-sel' : ''}${dayIso === p.today ? ' is-today' : ''}`}
                      onClick={() => { playSoftTap(); p.onSelectDay(dayIso) }}
                    >
                      <span>{WEEKDAY_SHORT[weekdayIndex(dayIso)]}</span>
                      <strong>{Number(dayIso.slice(8, 10))}</strong>
                      <em>{complete ? '✓' : items.length > 0 ? '•' : ''}</em>
                    </button>
                  )
                })}
              </div>
              <button type="button" className="fridge-wk-arrow" onClick={() => p.onShiftWeek(1)} aria-label="Next week">›</button>
            </section>

            <div className="fridge-sec-label">
              <span>TAP ANY NOTE TO SLAM DONE!</span>
              <button type="button" onClick={() => setShowManageChores((v) => !v)}>
                {showManageChores ? 'Hide manager' : '+ Manage & Honey-Do'}
              </button>
            </div>

            {selectedChores.length === 0 ? (
              <div className="fridge-postit is-mint">
                <span className="fridge-tape" />
                <strong>No sticky notes for {formatDayHeading(p.selected)}.</strong>
                <span className="fridge-postit-meta">Tap + Manage &amp; Honey-Do above to pin chores.</span>
              </div>
            ) : (
              <div className="fridge-postit-grid">
                {selectedChores.map((inst, idx) => {
                  const chore = data.chores.find((c) => c.id === inst.choreId)
                  if (!chore) return null
                  const isDone = inst.status === 'done'
                  const who = inst.assigneeIds
                    .map((id) => people.find((x) => x.id === id)?.name)
                    .filter(Boolean)
                    .join(', ')
                  return (
                    <div
                      key={inst.id}
                      className={`fridge-postit is-${POSTIT_TONES[idx % POSTIT_TONES.length]}${isDone ? ' is-done' : ''}`}
                      style={{ transform: `rotate(${idx % 2 === 0 ? -1.4 : 1.4}deg)` }}
                    >
                      <span className="fridge-tape" />
                      <button
                        type="button"
                        className="postit-tap-area"
                        onClick={() => toggleSticky(inst, chore.name)}
                      >
                        <strong>{chore.name}</strong>
                        <span className="fridge-postit-meta">{chore.durationMinutes} min</span>
                      </button>
                      <button
                        type="button"
                        className="postit-who-chip"
                        onClick={() => setAssigning(inst)}
                      >
                        {who || 'Assign'}
                      </button>
                      {isDone && <span className="fridge-stamp">DONE!</span>}
                    </div>
                  )
                })}
              </div>
            )}

            {showManageChores && (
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

        {/* CUSTOM KITCHEN MENU & FULL THERMAL RECEIPT (MENU TAB) */}
        {view === 'menu' && (
          <div className="fridge-sub-wrap">
            <FridgeHeroBanner
              tab="menu"
              subtitle={tonight ? `Tonight: ${tonight.title}` : 'Weekly menu, grocery receipt & recipes'}
              onBack={() => goView('door')}
              rightSlot={
                <button type="button" className="fridge-hero-spin" onClick={() => setRouletteOpen(true)}>
                  🎲 Spin
                </button>
              }
            />

            <div className="fridge-menu-tabs" role="tablist">
              <button type="button" role="tab" aria-selected={menuTab === 'plan'} onClick={() => { playSoftTap(); setMenuTab('plan') }}>
                Dinner Menu
              </button>
              <button type="button" role="tab" aria-selected={menuTab === 'receipt'} onClick={() => { playSoftTap(); setMenuTab('receipt') }}>
                Receipt ({openGroceries.length})
              </button>
              <button type="button" role="tab" aria-selected={menuTab === 'recipes'} onClick={() => { playSoftTap(); setMenuTab('recipes') }}>
                Recipe Box
              </button>
            </div>

            {menuTab === 'plan' && (
              <MealsView
                weekStart={p.weekStart}
                selected={p.selected}
                today={p.today}
                onSelect={p.onSelectDay}
                onShift={p.onShiftWeek}
                onToday={p.onJumpToday}
              />
            )}

            {menuTab === 'receipt' && (
              <section className="fridge-receipt is-full-receipt" aria-label="Full grocery receipt">
                <div className="fridge-receipt-head">
                  <strong>*** KROGER MARKET RECEIPT ***</strong>
                  <span>{doneGroceries.length}/{groceries.length} BAGGED</span>
                </div>
                <form
                  className="fridge-receipt-add"
                  onSubmit={(e) => {
                    e.preventDefault()
                    const trimmed = quickGrocery.trim()
                    if (!trimmed) return
                    api.addGrocery(trimmed)
                    playSoftTap()
                    setQuickGrocery('')
                  }}
                >
                  <input
                    value={quickGrocery}
                    onChange={(e) => setQuickGrocery(e.target.value)}
                    placeholder="+ Add item to receipt…"
                    aria-label="Add grocery item"
                  />
                  <button type="submit">ADD</button>
                </form>

                {weekRecipeIds.length > 0 && (
                  <button type="button" className="receipt-pull-btn" onClick={handlePullWeekGroceries}>
                    + PRINT THIS WEEK&apos;S DINNER INGREDIENTS ({weekRecipeIds.length})
                  </button>
                )}
                {receiptToast && <div className="receipt-toast">{receiptToast}</div>}

                {openGroceries.length === 0 ? (
                  <p className="fridge-receipt-empty">ALL ITEMS BAGGED!</p>
                ) : (
                  AISLE_ORDER.map((aisle) => {
                    const items = byAisle.get(aisle)
                    if (!items || items.length === 0) return null
                    return (
                      <div key={aisle} className="receipt-aisle">
                        <div className="receipt-aisle-head">-- {AISLE_LABELS[aisle].toUpperCase()} --</div>
                        <ul className="fridge-receipt-lines">
                          {items.map((item) => (
                            <li key={item.id} className="receipt-row-wrap">
                              <button
                                type="button"
                                onClick={() => { playSoftTap(); api.toggleGrocery(item.id) }}
                              >
                                <span>[ ]</span>
                                <strong>{item.name}</strong>
                              </button>
                              <button type="button" className="receipt-del" onClick={() => api.removeGrocery(item.id)} aria-label={`Remove ${item.name}`}>
                                ×
                              </button>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )
                  })
                )}

                {doneGroceries.length > 0 && (
                  <div className="receipt-aisle">
                    <div className="receipt-aisle-head is-done-head">
                      <span>-- IN CART ({doneGroceries.length}) --</span>
                      <button type="button" onClick={() => api.clearDoneGroceries()}>CLEAR</button>
                    </div>
                    <ul className="fridge-receipt-lines">
                      {doneGroceries.map((item) => (
                        <li key={item.id} className="is-done">
                          <button
                            type="button"
                            onClick={() => api.toggleGrocery(item.id)}
                          >
                            <span>[X]</span>
                            <strong>{item.name}</strong>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                <div className="fridge-receipt-foot">================================</div>
              </section>
            )}

            {menuTab === 'recipes' && <RecipesView initialRecipeId={p.recipeIdFromHash} />}
          </div>
        )}

        {view === 'calendar' && (
          <div className="fridge-sub-wrap">
            <FridgeHeroBanner
              tab="calendar"
              subtitle={formatDayHeading(p.selected)}
              onBack={() => goView('door')}
            />
            <WeekView
              weekStart={p.weekStart}
              selected={p.selected}
              today={p.today}
              onSelect={p.onSelectDay}
              onShift={p.onShiftWeek}
              onToday={p.onJumpToday}
              onOpenCarry={() => p.onOpenOptions()}
              onOpenMeals={() => goView('menu')}
            />
          </div>
        )}

        {view === 'board' && (
          <div className="fridge-board-wrap">
            <FridgeHeroBanner
              tab="board"
              subtitle="Family & House Pip"
              onBack={() => goView('door')}
            />
            <div className="fridge-board-chat">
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

      {/* Physical Brass / Manila Folder Index Tabs along bottom */}
      <nav className="fridge-tabs" aria-label="Fridge sections">
        <button type="button" className={view === 'door' ? 'is-on' : ''} onClick={() => goView('door')}>
          <span>🧲</span>
          <em>Door</em>
        </button>
        <button type="button" className={view === 'postits' ? 'is-on' : ''} onClick={() => goView('postits')}>
          <span>📝</span>
          <em>Notes</em>
        </button>
        <button type="button" className={view === 'menu' ? 'is-on' : ''} onClick={() => goView('menu')}>
          <span>🍳</span>
          <em>Menu</em>
        </button>
        <button type="button" className={view === 'calendar' ? 'is-on' : ''} onClick={() => goView('calendar')}>
          <span>📅</span>
          <em>Week</em>
        </button>
        <button type="button" className={view === 'board' ? 'is-on' : ''} onClick={() => goView('board')}>
          <span>💬</span>
          <em>Board</em>
          {p.badge > 0 && <b>{p.badge}</b>}
        </button>
      </nav>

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

      <Sheet open={assigning !== null} onClose={() => setAssigning(null)} title="Who's on this sticky note?">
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
            <button type="button" className="btn btn-accent" onClick={() => setAssigning(null)}>Done</button>
          </div>
        )}
      </Sheet>

      <Sheet open={draftEvent !== null} title={draftEvent?.id ? 'Edit plan' : 'Add to the door'} onClose={() => setDraftEvent(null)}>
        {draftEvent && (
          <EventForm
            initial={draftEvent}
            selected={p.today}
            onClose={() => setDraftEvent(null)}
          />
        )}
      </Sheet>
    </div>
  )
}
