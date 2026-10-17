import { useMemo, useState } from 'react'
import { formatMonthDay, todayISO } from '../dates.ts'
import { cookChip, prepChip, proteinLabel } from '../recipeStyle.ts'
import { useHousehold } from '../state/HouseholdContext.tsx'
import type { Recipe, RecipeKind } from '../types.ts'
import { Empty, Sheet } from './bits.tsx'
import { PipCard, RecipeSheet } from './RecipeCard.tsx'

type Filter = 'all' | 'dinner' | 'treat' | 'protein' | 'favorite'
type Open = { id: string; mode: 'read' | 'edit' } | { id: null; mode: 'edit' }

export function RecipesView() {
  const api = useHousehold()
  const data = api.data
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [protein, setProtein] = useState<string | null>(null)
  const [open, setOpen] = useState<Open | null>(null)
  const [night, setNight] = useState(todayISO)
  const [planned, setPlanned] = useState('')
  if (!data) return null
  const recipes = [...data.recipes].sort((a, b) => Number(b.favorite) - Number(a.favorite) || a.title.localeCompare(b.title))
  const proteins = proteinChoices(recipes)
  const shown = recipes.filter((recipe) => matches(recipe, query, filter, protein))
  const reading = open?.id ? data.recipes.find((recipe) => recipe.id === open.id) ?? null : null
  return (
    <div className="stack">
      <div className="section-row">
        <h2>Recipe book</h2>
        <button className="btn" type="button" onClick={() => setOpen({ id: null, mode: 'edit' })}>Add</button>
      </div>
      <p className="hint">Every card in the house, including treats that are not on a dinner night yet.</p>
      <label className="sr-only" htmlFor="recipe-search">Search recipes</label>
      <input id="recipe-search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search titles, ingredients, protein" />
      <div className="filters" role="group" aria-label="Filter recipes">
        <FilterChip label="All" pressed={filter === 'all'} onClick={() => { setFilter('all'); setProtein(null) }} />
        <FilterChip label="Dinners" pressed={filter === 'dinner'} onClick={() => { setFilter('dinner'); setProtein(null) }} />
        <FilterChip label="Treats" pressed={filter === 'treat'} onClick={() => { setFilter('treat'); setProtein(null) }} />
        <FilterChip label="Protein" pressed={filter === 'protein'} onClick={() => setFilter('protein')} />
        <FilterChip label="Favorites" pressed={filter === 'favorite'} onClick={() => { setFilter('favorite'); setProtein(null) }} />
      </div>
      {filter === 'protein' && proteins.length > 0 && (
        <div className="filters" role="group" aria-label="Protein">
          <FilterChip label="Any protein" pressed={protein === null} onClick={() => setProtein(null)} />
          {proteins.map((label) => (
            <FilterChip key={label} label={label} pressed={protein === label} onClick={() => setProtein(label)} />
          ))}
        </div>
      )}
      {recipes.length === 0 && <Empty title="The book is empty" body="Add a card here. It stays in the book even when it is not planned for a night." />}
      {recipes.length > 0 && shown.length === 0 && <Empty title="Nothing matches" body="Try another word, or clear the filter." />}
      <div className="recipe-grid">
        {shown.map((recipe) => (
          <RecipeTile
            key={recipe.id}
            recipe={recipe}
            planned={data.meals.some((meal) => meal.recipeId === recipe.id)}
            onOpen={() => { setPlanned(''); setOpen({ id: recipe.id, mode: 'read' }) }}
          />
        ))}
      </div>
      <Sheet open={open?.mode === 'read' && Boolean(reading)} title={reading?.title ?? 'Recipe'} hideTitle onClose={() => setOpen(null)}>
        {reading && (
          <RecipeReader
            recipe={reading}
            night={night}
            planned={planned}
            nights={data.meals.filter((meal) => meal.recipeId === reading.id).map((meal) => meal.date).sort()}
            onNight={setNight}
            onPlan={() => {
              const error = api.planRecipe(reading.id, night)
              if (!error) setPlanned(night)
            }}
            onEdit={() => setOpen({ id: reading.id, mode: 'edit' })}
          />
        )}
      </Sheet>
      {open?.mode === 'edit' && (
        <RecipeSheet
          recipe={reading}
          onClose={() => setOpen(open.id ? { id: open.id, mode: 'read' } : null)}
        />
      )}
    </div>
  )
}

function FilterChip({ label, pressed, onClick }: { label: string; pressed: boolean; onClick: () => void }) {
  return <button type="button" className="chip" aria-pressed={pressed} onClick={onClick}>{label}</button>
}

function RecipeTile({ recipe, planned, onOpen }: { recipe: Recipe; planned: boolean; onOpen: () => void }) {
  const times = timeBits(recipe)
  return (
    <article className="recipe-tile">
      <button type="button" className="recipe-open" onClick={onOpen}>
        <span className="recipe-emoji" aria-hidden="true">{recipe.emoji || (recipe.kind === 'treat' ? '🍨' : '🍽')}</span>
        <span>
          <strong>{recipe.title}</strong>
          {recipe.subtitle && <em>{recipe.subtitle}</em>}
          <span className="recipe-pills">
            <span>{recipe.kind === 'treat' ? 'Treat' : 'Dinner'}</span>
            {!planned && <span>Not planned</span>}
            {times.map((bit) => <span key={bit}>{bit}</span>)}
            {proteinLabel(recipe.proteinNote) && <span>{proteinLabel(recipe.proteinNote)}</span>}
          </span>
        </span>
      </button>
      <FavoriteButton recipe={recipe} />
    </article>
  )
}

function FavoriteButton({ recipe }: { recipe: Recipe }) {
  const api = useHousehold()
  return (
    <button
      className={`recipe-heart ${recipe.favorite ? 'is-on' : ''}`}
      type="button"
      aria-pressed={recipe.favorite}
      aria-label={recipe.favorite ? `Unfavorite ${recipe.title}` : `Favorite ${recipe.title}`}
      onClick={() => api.saveRecipe(recipeFields(recipe, { favorite: !recipe.favorite }))}
    >
      {recipe.favorite ? '♥' : '♡'}
    </button>
  )
}

function RecipeReader({ recipe, night, planned, nights, onNight, onPlan, onEdit }: {
  recipe: Recipe
  night: string
  planned: string
  nights: string[]
  onNight: (value: string) => void
  onPlan: () => void
  onEdit: () => void
}) {
  const api = useHousehold()
  const [confirm, setConfirm] = useState(false)
  const uniqueNights = useMemo(() => [...new Set(nights)], [nights])
  return (
    <div className="stack">
      <div className="section-row">
        <FavoriteButton recipe={recipe} />
        <button className="text-btn" type="button" onClick={onEdit}>Edit</button>
      </div>
      <PipCard recipe={recipe} />
      {uniqueNights.length > 0 && <p className="meta">On the plan: {uniqueNights.map((date) => formatMonthDay(date)).join(', ')}</p>}
      <form className="stack" onSubmit={(event) => { event.preventDefault(); onPlan() }}>
        <label>Plan this for a night
          <input type="date" value={night} onChange={(event) => onNight(event.target.value)} />
        </label>
        <button className="btn" type="submit">Plan this for a night</button>
        {planned && <p className="hint">Added to {formatMonthDay(planned)}.</p>}
      </form>
      <button className="text-btn" type="button" onClick={() => api.addIngredientsToGroceries(recipe.id)}>Add ingredients to groceries</button>
      {confirm ? (
        <div className="row-actions">
          <button className="btn danger" type="button" onClick={() => api.removeRecipe(recipe.id)}>Delete recipe</button>
          <button className="text-btn" type="button" onClick={() => setConfirm(false)}>Keep</button>
        </div>
      ) : <button className="text-btn" type="button" onClick={() => setConfirm(true)}>Delete</button>}
    </div>
  )
}

function timeBits(recipe: Recipe): string[] {
  const bits: string[] = []
  const prep = prepChip(recipe.prepMinutes)
  const cook = cookChip(recipe.cookMinutes, recipe.timingLabel)
  if (prep) bits.push(prep.replace('⏱ ', ''))
  if (cook) bits.push(cook.replace(/^🔥 |^❄️ |^❄ /, ''))
  return bits
}

function matches(recipe: Recipe, query: string, filter: Filter, protein: string | null): boolean {
  const needle = query.trim().toLowerCase()
  if (needle) {
    const hay = [recipe.title, recipe.subtitle, recipe.proteinNote, recipe.kind, ...recipe.ingredients].join(' ').toLowerCase()
    if (!hay.includes(needle)) return false
  }
  if (filter === 'dinner' && recipe.kind !== 'dinner') return false
  if (filter === 'treat' && recipe.kind !== 'treat') return false
  if (filter === 'favorite' && !recipe.favorite) return false
  if (filter === 'protein' && !recipe.proteinNote.trim()) return false
  if (filter === 'protein' && protein && proteinLabel(recipe.proteinNote) !== protein) return false
  return true
}

function proteinChoices(recipes: Recipe[]): string[] {
  const labels = new Set<string>()
  for (const recipe of recipes) {
    const label = proteinLabel(recipe.proteinNote)
    if (label) labels.add(label)
  }
  return [...labels].sort((a, b) => a.localeCompare(b))
}

function recipeFields(recipe: Recipe, patch: { favorite?: boolean; kind?: RecipeKind }) {
  return {
    id: recipe.id,
    title: recipe.title,
    subtitle: recipe.subtitle,
    emoji: recipe.emoji,
    ingredients: recipe.ingredients,
    steps: recipe.steps,
    prepMinutes: recipe.prepMinutes,
    cookMinutes: recipe.cookMinutes,
    servings: recipe.servings,
    servingsLabel: recipe.servingsLabel,
    proteinNote: recipe.proteinNote,
    timingLabel: recipe.timingLabel,
    footer: recipe.footer,
    sourceUrl: recipe.sourceUrl,
    photoPath: recipe.photoPath,
    kind: patch.kind ?? recipe.kind,
    favorite: patch.favorite ?? recipe.favorite,
  }
}
