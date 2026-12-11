import { useMemo, useState, useEffect, useRef } from 'react'
import { householdDateISO } from '../dates.ts'
import { cookChip, prepChip, proteinLabel } from '../recipeStyle.ts'
import { fetchSharedRecipes } from '../lib/supabase.ts'
import { useCooking } from '../state/CookingContext.tsx'
import { useHousehold } from '../state/HouseholdContext.tsx'
import type { Recipe, RecipeKind } from '../types.ts'
import { Empty, Sheet } from './bits.tsx'
import { DinnerRouletteSheet } from './DinnerRouletteSheet.tsx'
import { PipCard } from './RecipeCard.tsx'
import { RecipeEditor } from './RecipeEditor.tsx'

type Filter = 'all' | 'dinner' | 'treat' | 'protein' | 'favorite'

export function RecipesView({ initialRecipeId }: { initialRecipeId?: string | null } = {}) {
  const api = useHousehold()
  const cooking = useCooking()
  const data = api.data
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [protein, setProtein] = useState<string | null>(null)
  const openedInitialRef = useRef<string | null>(null)
  useEffect(() => {
    if (initialRecipeId && initialRecipeId !== openedInitialRef.current) {
      openedInitialRef.current = initialRecipeId
      cooking.openRecipe(initialRecipeId)
    }
  }, [initialRecipeId, cooking])
  const [showShared, setShowShared] = useState(false)
  const [showRoulette, setShowRoulette] = useState(false)
  const [editingRecipe, setEditingRecipe] = useState<Recipe | null | undefined>(undefined)
  const [night] = useState(() => householdDateISO(new Date(), data?.household.timezone))
  if (!data) return null
  const recipes = [...data.recipes].sort((a, b) => Number(b.favorite) - Number(a.favorite) || a.title.localeCompare(b.title))
  const proteins = proteinChoices(recipes)
  const shown = recipes.filter((recipe) => matches(recipe, query, filter, protein))
  return (
    <div className="stack">
      <div className="section-row recipe-head-row">
        <h2>Recipes</h2>
        <div className="recipe-head-actions">
          {shown.length > 1 && (
            <button
              className="btn secondary btn-sm"
              type="button"
              onClick={() => setShowRoulette(true)}
            >
              🎲 Spin
            </button>
          )}
          <button
            className="btn btn-sm btn-accent"
            type="button"
            onClick={() => setEditingRecipe(null)}
          >
            + Add
          </button>
          <button
            className="btn secondary btn-sm"
            type="button"
            onClick={() => setShowShared(true)}
          >
            Shared
          </button>
        </div>
      </div>
      <div className="desk-recipes-toolbar">
        <div className="desk-recipes-search">
          <label className="sr-only" htmlFor="recipe-search">Search recipes</label>
          <input id="recipe-search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search recipes…" />
        </div>
        <div className="filters" role="group" aria-label="Filter recipes">
          <FilterChip label="All" pressed={filter === 'all'} onClick={() => { setFilter('all'); setProtein(null) }} />
          <FilterChip label="Dinners" pressed={filter === 'dinner'} onClick={() => { setFilter('dinner'); setProtein(null) }} />
          <FilterChip label="Treats" pressed={filter === 'treat'} onClick={() => { setFilter('treat'); setProtein(null) }} />
          <FilterChip label="Protein" pressed={filter === 'protein'} onClick={() => setFilter('protein')} />
          <FilterChip label="Favorites" pressed={filter === 'favorite'} onClick={() => { setFilter('favorite'); setProtein(null) }} />
        </div>
      </div>
      {filter === 'protein' && proteins.length > 0 && (
        <div className="filters" role="group" aria-label="Protein">
          <FilterChip label="Any protein" pressed={protein === null} onClick={() => setProtein(null)} />
          {proteins.map((label) => (
            <FilterChip key={label} label={label} pressed={protein === label} onClick={() => setProtein(label)} />
          ))}
        </div>
      )}
      {recipes.length === 0 && <Empty title="No recipes yet" />}
      {recipes.length > 0 && shown.length === 0 && <Empty title="No matches" />}
      <div className="recipe-grid">
        {shown.map((recipe) => (
          <RecipeTile
            key={recipe.id}
            recipe={recipe}
            planned={data.meals.some((meal) => meal.recipeId === recipe.id)}
            onOpen={() => cooking.openRecipe(recipe.id)}
          />
        ))}
      </div>
      <SharedRecipesSheet open={showShared} onClose={() => setShowShared(false)} />
      <DinnerRouletteSheet
        open={showRoulette}
        recipes={shown}
        plannedIds={new Set(data.meals.map((m) => m.recipeId).filter((id): id is string => Boolean(id)))}
        targetDate={night}
        onPlan={(rec, date) => {
          api.planRecipe(rec.id, date)
        }}
        onOpenRecipe={(rec) => {
          cooking.openRecipe(rec.id)
        }}
        onClose={() => setShowRoulette(false)}
      />
      <RecipeEditor
        recipe={editingRecipe}
        open={editingRecipe !== undefined}
        onClose={() => setEditingRecipe(undefined)}
        onSaved={(id) => {
          if (id) cooking.openRecipe(id)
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
  const protein = proteinLabel(recipe.proteinNote)
  const ingCount = recipe.ingredients.length
  const stepCount = recipe.steps.length
  return (
    <article className={`recipe-tile${planned ? ' is-planned' : ''}`}>
      <button type="button" className="recipe-open" onClick={onOpen}>
        <div className="recipe-tile-top">
          <span className="recipe-emoji" aria-hidden="true">{recipe.emoji || (recipe.kind === 'treat' ? '🍨' : '🍽')}</span>
          <div className="recipe-tile-kicker">
            <span>{recipe.kind === 'treat' ? 'Treat' : 'Dinner'}</span>
            {planned && (
              <>
                <span className="recipe-meta-dot" aria-hidden="true">·</span>
                <span className="recipe-kicker-accent">On plan</span>
              </>
            )}
            {recipe.isShared && (
              <>
                <span className="recipe-meta-dot" aria-hidden="true">·</span>
                <span>Shared</span>
              </>
            )}
          </div>
        </div>
        <div className="recipe-tile-body">
          <strong>{recipe.title}</strong>
          {recipe.subtitle && <em>{recipe.subtitle}</em>}
        </div>
        <div className="recipe-tile-foot">
          {times.map((bit, idx) => (
            <span key={bit} className="recipe-foot-item">
              {idx > 0 && <span className="recipe-meta-dot" aria-hidden="true">·</span>}
              <span>{bit}</span>
            </span>
          ))}
          {protein && (
            <span className="recipe-foot-item">
              {times.length > 0 && <span className="recipe-meta-dot" aria-hidden="true">·</span>}
              <span>{protein}</span>
            </span>
          )}
          {(ingCount > 0 || stepCount > 0) && (
            <span className="recipe-foot-item recipe-foot-counts">
              {(times.length > 0 || protein) && <span className="recipe-meta-dot" aria-hidden="true">·</span>}
              <span>
                {ingCount > 0 ? `${ingCount} ing` : ''}
                {ingCount > 0 && stepCount > 0 ? ' · ' : ''}
                {stepCount > 0 ? `${stepCount} steps` : ''}
              </span>
            </span>
          )}
        </div>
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
                      <div className="recipe-tile-top">
                        <span className="recipe-emoji" aria-hidden="true">{recipe.emoji || (recipe.kind === 'treat' ? '🍨' : '🍽')}</span>
                        <div className="recipe-tile-kicker">
                          <span>{recipe.kind === 'treat' ? 'Treat' : 'Dinner'}</span>
                          <span className="recipe-meta-dot" aria-hidden="true">·</span>
                          <span>
                            {isMine ? 'Shared by us' : (recipe.householdName ? `From ${recipe.householdName}` : 'Family')}
                          </span>
                          {!isMine && alreadyHave && (
                            <>
                              <span className="recipe-meta-dot" aria-hidden="true">·</span>
                              <span className="recipe-kicker-accent">In book</span>
                            </>
                          )}
                        </div>
                      </div>
                      <div className="recipe-tile-body">
                        <strong>{recipe.title}</strong>
                        {recipe.subtitle && <em>{recipe.subtitle}</em>}
                      </div>
                      {times.length > 0 && (
                        <div className="recipe-tile-foot">
                          {times.map((bit, idx) => (
                            <span key={bit} className="recipe-foot-item">
                              {idx > 0 && <span className="recipe-meta-dot" aria-hidden="true">·</span>}
                              <span>{bit}</span>
                            </span>
                          ))}
                        </div>
                      )}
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
