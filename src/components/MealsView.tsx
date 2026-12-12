import { useState } from 'react'
import { addDays, formatClock, formatDayHeading, formatMonthDay, WEEKDAY_SHORT, weekdayIndex } from '../dates.ts'
import { AISLE_LABELS, AISLE_ORDER, classifyAisle, QUICK_STAPLES, type Aisle } from '../lib/groceries.ts'
import { safeHttpUrl } from '../schedule.ts'
import { useHousehold } from '../state/HouseholdContext.tsx'
import type { GroceryItem, Meal } from '../types.ts'
import { DinnerCard, Empty, PersonMultiChips, Sheet } from './bits.tsx'
import { HearthGlassLayer, HearthGlassLens } from './HearthGlass.tsx'
import { DinnerRouletteSheet } from './DinnerRouletteSheet.tsx'
import { GroceryCartSheet } from './GroceryCartSheet.tsx'
import { MealOnboardingSheet } from './MealOnboardingSheet.tsx'
import { IngredientGroceryPicker, RecipeCard } from './RecipeCard.tsx'
import { WeekBar, type DayMark } from './WeekBar.tsx'
import { isFoodProfileComplete } from '../lib/foodProfiles.ts'

export function MealsView({ weekStart, selected, today, onSelect, onShift, onToday }: { weekStart: string; selected: string; today: string; onSelect: (iso: string) => void; onShift: (dir: -1 | 1) => void; onToday: () => void }) {
  const api = useHousehold()
  const data = api.data
  const [pane, setPane] = useState<'dinner' | 'groceries'>('dinner')
  const [sheetMeal, setSheetMeal] = useState<{ date: string; meal?: Meal } | null>(null)
  const [showRoulette, setShowRoulette] = useState(false)
  const [showMealOnboarding, setShowMealOnboarding] = useState(false)
  const [showCartSheet, setShowCartSheet] = useState(false)
  const [showWeekImport, setShowWeekImport] = useState(false)
  const [pickingRecipeId, setPickingRecipeId] = useState<string | null>(null)
  const [importToast, setImportToast] = useState<string | null>(null)
  const [groupByAisle, setGroupByAisle] = useState(true)
  if (!data) return null
  const completedProfiles = data.people.filter((p) => isFoodProfileComplete(p.foodProfile)).length
  const needsMealOnboarding = data.people.length > 0 && completedProfiles < data.people.length
  const assistantName = data.household.assistantName || 'House Pip'
  const days = Array.from({ length: 7 }, (_, index) => addDays(weekStart, index))
  const marks: Record<string, DayMark> = {}
  for (const day of days) {
    const count = data.meals.filter((meal) => meal.date === day).length
    marks[day] = { count, done: count > 0 }
  }
  const meals = data.meals.filter((meal) => meal.date === selected)
  const groceries = [...data.groceries].sort((a, b) => Number(a.done) - Number(b.done) || a.sortOrder - b.sortOrder)
  const uncheckedGroceries = groceries.filter((item) => !item.done)
  const doneGroceries = groceries.filter((item) => item.done)
  const weekRecipeMeals = days.flatMap((dayIso) =>
    data.meals
      .filter((m) => m.date === dayIso && m.recipeId)
      .map((m) => {
        const recipe = data.recipes.find((r) => r.id === m.recipeId)
        return recipe && recipe.ingredients.length > 0 ? { meal: m, recipe } : null
      })
      .filter((entry): entry is { meal: Meal; recipe: (typeof data.recipes)[number] } => Boolean(entry))
  )
  const pickingRecipe = pickingRecipeId ? data.recipes.find((r) => r.id === pickingRecipeId) ?? null : null

  const byAisle = new Map<Aisle, GroceryItem[]>()
  if (groupByAisle) {
    for (const item of uncheckedGroceries) {
      const aisle = classifyAisle(item.name)
      const list = byAisle.get(aisle) ?? []
      list.push(item)
      byAisle.set(aisle, list)
    }
  }

  return (
    <div className="stack meals-root">
      <div className="desk-meals-top">
        <WeekBar start={weekStart} selected={selected} today={today} marks={marks} onSelect={onSelect} onShift={onShift} onToday={onToday} />
        <div className="seg seg-2" role="radiogroup" data-glass-host aria-label="Meals pane">
          <HearthGlassLens value={pane} />
          <button type="button" role="radio" aria-checked={pane === 'dinner'} aria-pressed={pane === 'dinner'} onClick={() => setPane('dinner')}>
            {pane === 'dinner' && <span data-glass-highlight className="glass-lens-pill" aria-hidden="true" />}
            <span className="glass-lens-label">Dinners</span>
          </button>
          <button type="button" role="radio" aria-checked={pane === 'groceries'} aria-pressed={pane === 'groceries'} onClick={() => setPane('groceries')}>
            {pane === 'groceries' && <span data-glass-highlight className="glass-lens-pill" aria-hidden="true" />}
            <span className="glass-lens-label">Groceries{uncheckedGroceries.length > 0 ? ` (${uncheckedGroceries.length})` : ''}</span>
          </button>
        </div>
      </div>
      {pane === 'dinner' && (
        <>
          <div className="desk-meals-grid">
            <div className="desk-meals-primary stack">
              <div className="section-row">
                <h2>{formatDayHeading(selected)}</h2>
                <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                  {meals.length === 0 && data.recipes.length > 1 && (
                    <button
                      className="btn secondary btn-sm"
                      type="button"
                      onClick={() => setShowRoulette(true)}
                    >
                      🎲 Surprise
                    </button>
                  )}
                  <button
                    data-glass-host={meals.length === 0 ? '' : undefined}
                    className={meals.length === 0 ? 'btn btn-sm btn-accent' : 'text-btn'}
                    type="button"
                    onClick={() => setSheetMeal({ date: selected })}
                  >
                    {meals.length === 0 && <HearthGlassLayer variant="cta" />}
                    <span>{meals.length === 0 ? '+ Plan dinner' : '+ Meal'}</span>
                  </button>
                </div>
              </div>
              {meals.length === 0 && <Empty title="No dinner planned" />}
              {meals.map((meal) => {
                const link = safeHttpUrl(meal.recipeUrl)
                const recipe = data.recipes.find((item) => item.id === meal.recipeId)
                const when = formatClock(meal.dinnerTime)
                return (
                  <DinnerCard
                    key={meal.id}
                    title={meal.title}
                    when={when}
                    people={data.people}
                    cookIds={meal.cookIds}
                    notes={meal.notes}
                    link={link}
                    actions={
                      <>
                        <button className="dinner-action-btn" type="button" onClick={() => setSheetMeal({ date: selected, meal })}>Edit</button>
                        <button className="dinner-action-btn is-muted" type="button" onClick={() => api.removeMeal(meal.id)}>Remove</button>
                      </>
                    }
                  >
                    {recipe && (
                      <div className="dinner-recipe-wrap">
                        <RecipeCard recipe={recipe} />
                      </div>
                    )}
                  </DinnerCard>
                )
              })}
            </div>

            {/* 7-day weekly dinner lineup */}
            <div className="desk-meals-secondary stack" style={{ gap: '12px' }}>
              {data.people.length > 0 && (
                <section className="card meal-profiles-cta" aria-label="Family meal profiles">
                  <div className="meal-profiles-cta-copy">
                    <span className="kicker" style={{ margin: 0 }}>
                      {needsMealOnboarding ? 'Meal Onboarding' : 'Family Taste Map'}
                    </span>
                    <strong>
                      {needsMealOnboarding
                        ? `Teach ${assistantName} what everyone eats`
                        : `${completedProfiles} of ${data.people.length} taste profiles ready`}
                    </strong>
                    <p className="meta" style={{ margin: '2px 0 0' }}>
                      {needsMealOnboarding
                        ? 'Quick tap-through for allergies, likes, dislikes, health goals & quirks.'
                        : 'Used automatically for recipe cards, meal plans & portion pulls.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    className={needsMealOnboarding ? 'btn btn-sm btn-accent' : 'btn secondary btn-sm'}
                    onClick={() => setShowMealOnboarding(true)}
                  >
                    {needsMealOnboarding
                      ? (completedProfiles > 0 ? `Continue (${completedProfiles}/${data.people.length})` : 'Start setup')
                      : 'Edit tastes'}
                  </button>
                </section>
              )}
              <section className="card week-meals-card" aria-label="This week's dinners">
                <span className="kicker">This week&apos;s dinners</span>
                <div className="week-meals-list">
                  {days.map((dayIso) => {
                    const dayMeals = data.meals.filter((m) => m.date === dayIso)
                    const isSelected = dayIso === selected
                    const isToday = dayIso === today
                    const label = WEEKDAY_SHORT[weekdayIndex(dayIso)]
                    return (
                      <button
                        key={dayIso}
                        type="button"
                        className={`week-meal-row${isSelected ? ' is-selected' : ''}${isToday ? ' is-today' : ''}`}
                        onClick={() => {
                          onSelect(dayIso)
                          if (dayMeals.length === 0) setSheetMeal({ date: dayIso })
                        }}
                      >
                        <span className="week-meal-day">
                          <strong>{label}</strong>
                          <span>{Number(dayIso.slice(-2))}</span>
                        </span>
                        <span className={`week-meal-title${dayMeals.length === 0 ? ' is-empty' : ''}`}>
                          {dayMeals.length > 0 ? dayMeals.map((m) => m.title).join(' · ') : 'Open'}
                        </span>
                        <span className="week-meal-cue">
                          {dayMeals.length > 0 ? (formatClock(dayMeals[0].dinnerTime) ?? '') : '+ Plan'}
                        </span>
                      </button>
                    )
                  })}
                </div>
              </section>
            </div>
          </div>

          <Sheet
            open={Boolean(sheetMeal)}
            title={sheetMeal?.meal ? 'Edit dinner' : sheetMeal ? `Plan dinner · ${formatMonthDay(sheetMeal.date)}` : 'Plan dinner'}
            onClose={() => setSheetMeal(null)}
          >
            {sheetMeal && (
              <MealForm
                key={sheetMeal.meal?.id ?? `new-${sheetMeal.date}`}
                date={sheetMeal.date}
                initial={sheetMeal.meal}
                onDone={() => setSheetMeal(null)}
              />
            )}
          </Sheet>
          <DinnerRouletteSheet
            open={showRoulette}
            recipes={data.recipes}
            plannedIds={new Set(days.flatMap((d) => data.meals.filter((m) => m.date === d).map((m) => m.recipeId)).filter((id): id is string => Boolean(id)))}
            targetDate={selected}
            onPlan={(rec, date) => {
              api.planRecipe(rec.id, date)
            }}
            onClose={() => setShowRoulette(false)}
          />
          <MealOnboardingSheet
            open={showMealOnboarding}
            onClose={() => setShowMealOnboarding(false)}
          />
        </>
      )}
      {pane === 'groceries' && (
        <>
          <div className="desk-grocery-top">
            <div className="desk-grocery-add-col stack">
              <GroceryAdd />
              {groceries.length > 0 && (
                <div className="chores-progress-row grocery-progress-bar">
                  <div
                    className="progress-track"
                    role="progressbar"
                    aria-valuenow={doneGroceries.length}
                    aria-valuemin={0}
                    aria-valuemax={groceries.length}
                    aria-label="Grocery shopping progress"
                  >
                    <div
                      className={`progress-fill${uncheckedGroceries.length === 0 ? ' is-done' : ''}`}
                      style={{ width: `${Math.round((doneGroceries.length / groceries.length) * 100)}%` }}
                    />
                  </div>
                  <span className="chores-progress-label">
                    {uncheckedGroceries.length === 0
                      ? '✓ All in cart'
                      : `${doneGroceries.length}/${groceries.length} in cart`}
                  </span>
                </div>
              )}
            </div>
            <div className="desk-grocery-staples-col stack">
              <div className="grocery-tools-row">
                <button
                  type="button"
                  data-glass-host
                  className="btn btn-sm btn-accent grocery-cart-btn"
                  onClick={() => setShowCartSheet(true)}
                >
                  <HearthGlassLayer variant="cta" optics={{ tintColor: '#e07a4c' }} />
                  <span>
                    {uncheckedGroceries.length > 0
                      ? `Send to Cart (${uncheckedGroceries.length})`
                      : 'Kroger & Store Carts'}
                  </span>
                </button>
                {weekRecipeMeals.length > 0 && (
                  <button
                    type="button"
                    className="chip grocery-week-chip"
                    onClick={() => {
                      setPickingRecipeId(null)
                      setImportToast(null)
                      setShowWeekImport(true)
                    }}
                  >
                    🍽️ From this week&apos;s dinners ({weekRecipeMeals.length})
                  </button>
                )}
              </div>
              <div>
                <p className="kicker" style={{ marginBottom: '6px' }}>Quick staples</p>
                <div className="chips" role="group" aria-label="Quick add staples">
                  {QUICK_STAPLES.map((staple) => (
                    <button
                      key={staple}
                      type="button"
                      className="chip"
                      onClick={() => api.addGrocery(staple)}
                      style={{ padding: '5px 11px', fontSize: '0.84rem' }}
                    >
                      + {staple}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {groceries.length > 0 && (
            <div className="section-row">
              <p className="meta">
                {uncheckedGroceries.length === 0
                  ? 'All items checked off!'
                  : `${uncheckedGroceries.length} to grab`}
              </p>
              <button
                className="text-btn"
                type="button"
                onClick={() => setGroupByAisle((v) => !v)}
              >
                {groupByAisle ? 'Simple list' : 'Group by aisle'}
              </button>
            </div>
          )}

          {groceries.length === 0 && <Empty title="Grocery list is empty" />}

          {groupByAisle ? (
            <div className="stack grocery-aisle-grid" style={{ gap: '12px' }}>
              {AISLE_ORDER.map((aisle) => {
                const items = byAisle.get(aisle)
                if (!items || items.length === 0) return null
                return (
                  <section key={aisle} className="card grocery-card">
                    <div className="grocery-card-head">
                      <h3 className="grocery-aisle-title">{AISLE_LABELS[aisle]}</h3>
                      <span className="grocery-count">{items.length}</span>
                    </div>
                    <ul className="checks grocery-list">
                      {items.map((item) => (
                        <GroceryRow
                          key={item.id}
                          item={item}
                          onToggle={() => api.toggleGrocery(item.id)}
                          onUpdate={(name) => api.updateGrocery?.(item.id, name)}
                          onRemove={() => api.removeGrocery(item.id)}
                        />
                      ))}
                    </ul>
                  </section>
                )
              })}

              {doneGroceries.length > 0 && (
                <section className="card grocery-card is-cart">
                  <div className="grocery-card-head">
                    <h3 className="grocery-aisle-title">✓ In the cart ({doneGroceries.length})</h3>
                    <button className="chore-inline-btn" type="button" onClick={() => api.clearDoneGroceries()}>
                      Clear done
                    </button>
                  </div>
                  <ul className="checks grocery-list">
                    {doneGroceries.map((item) => (
                      <GroceryRow
                        key={item.id}
                        item={item}
                        onToggle={() => api.toggleGrocery(item.id)}
                        onUpdate={(name) => api.updateGrocery?.(item.id, name)}
                        onRemove={() => api.removeGrocery(item.id)}
                      />
                    ))}
                  </ul>
                </section>
              )}
            </div>
          ) : (
            <>
              <section className="card grocery-card">
                <ul className="checks grocery-list">
                  {groceries.map((item) => (
                    <GroceryRow
                      key={item.id}
                      item={item}
                      onToggle={() => api.toggleGrocery(item.id)}
                      onUpdate={(name) => api.updateGrocery?.(item.id, name)}
                      onRemove={() => api.removeGrocery(item.id)}
                    />
                  ))}
                </ul>
              </section>
              {doneGroceries.length > 0 && (
                <button className="btn secondary" type="button" onClick={() => api.clearDoneGroceries()}>
                  Clear done
                </button>
              )}
            </>
          )}

          <GroceryCartSheet
            open={showCartSheet}
            onClose={() => setShowCartSheet(false)}
          />
          <Sheet
            open={showWeekImport}
            title={pickingRecipe ? pickingRecipe.title : "Pull from this week's dinners"}
            onClose={() => {
              setShowWeekImport(false)
              setPickingRecipeId(null)
            }}
          >
            <div className="stack" style={{ gap: '10px' }}>
              {importToast && <p className="pip-grocery-toast">{importToast}</p>}
              {pickingRecipe ? (
                <IngredientGroceryPicker
                  recipe={pickingRecipe}
                  scale={1}
                  onCancel={() => setPickingRecipeId(null)}
                  onConfirm={(indices) => {
                    api.addIngredientsToGroceries(pickingRecipe.id, 1, indices)
                    setImportToast(`✓ Added ${indices.length} items from ${pickingRecipe.title}`)
                    setPickingRecipeId(null)
                  }}
                />
              ) : (
                <div className="week-meals-list">
                  {weekRecipeMeals.map(({ meal, recipe }) => (
                    <button
                      key={meal.id}
                      type="button"
                      className="week-meal-row"
                      onClick={() => setPickingRecipeId(recipe.id)}
                    >
                      <span className="week-meal-day">
                        <strong>{WEEKDAY_SHORT[weekdayIndex(meal.date)]}</strong>
                      </span>
                      <span className="week-meal-title">
                        {recipe.emoji ? `${recipe.emoji} ` : ''}{recipe.title}
                      </span>
                      <span className="week-meal-cue">{recipe.ingredients.length} items ›</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </Sheet>
        </>
      )}
    </div>
  )
}

function GroceryRow({
  item,
  onToggle,
  onUpdate,
  onRemove,
}: {
  item: GroceryItem
  onToggle: () => void
  onUpdate?: (name: string) => void
  onRemove: () => void
}) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(item.name)

  if (editing) {
    return (
      <li>
        <form
          style={{ display: 'flex', gap: '6px', flex: 1, alignItems: 'center' }}
          onSubmit={(e) => {
            e.preventDefault()
            if (draft.trim()) onUpdate?.(draft.trim())
            setEditing(false)
          }}
        >
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            aria-label="Edit grocery item"
            autoFocus
            style={{ flex: 1, minHeight: '34px', padding: '4px 10px' }}
          />
          <button className="text-btn" type="submit">Save</button>
          <button className="text-btn" type="button" onClick={() => { setDraft(item.name); setEditing(false) }}>Cancel</button>
        </form>
      </li>
    )
  }

  return (
    <li className="grocery-row">
      <label className="grocery-label">
        <input
          type="checkbox"
          checked={item.done}
          onChange={() => {
            navigator.vibrate?.(8)
            onToggle()
          }}
        />
        <span className={item.done ? 'struck' : ''}>{item.name}</span>
      </label>
      <div className="grocery-row-actions">
        {onUpdate && (
          <button
            className="dinner-action-btn"
            type="button"
            onClick={() => { setDraft(item.name); setEditing(true) }}
            aria-label={`Edit ${item.name}`}
          >
            Edit
          </button>
        )}
        <button className="dinner-action-btn is-muted" type="button" onClick={onRemove} aria-label={`Remove ${item.name}`}>
          Remove
        </button>
      </div>
    </li>
  )
}

function MealForm({ date, initial, onDone }: { date: string; initial?: Meal; onDone: () => void }) {
  const api = useHousehold()
  const people = api.data?.people ?? []
  const recipes = [...(api.data?.recipes ?? [])].sort((a, b) => a.title.localeCompare(b.title))
  const [title, setTitle] = useState(initial?.title ?? '')
  const [notes, setNotes] = useState(initial?.notes ?? '')
  const [recipeUrl, setRecipeUrl] = useState(initial?.recipeUrl ?? '')
  const [recipeId, setRecipeId] = useState<string>(initial?.recipeId ?? '')
  const [cookIds, setCookIds] = useState<string[]>(initial?.cookIds ?? [])
  const [dinnerTime, setDinnerTime] = useState(initial?.dinnerTime ?? (initial ? '' : '18:00'))
  return (
    <form className="stack" style={{ gap: '12px' }} onSubmit={(event) => {
      event.preventDefault()
      if (!title.trim()) return
      api.saveMeal({
        id: initial?.id,
        date,
        title,
        notes,
        recipeUrl,
        cookId: cookIds[0] ?? null,
        cookIds,
        dinnerTime: dinnerTime || null,
        recipeId: recipeId || null,
      })
      if (title.trim() && safeHttpUrl(recipeUrl) !== null) onDone()
    }}>
      {recipes.length > 0 && (
        <label>Recipe card (optional)
          <select
            value={recipeId}
            onChange={(event) => {
              const nextId = event.target.value
              setRecipeId(nextId)
              const picked = recipes.find((r) => r.id === nextId)
              if (picked) {
                if (!title.trim()) setTitle(picked.title.slice(0, 80))
                if (!recipeUrl.trim() && picked.sourceUrl) setRecipeUrl(picked.sourceUrl)
              }
            }}
          >
            <option value="">None (just a dinner name)</option>
            {recipes.map((r) => (
              <option key={r.id} value={r.id}>
                {r.emoji ? `${r.emoji} ` : ''}{r.title}
              </option>
            ))}
          </select>
        </label>
      )}
      <label>Dinner
        <input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Tacos" />
      </label>
      <label>Dinner time
        <input type="time" value={dinnerTime} onChange={(event) => setDinnerTime(event.target.value)} />
      </label>
      <p className="kicker">Who's cooking?</p>
      <PersonMultiChips people={people} value={cookIds} onChange={setCookIds} emptyLabel="Anyone" />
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
    <form className="composer-row" onSubmit={(event) => { event.preventDefault(); api.addGrocery(name); setName('') }}>
      <input value={name} onChange={(event) => setName(event.target.value)} placeholder="Add grocery item…" aria-label="Grocery item" />
      <button className="btn" type="submit" disabled={!name.trim()}>Add</button>
    </form>
  )
}
