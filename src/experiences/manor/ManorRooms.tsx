import { useState } from 'react'
import { addDays, formatClock, formatDayHeading, WEEKDAY_SHORT, weekdayIndex } from '../../dates.ts'
import { AISLE_LABELS, AISLE_ORDER, classifyAisle, type Aisle } from '../../lib/groceries.ts'
import { dueChoresOn } from '../../lib/dueChores.ts'
import { playSealChime, playSoftTap } from '../../lib/manorSound.ts'
import { useHousehold } from '../../state/HouseholdContext.tsx'
import type { ChoreInstance, GroceryItem, Meal } from '../../types.ts'
import { PersonMark } from '../../components/Face.tsx'
import { ChoresView } from '../../components/ChoresView.tsx'
import { MealsView } from '../../components/MealsView.tsx'
import { RecipeCard } from '../../components/RecipeCard.tsx'
import { RecipesView } from '../../components/RecipesView.tsx'
import { UsView } from '../../components/UsView.tsx'
import { WeekView } from '../../components/WeekView.tsx'
import { PersonMultiChips, Sheet } from '../../components/bits.tsx'
import type { WorldProps } from '../worldTypes.ts'
import { HearthFlameGauge, RoomHeroBanner, WaxSealStamp, WickerBasketMeter } from './ManorArt.tsx'

export function ManorQuestsRoom({
  world,
  onBack,
}: {
  world: WorldProps
  onBack: () => void
}) {
  const api = useHousehold()
  const data = api.data
  const [burstId, setBurstId] = useState<string | null>(null)
  const [assigning, setAssigning] = useState<ChoreInstance | null>(null)
  const [showManage, setShowManage] = useState(false)

  if (!data) return null

  const days = Array.from({ length: 7 }, (_, idx) => addDays(world.weekStart, idx))
  const dayQuests = dueChoresOn(data, world.selected).instances
  const doneCount = dayQuests.filter((i) => i.status === 'done').length
  const dayPct = dayQuests.length > 0 ? Math.round((doneCount / dayQuests.length) * 100) : 100
  const people = [...data.people].sort((a, b) => a.sortOrder - b.sortOrder)

  const toggleSeal = (inst: ChoreInstance, choreName: string) => {
    const next = inst.status === 'done' ? 'todo' : 'done'
    navigator.vibrate?.(next === 'done' ? [14, 40, 18] : 8)
    api.setInstance(inst.id, { status: next })
    if (next === 'done') {
      const willAllDone = doneCount + 1 >= dayQuests.length
      playSealChime(willAllDone)
      setBurstId(inst.id)
      window.setTimeout(() => setBurstId((cur) => (cur === inst.id ? null : cur)), 650)
      world.onCelebrate(choreName)
    } else {
      playSoftTap()
    }
  }

  return (
    <div className="manor-room-view">
      <RoomHeroBanner
        room="quests"
        title="Quest Board"
        subtitle={`${doneCount} of ${dayQuests.length} sealed · ${formatDayHeading(world.selected)}`}
        onBack={onBack}
        rightSlot={<HearthFlameGauge pct={dayPct} done={doneCount} total={dayQuests.length} />}
      />

      {/* Interactive 7-Day Star Ribbon */}
      <section className="manor-day-ribbon" aria-label="Choose day">
        <button type="button" className="manor-week-nav" onClick={() => world.onShiftWeek(-1)} aria-label="Previous week">‹</button>
        <div className="manor-day-cells">
          {days.map((dayIso) => {
            const items = data.instances.filter((i) => i.date === dayIso)
            const done = items.filter((i) => i.status === 'done').length
            const complete = items.length > 0 && done === items.length
            const isSel = dayIso === world.selected
            const isToday = dayIso === world.today
            return (
              <button
                key={dayIso}
                type="button"
                className={`manor-day-cell${isSel ? ' is-sel' : ''}${isToday ? ' is-today' : ''}${complete ? ' is-complete' : ''}`}
                onClick={() => { playSoftTap(); world.onSelectDay(dayIso) }}
              >
                <span className="m-day-w">{WEEKDAY_SHORT[weekdayIndex(dayIso)]}</span>
                <strong>{Number(dayIso.slice(8, 10))}</strong>
                <span className="m-day-star" aria-hidden="true">
                  {complete ? '★' : items.length > 0 ? '·' : ''}
                </span>
              </button>
            )
          })}
        </div>
        <button type="button" className="manor-week-nav" onClick={() => world.onShiftWeek(1)} aria-label="Next week">›</button>
      </section>

      {/* Pinned Parchment Quest Cards */}
      <section className="manor-quest-board" aria-label="Pinned quests">
        <div className="manor-section-head">
          <span>PINNED QUESTS</span>
          <button type="button" className="manor-text-action" onClick={() => setShowManage((v) => !v)}>
            {showManage ? 'Hide repeating & Honey-Do' : '+ Manage & Honey-Do'}
          </button>
        </div>

        {dayQuests.length === 0 ? (
          <div className="manor-empty-scroll">
            <p>All clear on the quest board for {formatDayHeading(world.selected)}.</p>
          </div>
        ) : (
          <div className="manor-parchment-list">
            {dayQuests.map((inst) => {
              const chore = data.chores.find((c) => c.id === inst.choreId)
              if (!chore) return null
              const isDone = inst.status === 'done'
              const isDoing = inst.status === 'in_progress'
              const assignedPeople = inst.assigneeIds
                .map((id) => people.find((x) => x.id === id))
                .filter((x): x is NonNullable<typeof x> => Boolean(x))
              return (
                <article key={inst.id} className={`manor-parchment-card${isDone ? ' is-done' : ''}${isDoing ? ' is-doing' : ''}`}>
                  <span className="manor-brass-tack" aria-hidden="true" />
                  <WaxSealStamp
                    done={isDone}
                    bursting={burstId === inst.id}
                    label={isDone ? `Unseal ${chore.name}` : `Seal ${chore.name} done`}
                    onClick={() => toggleSeal(inst, chore.name)}
                  />
                  <div className="manor-quest-body">
                    <strong>{chore.name}</strong>
                    <div className="manor-quest-meta">
                      <span>{chore.durationMinutes} min</span>
                      <button
                        type="button"
                        className={`manor-doing-pill${isDoing ? ' is-on' : ''}`}
                        onClick={() => {
                          playSoftTap()
                          api.setInstance(inst.id, { status: isDoing ? 'todo' : 'in_progress' })
                        }}
                      >
                        {isDoing ? 'In progress' : isDone ? 'Sealed' : 'Start'}
                      </button>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="manor-crest-btn"
                    onClick={() => setAssigning(inst)}
                    aria-label={`Assign ${chore.name}`}
                  >
                    {assignedPeople.length > 0 ? (
                      <div className="manor-crest-stack">
                        {assignedPeople.slice(0, 2).map((person) => (
                          <PersonMark key={person.id} person={person} size={28} />
                        ))}
                      </div>
                    ) : (
                      <span className="manor-crest-any">Any</span>
                    )}
                  </button>
                </article>
              )
            })}
          </div>
        )}
      </section>

      {/* Full Chore Management & Honey-Do Drawer */}
      {showManage && (
        <div className="manor-manage-drawer">
          <ChoresView
            weekStart={world.weekStart}
            selected={world.selected}
            today={world.today}
            onSelect={world.onSelectDay}
            onShift={world.onShiftWeek}
            onToday={world.onJumpToday}
            onCelebrate={world.onCelebrate}
          />
        </div>
      )}

      {/* Family Crest Assignee Sheet */}
      <Sheet open={assigning !== null} onClose={() => setAssigning(null)} title="Who is taking this quest?">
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
            <button type="button" className="btn btn-accent" onClick={() => setAssigning(null)}>
              Done
            </button>
          </div>
        )}
      </Sheet>
    </div>
  )
}

export function ManorKitchenRoom({
  world,
  initialSub,
  onBack,
  onOpenRoulette,
}: {
  world: WorldProps
  initialSub: 'plan' | 'recipes'
  onBack: () => void
  onOpenRoulette: () => void
}) {
  const api = useHousehold()
  const data = api.data
  const [sub, setSub] = useState<'feast' | 'basket' | 'cookbook'>(initialSub === 'recipes' ? 'cookbook' : 'feast')
  const [newItem, setNewItem] = useState('')
  const [toast, setToast] = useState<string | null>(null)
  const [openRecipeMeal, setOpenRecipeMeal] = useState<Meal | null>(null)

  if (!data) return null

  const days = Array.from({ length: 7 }, (_, idx) => addDays(world.weekStart, idx))
  const selectedMeals = data.meals.filter((m) => m.date === world.selected)
  const featuredMeal = selectedMeals[0] ?? null
  const featuredRecipe = featuredMeal?.recipeId
    ? data.recipes.find((r) => r.id === featuredMeal.recipeId) ?? null
    : null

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
      days
        .flatMap((d) => data.meals.filter((m) => m.date === d && m.recipeId).map((m) => m.recipeId as string)),
    ),
  )

  const handlePullWeekGroceries = () => {
    let added = 0
    for (const rid of weekRecipeIds) {
      const rec = data.recipes.find((r) => r.id === rid)
      if (rec && rec.ingredients.length > 0) {
        api.addIngredientsToGroceries(rid, 1)
        added += rec.ingredients.length
      }
    }
    playSealChime(false)
    setToast(added > 0 ? `Added ingredients from ${weekRecipeIds.length} planned dinner${weekRecipeIds.length === 1 ? '' : 's'}!` : 'No recipes linked to this week yet.')
    window.setTimeout(() => setToast(null), 2600)
  }

  return (
    <div className="manor-room-view">
      <RoomHeroBanner
        room="kitchen"
        title="The Kitchen"
        subtitle={featuredMeal ? `${featuredMeal.title}${featuredMeal.dinnerTime ? ` · ${formatClock(featuredMeal.dinnerTime)}` : ''}` : 'Feast plan, Market Basket & Cookbook'}
        onBack={onBack}
        rightSlot={
          <button type="button" className="manor-hero-pill" onClick={onOpenRoulette}>
            Spin
          </button>
        }
      />

      {/* 3-Tab Carved Oak Switcher */}
      <div className="manor-oak-tabs" role="tablist" aria-label="Kitchen sections">
        <button type="button" role="tab" aria-selected={sub === 'feast'} onClick={() => { playSoftTap(); setSub('feast') }}>
          Feast Plan
        </button>
        <button type="button" role="tab" aria-selected={sub === 'basket'} onClick={() => { playSoftTap(); setSub('basket') }}>
          Basket{openGroceries.length > 0 ? ` (${openGroceries.length})` : ''}
        </button>
        <button type="button" role="tab" aria-selected={sub === 'cookbook'} onClick={() => { playSoftTap(); setSub('cookbook') }}>
          Cookbook
        </button>
      </div>

      {sub === 'feast' && (
        <div className="manor-kitchen-feast">
          {featuredMeal && featuredRecipe && (
            <article className="manor-feast-spotlight">
              <div className="manor-feast-top">
                <span className="manor-kicker">ON THE STOVE · {formatDayHeading(world.selected).toUpperCase()}</span>
                {featuredMeal.dinnerTime && <span className="manor-time-badge">{formatClock(featuredMeal.dinnerTime)}</span>}
              </div>
              <h3>{featuredMeal.title}</h3>
              <div className="manor-feast-actions">
                <button
                  type="button"
                  className="manor-cook-cta"
                  onClick={() => { playSoftTap(); setOpenRecipeMeal(featuredMeal) }}
                >
                  Start Cooking &amp; Timers
                </button>
                <button type="button" className="manor-soft-cta" onClick={onOpenRoulette}>
                  Spin New
                </button>
              </div>
            </article>
          )}
          <MealsView
            weekStart={world.weekStart}
            selected={world.selected}
            today={world.today}
            onSelect={world.onSelectDay}
            onShift={world.onShiftWeek}
            onToday={world.onJumpToday}
          />
        </div>
      )}

      {sub === 'basket' && (
        <div className="manor-basket-flow">
          <WickerBasketMeter checked={doneGroceries.length} total={groceries.length} />

          <form
            className="manor-basket-add"
            onSubmit={(e) => {
              e.preventDefault()
              const trimmed = newItem.trim()
              if (!trimmed) return
              api.addGrocery(trimmed)
              playSoftTap()
              setNewItem('')
            }}
          >
            <input
              value={newItem}
              onChange={(e) => setNewItem(e.target.value)}
              placeholder="Add item to Market Basket…"
              aria-label="Add grocery item"
            />
            <button type="submit">Add</button>
          </form>

          {weekRecipeIds.length > 0 && (
            <button type="button" className="manor-pull-dinners" onClick={handlePullWeekGroceries}>
              Pull ingredients from this week&apos;s dinners ({weekRecipeIds.length})
            </button>
          )}
          {toast && <div className="manor-toast-pill">{toast}</div>}

          {openGroceries.length === 0 ? (
            <div className="manor-empty-scroll">
              <p>Your Market Basket list is clear! Add items above or pull from this week&apos;s recipes.</p>
            </div>
          ) : (
            <div className="manor-aisle-groups">
              {AISLE_ORDER.map((aisle) => {
                const items = byAisle.get(aisle)
                if (!items || items.length === 0) return null
                return (
                  <section key={aisle} className="manor-aisle-card">
                    <span className="manor-aisle-label">{AISLE_LABELS[aisle]}</span>
                    {items.map((item) => (
                      <div key={item.id} className="manor-basket-row">
                        <button
                          type="button"
                          className="manor-basket-check"
                          onClick={() => {
                            navigator.vibrate?.(10)
                            playSoftTap()
                            api.toggleGrocery(item.id)
                          }}
                        >
                          <i />
                          <span>{item.name}</span>
                        </button>
                        <button
                          type="button"
                          className="manor-basket-del"
                          onClick={() => api.removeGrocery(item.id)}
                          aria-label={`Remove ${item.name}`}
                        >
                          ×
                        </button>
                      </div>
                    ))}
                  </section>
                )
              })}
            </div>
          )}

          {doneGroceries.length > 0 && (
            <section className="manor-aisle-card is-checked-bin">
              <div className="manor-section-head">
                <span>IN THE BASKET ({doneGroceries.length})</span>
                <button type="button" className="manor-text-action" onClick={() => api.clearDoneGroceries()}>
                  Clear all
                </button>
              </div>
              {doneGroceries.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className="manor-basket-check is-done"
                  onClick={() => api.toggleGrocery(item.id)}
                >
                  <i>✓</i>
                  <span>{item.name}</span>
                </button>
              ))}
            </section>
          )}
        </div>
      )}

      {sub === 'cookbook' && <RecipesView initialRecipeId={world.recipeIdFromHash} />}

      <Sheet
        open={openRecipeMeal !== null}
        onClose={() => setOpenRecipeMeal(null)}
        title={openRecipeMeal?.title ?? 'Recipe'}
      >
        {openRecipeMeal?.recipeId && (() => {
          const rec = data.recipes.find((r) => r.id === openRecipeMeal.recipeId)
          return rec ? <RecipeCard recipe={rec} /> : null
        })()}
      </Sheet>
    </div>
  )
}

export function ManorCalendarRoom({
  world,
  onBack,
}: {
  world: WorldProps
  onBack: () => void
}) {
  return (
    <div className="manor-room-view">
      <RoomHeroBanner
        room="calendar"
        title="Clock Hallway"
        subtitle={formatDayHeading(world.selected)}
        onBack={onBack}
      />
      <WeekView
        weekStart={world.weekStart}
        selected={world.selected}
        today={world.today}
        onSelect={world.onSelectDay}
        onShift={world.onShiftWeek}
        onToday={world.onJumpToday}
        onOpenCarry={() => world.onOpenOptions()}
      />
    </div>
  )
}

export function ManorParlorRoom({
  world,
  onBack,
}: {
  world: WorldProps
  onBack: () => void
}) {
  return (
    <div className="manor-parlor-view">
      <RoomHeroBanner
        room="parlor"
        title="Hearth Parlor"
        subtitle="Family & House Pip"
        onBack={onBack}
      />
      <div className="manor-parlor-chat">
        <UsView
          active
          focusMessageId={world.focusMessageId}
          onFocusHandled={world.onFocusHandled}
          onOpenOptions={world.onOpenOptions}
        />
      </div>
    </div>
  )
}
