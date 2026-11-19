import { useEffect, useState } from 'react'
import { recipePhotoUrl } from '../lib/supabase.ts'
import { getRecipeScale, setRecipeScale, type RecipeScaleRecord } from '../lib/storage.ts'
import { cookChip, getNutritionItems, parseCardSteps, plainIngredient, prepChip, proteinChip, richParts, scaleIngredient, servingsChip, type RichPart } from '../recipeStyle.ts'
import { safeHttpUrl } from '../schedule.ts'
import { useHousehold } from '../state/HouseholdContext.tsx'
import type { Meal, Recipe } from '../types.ts'
import { Sheet } from './bits.tsx'

export function RecipeImage({ path, alt }: { path: string; alt: string }) {
  const direct = directPhoto(path)
  const [signed, setSigned] = useState<string | null>(null)
  useEffect(() => {
    if (direct || !path) return
    let stopped = false
    void recipePhotoUrl(path).then((url) => {
      if (!stopped) setSigned(url)
    })
    return () => {
      stopped = true
    }
  }, [direct, path])
  const src = direct ?? signed
  if (!src) return null
  return <img className="pip-original-img" src={src} alt={alt} />
}

const PANTRY_STAPLE_RE = /\b(salt|black pepper|kosher salt|sea salt|water|olive oil|vegetable oil|cooking spray)\b/i

export function IngredientGroceryPicker({
  recipe,
  scale,
  onConfirm,
  onCancel,
}: {
  recipe: Recipe
  scale: number
  onConfirm: (selectedIndices: number[]) => void
  onCancel: () => void
}) {
  const [selected, setSelected] = useState<Set<number>>(() => {
    const next = new Set<number>()
    recipe.ingredients.forEach((raw, idx) => {
      if (!PANTRY_STAPLE_RE.test(plainIngredient(raw))) next.add(idx)
    })
    // If every ingredient matched a staple, select all so the user starts with a useful list
    if (next.size === 0) recipe.ingredients.forEach((_, idx) => next.add(idx))
    return next
  })

  const toggle = (idx: number) => {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(idx)) next.delete(idx)
      else next.add(idx)
      return next
    })
  }

  const allSelected = selected.size === recipe.ingredients.length
  return (
    <div className="card stack" style={{ padding: '12px', gap: '8px', background: '#fffdfa' }}>
      <div className="section-row" style={{ margin: 0 }}>
        <strong style={{ fontSize: '0.9rem' }}>
          Pick ingredients{scale !== 1 ? ` (${scale}×)` : ''}
        </strong>
        <button
          type="button"
          className="text-btn"
          style={{ fontSize: '0.8rem' }}
          onClick={() => {
            if (allSelected) setSelected(new Set())
            else setSelected(new Set(recipe.ingredients.map((_, i) => i)))
          }}
        >
          {allSelected ? 'Uncheck all' : 'Select all'}
        </button>
      </div>
      <p className="meta" style={{ margin: 0, fontSize: '0.78rem' }}>
        Common pantry staples (salt, pepper, oil, water) are unchecked by default.
      </p>
      <div className="stack" style={{ gap: '4px', maxHeight: '220px', overflowY: 'auto' }}>
        {recipe.ingredients.map((raw, idx) => {
          const label = plainIngredient(scale !== 1 ? scaleIngredient(raw, scale) : raw)
          return (
            <label key={idx} className="checkline" style={{ fontSize: '0.88rem' }}>
              <input type="checkbox" checked={selected.has(idx)} onChange={() => toggle(idx)} />
              <span>{label}</span>
            </label>
          )
        })}
      </div>
      <div className="row-actions">
        <button
          className="btn"
          type="button"
          disabled={selected.size === 0}
          onClick={() => onConfirm([...selected].sort((a, b) => a - b))}
        >
          Add {selected.size} to groceries
        </button>
        <button className="text-btn" type="button" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  )
}

export function RecipeCard({ recipe }: { recipe: Recipe; onEdit?: () => void }) {
  const api = useHousehold()
  const source = safeHttpUrl(recipe.sourceUrl)
  const [note, setNote] = useState<string | null>(null)
  const [picking, setPicking] = useState(false)
  const [scale, setScale] = useState(() => getRecipeScale(recipe.id)?.scale ?? 1)
  return (
    <div className="pip-wrap">
      <PipCard recipe={recipe} scale={scale} onScaleChange={setScale} />
      <RecipeImage path={recipe.photoPath} alt={`${recipe.title} original card`} />
      {recipe.photoPath && <p className="pip-original-label">Original card</p>}
      {source && <a href={source} target="_blank" rel="noreferrer">Source</a>}
      {note && <p className="recipe-meta">{note}</p>}
      {picking && recipe.ingredients.length > 0 && (
        <IngredientGroceryPicker
          recipe={recipe}
          scale={scale}
          onCancel={() => setPicking(false)}
          onConfirm={(indices) => {
            api.addIngredientsToGroceries(recipe.id, scale, indices)
            setRecipeScale(recipe.id, scale)
            setPicking(false)
            setNote(scale === 1 ? `Added ${indices.length} ingredients to groceries.` : `Added ${indices.length} ingredients (${scale}× scale) to groceries.`)
          }}
        />
      )}
      <div className="row-actions">
        <button
          type="button"
          className={`chip ${recipe.isShared ? 'is-on' : ''}`}
          aria-pressed={recipe.isShared}
          onClick={() => api.saveRecipe({ ...recipe, isShared: !recipe.isShared })}
        >
          {recipe.isShared ? '🌐 Shared with family' : '🌐 Share with family'}
        </button>
        {recipe.ingredients.length > 0 && (
          <button
            className="text-btn"
            type="button"
            onClick={() => setPicking((v) => !v)}
          >
            {picking ? 'Hide list' : scale === 1 ? 'Add ingredients' : `Add ingredients (${scale}×)`}
          </button>
        )}
      </div>
    </div>
  )
}

const SCALE_OPTIONS = [0.5, 1, 1.5, 2, 3] as const

export function PipCard({
  recipe,
  scale: externalScale,
  onScaleChange,
}: {
  recipe: Recipe
  scale?: number
  onScaleChange?: (scale: number) => void
}) {
  const api = useHousehold()
  const assistant = api.data?.household.assistantName ?? 'House Pip'
  const [savedScaleRecord, setSavedScaleRecord] = useState<RecipeScaleRecord | null>(() => getRecipeScale(recipe.id))
  const [internalScale, setInternalScale] = useState(() => externalScale ?? savedScaleRecord?.scale ?? 1)
  const [groceryNote, setGroceryNote] = useState<string | null>(null)

  const activeScale = externalScale ?? internalScale

  const handleScaleSelect = (newScale: number) => {
    setInternalScale(newScale)
    onScaleChange?.(newScale)
  }

  const prep = prepChip(recipe.prepMinutes)
  const cook = cookChip(recipe.cookMinutes, recipe.timingLabel)

  const scaledServings = recipe.servings ? Math.round(recipe.servings * activeScale * 10) / 10 : null
  const portions = servingsChip(
    scaledServings,
    recipe.servingsLabel
      ? (activeScale !== 1 ? `${recipe.servingsLabel} (${activeScale}×)` : recipe.servingsLabel)
      : (activeScale !== 1 && scaledServings ? `${scaledServings} servings (${activeScale}×)` : '')
  )

  const protein = proteinChip(recipe.proteinNote)
  const showNutrition = api.data?.household.showNutrition !== false
  const nutritionItems = showNutrition ? getNutritionItems(recipe) : []
  const steps = parseCardSteps(recipe.steps)
  const footer = recipe.footer.trim() || (recipe.footer ? recipe.footer : `Made with love by ${assistant} 🧡`)

  const [checkedIngredients, setCheckedIngredients] = useState<Set<number>>(() => new Set())
  const [checkedSteps, setCheckedSteps] = useState<Set<number>>(() => new Set())
  const [wakeLockActive, setWakeLockActive] = useState(false)
  const [keepAwake, setKeepAwake] = useState(true)

  useEffect(() => {
    if (!keepAwake) return
    let sentinel: any = null
    let active = true

    if (typeof navigator !== 'undefined' && 'wakeLock' in navigator) {
      const requestLock = async () => {
        try {
          sentinel = await (navigator as any).wakeLock.request('screen')
          if (active) setWakeLockActive(true)
          sentinel?.addEventListener?.('release', () => {
            if (active) setWakeLockActive(false)
          })
        } catch {
          // ignore wakeLock error
        }
      }
      void requestLock()

      const handleVisibilityChange = () => {
        if (document.visibilityState === 'visible' && !sentinel?.released) {
          void requestLock()
        }
      }
      document.addEventListener('visibilitychange', handleVisibilityChange)

      return () => {
        active = false
        document.removeEventListener('visibilitychange', handleVisibilityChange)
        sentinel?.release?.().catch(() => {})
      }
    }
  }, [keepAwake])

  const toggleIngredient = (idx: number) => {
    setCheckedIngredients((prev) => {
      const next = new Set(prev)
      if (next.has(idx)) next.delete(idx)
      else next.add(idx)
      return next
    })
  }

  const toggleStep = (idx: number) => {
    setCheckedSteps((prev) => {
      const next = new Set(prev)
      if (next.has(idx)) next.delete(idx)
      else next.add(idx)
      return next
    })
  }

  const hasProgress = checkedIngredients.size > 0 || checkedSteps.size > 0
  const clearProgress = () => {
    setCheckedIngredients(new Set())
    setCheckedSteps(new Set())
  }

  return (
    <article className="pip-card">
      {recipe.emoji && <div className="pip-emoji" aria-hidden="true">{recipe.emoji}</div>}
      <h3 className="pip-title">{recipe.title}</h3>
      {recipe.subtitle && <p className="pip-sub">{recipe.subtitle}</p>}
      {savedScaleRecord && savedScaleRecord.scale !== 1 && (
        <div
          style={{
            background: 'rgba(224, 122, 76, 0.12)',
            border: '1px solid var(--accent, #e07a4c)',
            borderRadius: '8px',
            padding: '8px 12px',
            margin: '6px 0 10px',
            fontSize: '0.84rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '8px',
            flexWrap: 'wrap',
          }}
        >
          <div>
            <span style={{ fontWeight: 700 }}>🛒 Scaled when ordered: </span>
            <span>
              When you added this recipe to groceries, you scaled it to <strong>{savedScaleRecord.scale}×</strong>.
              {activeScale === savedScaleRecord.scale
                ? ' Cooking mode is adjusted to match!'
                : ` Currently viewing at ${activeScale}×.`}
            </span>
          </div>
          {activeScale !== savedScaleRecord.scale && (
            <button
              type="button"
              className="text-btn"
              onClick={() => handleScaleSelect(savedScaleRecord.scale)}
              style={{ fontSize: '0.8rem', padding: '2px 6px', fontWeight: 600 }}
            >
              Use {savedScaleRecord.scale}×
            </button>
          )}
        </div>
      )}
      {(prep || cook || portions || protein) && (
        <div className="pip-chips">
          {prep && <span className="pip-chip">{prep}</span>}
          {cook && <span className="pip-chip">{cook}</span>}
          {portions && <span className="pip-chip">{portions.startsWith('🍽') ? portions : `🍽 ${portions}`}</span>}
          {protein && <span className="pip-chip protein">💪 {protein}</span>}
        </div>
      )}
      {showNutrition && nutritionItems.length > 0 && (
        <div
          className="pip-nutrition-row"
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: '6px',
            margin: '4px 0 8px',
            fontSize: '0.82rem',
            color: 'var(--muted, #666)',
            alignItems: 'center',
          }}
        >
          <span style={{ fontWeight: 600, color: 'var(--text, #333)' }}>Per serving:</span>
          {nutritionItems.map((item, idx) => (
            <span key={item.key}>
              {idx > 0 && <span style={{ opacity: 0.4, margin: '0 4px' }}>·</span>}
              <span>{item.value}</span>
            </span>
          ))}
        </div>
      )}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', margin: '4px 0 8px', flexWrap: 'wrap' }}>
        <button
          type="button"
          onClick={() => setKeepAwake(!keepAwake)}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            fontSize: '0.78rem',
            padding: '3px 10px',
            borderRadius: '999px',
            border: wakeLockActive ? '1px solid #ffb300' : '1px solid var(--border, #ccc)',
            background: wakeLockActive ? '#fff9e6' : 'transparent',
            color: wakeLockActive ? '#b27b00' : 'inherit',
            cursor: 'pointer',
          }}
          title={wakeLockActive ? 'Screen will stay on while cooking' : 'Tap to keep screen awake while cooking'}
        >
          <span>{wakeLockActive ? '🔆 Screen awake' : '💤 Keep screen awake'}</span>
        </button>
        {hasProgress && (
          <button
            type="button"
            className="text-btn"
            onClick={clearProgress}
            style={{ fontSize: '0.78rem', padding: '2px 6px' }}
          >
            Clear checks ({checkedIngredients.size + checkedSteps.size})
          </button>
        )}
      </div>
      {recipe.ingredients.length > 0 && (
        <section className="pip-panel">
          <div className="section-row" style={{ margin: '0 0 6px', alignItems: 'center', flexWrap: 'wrap', gap: '6px' }}>
            <h4 style={{ margin: 0 }}>🛒 Ingredients</h4>
            <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
              <span style={{ fontSize: '0.75rem', opacity: 0.65, marginRight: '2px' }}>Scale:</span>
              {SCALE_OPTIONS.map((opt) => (
                <button
                  key={opt}
                  type="button"
                  aria-pressed={activeScale === opt}
                  onClick={() => handleScaleSelect(opt)}
                  style={{
                    padding: '2px 7px',
                    borderRadius: '999px',
                    fontSize: '0.75rem',
                    fontWeight: activeScale === opt ? 700 : 500,
                    border: activeScale === opt ? '1px solid var(--accent, #e07a4c)' : '1px solid var(--border, #ccc)',
                    background: activeScale === opt ? 'var(--accent, #e07a4c)' : 'transparent',
                    color: activeScale === opt ? '#fff' : 'inherit',
                    cursor: 'pointer',
                  }}
                >
                  {opt}×
                </button>
              ))}
            </div>
          </div>
          <ul className="pip-ings" style={{ listStyle: 'none', paddingLeft: 0 }}>
            {recipe.ingredients.map((item, index) => {
              const isChecked = checkedIngredients.has(index)
              const displayText = activeScale !== 1 ? scaleIngredient(item, activeScale) : item
              return (
                <li
                  key={item}
                  onClick={() => toggleIngredient(index)}
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: '6px',
                    cursor: 'pointer',
                    userSelect: 'none',
                    opacity: isChecked ? 0.45 : 1,
                    textDecoration: isChecked ? 'line-through' : 'none',
                    transition: 'all 0.15s ease',
                  }}
                >
                  <span
                    style={{
                      flex: 'none',
                      color: isChecked ? 'var(--accent, #e07a4c)' : '#aaa',
                      fontWeight: 'bold',
                      fontSize: '0.9em',
                      lineHeight: '1.4',
                    }}
                  >
                    {isChecked ? '✓' : '○'}
                  </span>
                  <span><Rich text={displayText} /></span>
                </li>
              )
            })}
          </ul>
          <div style={{ marginTop: '8px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '6px' }}>
            <button
              type="button"
              className="text-btn"
              onClick={() => {
                api.addIngredientsToGroceries(recipe.id, activeScale)
                setRecipeScale(recipe.id, activeScale)
                setSavedScaleRecord({ scale: activeScale, updatedAt: new Date().toISOString() })
                setGroceryNote(activeScale === 1 ? '✓ Added to groceries' : `✓ Added (${activeScale}×) to groceries`)
                setTimeout(() => setGroceryNote(null), 3500)
              }}
              style={{ fontSize: '0.8rem', padding: '3px 8px' }}
            >
              {activeScale === 1 ? '🛒 Add to groceries' : `🛒 Add (${activeScale}×) to groceries`}
            </button>
            {groceryNote ? (
              <span style={{ fontSize: '0.78rem', color: 'var(--accent, #e07a4c)', fontWeight: 600 }}>
                {groceryNote}
              </span>
            ) : (
              <span className="meta" style={{ fontSize: '0.75rem' }}>Tap ingredient to check off</span>
            )}
          </div>
        </section>
      )}
      {steps.length > 0 && (
        <section className="pip-panel">
          <div className="section-row" style={{ margin: '0 0 6px' }}>
            <h4 style={{ margin: 0 }}>👩‍🍳 Steps</h4>
            <span className="meta" style={{ fontSize: '0.75rem' }}>Tap to mark done</span>
          </div>
          <ol className="pip-steps">
            {steps.map((step, index) => {
              const isChecked = checkedSteps.has(index)
              return (
                <li
                  key={`${step.kind}-${step.body}`}
                  className={step.kind === 'step' ? undefined : 'pip-pull'}
                  onClick={() => toggleStep(index)}
                  style={{
                    cursor: 'pointer',
                    userSelect: 'none',
                    opacity: isChecked ? 0.45 : 1,
                    transition: 'all 0.15s ease',
                  }}
                >
                  <span
                    className="pip-n"
                    style={
                      isChecked
                        ? { background: 'var(--accent, #e07a4c)', color: '#fff', borderColor: 'transparent' }
                        : undefined
                    }
                  >
                    {isChecked ? '✓' : step.kind === 'tip' ? '✨' : index + 1}
                  </span>
                  <div style={{ textDecoration: isChecked ? 'line-through' : 'none' }}>
                    {step.kind === 'pull' && <><b>✋ Special portion pull</b><br /></>}
                    {step.kind === 'tip' && <><b>Fun tip!</b><br /></>}
                    <Rich text={step.body} />
                  </div>
                </li>
              )
            })}
          </ol>
        </section>
      )}
      <p className="pip-foot">{footer}</p>
    </article>
  )
}

function Rich({ text }: { text: string }) {
  const parts = richParts(text)
  return parts.map((part, index) => <RichBit key={index} part={part} />)
}

function RichBit({ part }: { part: RichPart }) {
  if (part.italic) return <i>{part.text}</i>
  return <span>{part.text}</span>
}

export function RecipeSheet({ recipe, onClose }: { meal?: Meal | null; recipe: Recipe | null; onClose: () => void }) {
  const api = useHousehold()
  const [note, setNote] = useState<string | null>(null)
  const [scale, setScale] = useState(() => (recipe ? getRecipeScale(recipe.id)?.scale ?? 1 : 1))
  if (!recipe) return null
  const source = safeHttpUrl(recipe.sourceUrl)

  return (
    <Sheet open title={recipe.title} hideTitle onClose={onClose}>
      <div className="stack">
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <button
            className={`recipe-heart ${recipe.favorite ? 'is-on' : ''}`}
            type="button"
            aria-pressed={recipe.favorite}
            aria-label={recipe.favorite ? `Unfavorite ${recipe.title}` : `Favorite ${recipe.title}`}
            onClick={() => api.saveRecipe({ ...recipe, favorite: !recipe.favorite })}
          >
            {recipe.favorite ? '♥' : '♡'}
          </button>
          <button
            type="button"
            className={`chip ${recipe.isShared ? 'is-on' : ''}`}
            aria-pressed={recipe.isShared}
            onClick={() => api.saveRecipe({ ...recipe, isShared: !recipe.isShared })}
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
        {recipe.isShared && (
          <p className="hint" style={{ marginTop: '-4px', fontSize: '0.82rem' }}>
            Portion pulls and person-specific ingredient notes are automatically stripped for other hearths. Family favorite tips remain intact!
          </p>
        )}
        <PipCard recipe={recipe} scale={scale} onScaleChange={setScale} />
        <RecipeImage path={recipe.photoPath} alt={`${recipe.title} original card`} />
        {recipe.photoPath && <p className="pip-original-label">Original card</p>}
        {source && <a href={source} target="_blank" rel="noreferrer">Source</a>}
        {note && <p className="recipe-meta">{note}</p>}
        <div className="row-actions">
          <button
            className="btn"
            type="button"
            onClick={() => {
              api.addIngredientsToGroceries(recipe.id, scale)
              setRecipeScale(recipe.id, scale)
              setNote(scale === 1 ? 'Ingredients went on the grocery list.' : `Added ingredients (${scale}× scale) to groceries.`)
            }}
          >
            {scale === 1 ? 'Add ingredients to groceries' : `Add ingredients (${scale}×) to groceries`}
          </button>
          <button className="text-btn" type="button" onClick={onClose}>Done</button>
        </div>
      </div>
    </Sheet>
  )
}

function directPhoto(path: string): string | null {
  if (!path) return null
  if (path.startsWith('data:') || path.startsWith('blob:') || path.startsWith('http://') || path.startsWith('https://')) return path
  return null
}
