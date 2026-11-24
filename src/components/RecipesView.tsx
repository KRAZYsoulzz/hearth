import { useMemo, useState, useEffect } from 'react'
import { formatMonthDay, householdDateISO } from '../dates.ts'
import { cookChip, prepChip, proteinLabel } from '../recipeStyle.ts'
import { getRecipeScale, setRecipeScale } from '../lib/storage.ts'
import { fetchSharedRecipes } from '../lib/supabase.ts'
import { useHousehold } from '../state/HouseholdContext.tsx'
import type { Recipe, RecipeKind } from '../types.ts'
import { Empty, Sheet } from './bits.tsx'
import { IngredientGroceryPicker, PipCard } from './RecipeCard.tsx'
import { RecipeEditor } from './RecipeEditor.tsx'

type Filter = 'all' | 'dinner' | 'treat' | 'protein' | 'favorite'
type Open = { id: string }

export function RecipesView({ initialRecipeId }: { initialRecipeId?: string | null } = {}) {
  const api = useHousehold()
  const data = api.data
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [protein, setProtein] = useState<string | null>(null)
  const [open, setOpen] = useState<Open | null>(() => (initialRecipeId ? { id: initialRecipeId } : null))
  const [prevInitialId, setPrevInitialId] = useState(initialRecipeId)
  if (initialRecipeId !== prevInitialId) {
    setPrevInitialId(initialRecipeId)
    setOpen(initialRecipeId ? { id: initialRecipeId } : null)
  }
  const [showShared, setShowShared] = useState(false)
  const [editingRecipe, setEditingRecipe] = useState<Recipe | null | undefined>(undefined)
  const [night, setNight] = useState(() => householdDateISO(new Date(), data?.household.timezone))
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
        <div style={{ display: 'flex', gap: '8px' }}>
          <button
            className="btn"
            type="button"
            onClick={() => setEditingRecipe(null)}
            style={{ backgroundColor: 'var(--accent)', color: 'white' }}
          >
            + Add Recipe
          </button>
          <button
            className="btn"
            type="button"
            onClick={() => setShowShared(true)}
            style={{ backgroundColor: 'transparent', color: 'var(--accent)', border: '1px solid var(--accent)' }}
          >
            Shared Recipes
          </button>
        </div>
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
            onOpen={() => { setPlanned(''); setOpen({ id: recipe.id }) }}
          />
        ))}
      </div>
      <Sheet open={Boolean(reading)} title={reading?.title ?? 'Recipe'} hideTitle onClose={() => setOpen(null)}>
        {reading && (
          <RecipeReader
            recipe={reading}
            night={night}
            planned={planned}
            nights={data.meals.filter((meal) => meal.recipeId === reading.id).map((meal) => meal.date).sort()}
            onNight={setNight}
            onEdit={(rec) => setEditingRecipe(rec)}
            onPlan={() => {
              const error = api.planRecipe(reading.id, night)
              if (!error) setPlanned(night)
            }}
          />
        )}
      </Sheet>
      <SharedRecipesSheet open={showShared} onClose={() => setShowShared(false)} />
      <RecipeEditor
        recipe={editingRecipe}
        open={editingRecipe !== undefined}
        onClose={() => setEditingRecipe(undefined)}
        onSaved={(id) => {
          if (id) setOpen({ id })
        }}
      />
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
            {recipe.isShared && <span>🌐 Shared</span>}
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

function RecipeReader({ recipe, night, planned, nights, onNight, onEdit, onPlan }: {
  recipe: Recipe
  night: string
  planned: string
  nights: string[]
  onNight: (value: string) => void
  onEdit: (recipe: Recipe) => void
  onPlan: () => void
}) {
  const api = useHousehold()
  const [confirm, setConfirm] = useState(false)
  const [scale, setScale] = useState(() => getRecipeScale(recipe.id)?.scale ?? 1)
  const [pickingGroceries, setPickingGroceries] = useState(false)
  const [groceryNote, setGroceryNote] = useState<string | null>(null)
  const uniqueNights = useMemo(() => [...new Set(nights)], [nights])
  return (
    <div className="stack">
      <div className="section-row" style={{ alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <FavoriteButton recipe={recipe} />
          <button
            type="button"
            className="chip"
            onClick={() => onEdit(recipe)}
            style={{
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '6px 14px',
              borderRadius: '999px',
              border: '1px solid var(--border, #ccc)',
              background: 'transparent',
              fontWeight: 500,
              fontSize: '0.88rem',
            }}
          >
            ✏️ Edit recipe
          </button>
          <button
            type="button"
            className={`chip ${recipe.isShared ? 'is-on' : ''}`}
            aria-pressed={recipe.isShared}
            onClick={() => api.saveRecipe(recipeFields(recipe, { isShared: !recipe.isShared }))}
            style={{
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '6px 14px',
              borderRadius: '999px',
              border: recipe.isShared ? '1px solid var(--accent, #e07a4c)' : '1px solid var(--border, #ccc)',
              background: recipe.isShared ? 'var(--accent-tint, rgba(224,122,76,0.12))' : 'transparent',
              color: recipe.isShared ? 'var(--accent, #e07a4c)' : 'inherit',
              fontWeight: 500,
              fontSize: '0.88rem',
            }}
          >
            {recipe.isShared ? '🌐 Shared with family' : '🌐 Share with family'}
          </button>
        </div>
      </div>
      <PipCard recipe={recipe} scale={scale} onScaleChange={setScale} />
      {uniqueNights.length > 0 && <p className="meta">On the plan: {uniqueNights.map((date) => formatMonthDay(date)).join(', ')}</p>}
      <form className="stack" onSubmit={(event) => { event.preventDefault(); onPlan() }}>
        <label>Plan this for a night
          <input type="date" value={night} onChange={(event) => onNight(event.target.value)} />
        </label>
        <button className="btn" type="submit">Plan this for a night</button>
        {planned && <p className="hint">Added to {formatMonthDay(planned)}.</p>}
      </form>
      {recipe.ingredients.length > 0 && (
        pickingGroceries ? (
          <IngredientGroceryPicker
            recipe={recipe}
            scale={scale}
            onCancel={() => setPickingGroceries(false)}
            onConfirm={(indices) => {
              api.addIngredientsToGroceries(recipe.id, scale, indices)
              setRecipeScale(recipe.id, scale)
              setPickingGroceries(false)
              setGroceryNote(scale === 1 ? `Added ${indices.length} ingredients to groceries.` : `Added ${indices.length} ingredients (${scale}× scale) to groceries!`)
            }}
          />
        ) : (
          <button
            className="text-btn"
            type="button"
            onClick={() => setPickingGroceries(true)}
          >
            {scale === 1 ? 'Add ingredients to groceries' : `Add ingredients (${scale}×) to groceries`}
          </button>
        )
      )}
      {groceryNote && <p className="hint">{groceryNote}</p>}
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

function recipeFields(recipe: Recipe, patch: { favorite?: boolean; kind?: RecipeKind; isShared?: boolean }) {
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
    isShared: patch.isShared ?? recipe.isShared,
  }
}

function SharedRecipesSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const api = useHousehold()
  const householdId = api.data?.household.id ?? ''
  const myTitles = useMemo(() => new Set((api.data?.recipes ?? []).map((r) => r.title.toLowerCase())), [api.data?.recipes])
  const [recipes, setRecipes] = useState<Recipe[]>([])
  const [loading, setLoading] = useState(false)
  const [query, setQuery] = useState('')
  const [hideMine, setHideMine] = useState(false)
  const [viewing, setViewing] = useState<Recipe | null>(null)
  const [copiedId, setCopiedId] = useState<string | null>(null)

  useEffect(() => {
    if (!open || !householdId) return
    setLoading(true)
    setCopiedId(null)
    setViewing(null)
    void fetchSharedRecipes(householdId).then((list) => {
      setRecipes(list)
      setLoading(false)
    })
  }, [open, householdId])

  const filtered = recipes.filter((r) => {
    if (hideMine && r.householdId === householdId) return false
    const q = query.trim().toLowerCase()
    if (!q) return true
    return [r.title, r.subtitle, r.proteinNote, ...r.ingredients].join(' ').toLowerCase().includes(q)
  })

  function handleCopy(recipe: Recipe) {
    const error = api.saveRecipe({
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
      photoPath: '',
      kind: recipe.kind,
      favorite: false,
      isShared: false,
    })
    if (!error) {
      setCopiedId(recipe.id)
    }
  }

  return (
    <Sheet open={open} title="Shared Family Recipes" onClose={onClose}>
      <div className="stack" style={{ gap: '14px' }}>
        <p className="hint">
          Browse public recipe cards shared across family hearths. You can preview any card and copy it directly to your household&apos;s recipe book!
        </p>

        {viewing ? (
          <div className="stack" style={{ gap: '12px' }}>
            <div className="section-row">
              <button className="text-btn" type="button" onClick={() => setViewing(null)}>← Back to shared list</button>
              {viewing.householdId === householdId ? (
                <span className="meta">Shared by <strong>your hearth</strong></span>
              ) : (
                viewing.householdName && <span className="meta">From <strong>{viewing.householdName}</strong></span>
              )}
            </div>
            <PipCard recipe={viewing} />
            <div className="row-actions" style={{ marginTop: '8px' }}>
              {viewing.householdId === householdId ? (
                <span className="pill">✓ Shared by your hearth</span>
              ) : (
                <button
                  className="btn"
                  type="button"
                  disabled={copiedId === viewing.id || myTitles.has(viewing.title.toLowerCase())}
                  onClick={() => handleCopy(viewing)}
                >
                  {copiedId === viewing.id || myTitles.has(viewing.title.toLowerCase()) ? '✓ In your recipe book' : '+ Copy to our Recipe Book'}
                </button>
              )}
            </div>
          </div>
        ) : (
          <>
            <label className="sr-only" htmlFor="shared-recipe-search">Search shared recipes</label>
            <input
              id="shared-recipe-search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search shared recipes..."
            />

            <label className="checkline" style={{ marginTop: '-4px' }}>
              <input
                type="checkbox"
                checked={hideMine}
                onChange={(e) => setHideMine(e.target.checked)}
              />
              <span>Hide recipes shared by our hearth</span>
            </label>

            {loading && <p className="meta">Loading family recipes...</p>}

            {!loading && recipes.length === 0 && (
              <Empty
                title="No shared recipes yet"
                body="When hearths share their recipes with family, they'll appear here."
              />
            )}

            {!loading && recipes.length > 0 && filtered.length === 0 && (
              <Empty
                title={hideMine ? 'No recipes from other hearths yet' : 'No matching recipes'}
                body={hideMine ? 'Uncheck "Hide recipes shared by our hearth" to view your shared cards, or wait for other hearths to share.' : 'Try a different search term.'}
              />
            )}

            <div className="recipe-grid">
              {filtered.map((recipe) => {
                const times = timeBits(recipe)
                const isMine = recipe.householdId === householdId
                const alreadyHave = myTitles.has(recipe.title.toLowerCase())
                return (
                  <article key={recipe.id} className="recipe-tile">
                    <button type="button" className="recipe-open" onClick={() => setViewing(recipe)}>
                      <span className="recipe-emoji" aria-hidden="true">{recipe.emoji || (recipe.kind === 'treat' ? '🍨' : '🍽')}</span>
                      <span>
                        <strong>{recipe.title}</strong>
                        {recipe.subtitle && <em>{recipe.subtitle}</em>}
                        <span className="recipe-pills">
                          <span>{recipe.kind === 'treat' ? 'Treat' : 'Dinner'}</span>
                          {isMine ? (
                            <span>Shared by us</span>
                          ) : (
                            recipe.householdName && <span>From {recipe.householdName}</span>
                          )}
                          {!isMine && alreadyHave && <span>✓ In your book</span>}
                          {times.map((bit) => <span key={bit}>{bit}</span>)}
                        </span>
                      </span>
                    </button>
                  </article>
                )
              })}
            </div>
          </>
        )}
      </div>
    </Sheet>
  )
}
