import { useEffect, useState } from 'react'
import { extractStepDurations, formatCountdown, playTimerChime } from '../lib/stepTimers.ts'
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
  const [timer, setTimer] = useState<{
    key: string
    stepNum: number
    total: number
    remaining: number
    running: boolean
    done: boolean
  } | null>(null)

  useEffect(() => {
    if (!timer || !timer.running || timer.done) return
    const id = window.setInterval(() => {
      setTimer((curr) => {
        if (!curr || !curr.running || curr.done) return curr
        const next = curr.remaining - 1
        if (next <= 0) {
          playTimerChime()
          navigator.vibrate?.([140, 80, 140])
          return { ...curr, remaining: 0, running: false, done: true }
        }
        return { ...curr, remaining: next }
      })
    }, 1000)
    return () => window.clearInterval(id)
  }, [timer?.running, timer?.done, timer?.key])

  const startOrToggleStepTimer = (key: string, stepNum: number, seconds: number) => {
    navigator.vibrate?.(10)
    setTimer((curr) => {
      if (curr && curr.key === key && !curr.done) {
        return { ...curr, running: !curr.running }
      }
      return { key, stepNum, total: seconds, remaining: seconds, running: true, done: false }
    })
  }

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
    navigator.vibrate?.(8)
    setCheckedIngredients((prev) => {
      const next = new Set(prev)
      if (next.has(idx)) next.delete(idx)
      else next.add(idx)
      return next
    })
  }

  const toggleStep = (idx: number) => {
    navigator.vibrate?.(8)
    setCheckedSteps((prev) => {
      const next = new Set(prev)
      if (next.has(idx)) next.delete(idx)
      else next.add(idx)
      return next
    })
  }

  const hasProgress = checkedIngredients.size > 0 || checkedSteps.size > 0
  const stepsDoneCount = checkedSteps.size
  const clearProgress = () => {
    setCheckedIngredients(new Set())
    setCheckedSteps(new Set())
  }

  return (
    <article className="pip-card">
      <header className="pip-hero">
        {recipe.emoji && <div className="pip-emoji-badge" aria-hidden="true">{recipe.emoji}</div>}
        <div className="pip-hero-copy">
          <h3 className="pip-title">{recipe.title}</h3>
          {recipe.subtitle && <p className="pip-sub">{recipe.subtitle}</p>}
        </div>
      </header>

      {savedScaleRecord && savedScaleRecord.scale !== 1 && (
        <div className="pip-scale-banner">
          <div>
            <strong>🛒 Scaled when ordered: </strong>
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
              className="chore-inline-btn"
              onClick={() => handleScaleSelect(savedScaleRecord.scale)}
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

      {showNutrition && nutritionItems.length > 0 && !(nutritionItems.length === 1 && protein && nutritionItems[0].key === 'protein') && (
        <div className="pip-nutrition-row">
          <span className="pip-nutrition-label">Per serving</span>
          {nutritionItems.map((item) => (
            <span key={item.key} className="pip-nutrition-item">{item.value}</span>
          ))}
        </div>
      )}

      <div className="pip-toolbar">
        <button
          type="button"
          className={`pip-awake-pill${wakeLockActive ? ' is-on' : ''}`}
          onClick={() => setKeepAwake(!keepAwake)}
          title={wakeLockActive ? 'Screen will stay on while cooking' : 'Tap to keep screen awake while cooking'}
        >
          <span>{wakeLockActive ? '🔆 Screen awake' : '💤 Keep screen awake'}</span>
        </button>
        {hasProgress && (
          <button
            type="button"
            className="chore-inline-btn"
            onClick={clearProgress}
          >
            Clear checks ({checkedIngredients.size + checkedSteps.size})
          </button>
        )}
      </div>

      {timer && (
        <div className={`pip-timer-dock${timer.done ? ' is-done' : ''}`} role="status" aria-live="polite">
          <div className="pip-timer-info">
            <span className="pip-timer-step">{timer.done ? '🔔 Timer done!' : `⏱ Step ${timer.stepNum}`}</span>
            <strong className="pip-timer-clock">{timer.done ? '0:00' : formatCountdown(timer.remaining)}</strong>
          </div>
          <div className="pip-timer-actions">
            {!timer.done && (
              <>
                <button
                  type="button"
                  className="pip-timer-btn"
                  onClick={() => setTimer((c) => (c ? { ...c, running: !c.running } : null))}
                >
                  {timer.running ? 'Pause' : 'Resume'}
                </button>
                <button
                  type="button"
                  className="pip-timer-btn"
                  onClick={() => setTimer((c) => (c ? { ...c, remaining: c.remaining + 60, total: c.total + 60 } : null))}
                >
                  +1m
                </button>
              </>
            )}
            <button
              type="button"
              className="pip-timer-btn is-muted"
              onClick={() => setTimer(null)}
              aria-label="Dismiss timer"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {recipe.ingredients.length > 0 && (
        <section className="pip-panel">
          <div className="pip-panel-head">
            <h4>🛒 Ingredients</h4>
            <div className="pip-scale-group" role="group" aria-label="Recipe scale">
              {SCALE_OPTIONS.map((opt) => (
                <button
                  key={opt}
                  type="button"
                  className="pip-scale-btn"
                  aria-pressed={activeScale === opt}
                  onClick={() => handleScaleSelect(opt)}
                >
                  {opt}×
                </button>
              ))}
            </div>
          </div>
          <ul className="pip-ings">
            {recipe.ingredients.map((item, index) => {
              const isChecked = checkedIngredients.has(index)
              const displayText = activeScale !== 1 ? scaleIngredient(item, activeScale) : item
              return (
                <li
                  key={item}
                  className={`pip-ing-row${isChecked ? ' is-checked' : ''}`}
                  onClick={() => toggleIngredient(index)}
                >
                  <span className="pip-ing-check" aria-hidden="true">
                    {isChecked ? '✓' : ''}
                  </span>
                  <span><Rich text={displayText} /></span>
                </li>
              )
            })}
          </ul>
          <div className="pip-panel-foot">
            <button
              type="button"
              className="chore-inline-btn"
              onClick={() => {
                api.addIngredientsToGroceries(recipe.id, activeScale)
                setRecipeScale(recipe.id, activeScale)
                setSavedScaleRecord({ scale: activeScale, updatedAt: new Date().toISOString() })
                setGroceryNote(activeScale === 1 ? '✓ Added to groceries' : `✓ Added (${activeScale}×) to groceries`)
                setTimeout(() => setGroceryNote(null), 3500)
              }}
            >
              {activeScale === 1 ? '🛒 Add to groceries' : `🛒 Add (${activeScale}×) to groceries`}
            </button>
            {groceryNote && <span className="pip-grocery-toast">{groceryNote}</span>}
          </div>
        </section>
      )}

      {steps.length > 0 && (
        <section className="pip-panel">
          <div className="pip-panel-head">
            <h4>👩‍🍳 Steps</h4>
            {stepsDoneCount > 0 && (
              <span className="meta" style={{ fontSize: '0.76rem', fontWeight: 700 }}>
                {stepsDoneCount} of {steps.length} done
              </span>
            )}
          </div>
          {stepsDoneCount > 0 && (
            <div className="progress-track pip-progress" role="progressbar" aria-valuenow={stepsDoneCount} aria-valuemin={0} aria-valuemax={steps.length} aria-label="Cooking progress">
              <div
                className={`progress-fill${stepsDoneCount === steps.length ? ' is-done' : ''}`}
                style={{ width: `${Math.round((stepsDoneCount / steps.length) * 100)}%` }}
              />
            </div>
          )}
          <ol className="pip-steps">
            {steps.map((step, index) => {
              const isChecked = checkedSteps.has(index)
              return (
                <li
                  key={`${step.kind}-${step.body}`}
                  className={`${step.kind === 'step' ? 'pip-step-row' : 'pip-step-row pip-pull'}${isChecked ? ' is-checked' : ''}`}
                  onClick={() => toggleStep(index)}
                >
                  <span className={`pip-n${isChecked ? ' is-checked' : ''}`}>
                    {isChecked ? '✓' : step.kind === 'tip' ? '✨' : index + 1}
                  </span>
                  <div className="pip-step-copy">
                    {step.kind === 'pull' && <><b>✋ Special portion pull</b><br /></>}
                    {step.kind === 'tip' && <><b>Fun tip!</b><br /></>}
                    <Rich text={step.body} />
                    {(() => {
                      const durations = extractStepDurations(step.body)
                      if (durations.length === 0) return null
                      return (
                        <div className="pip-step-timers">
                          {durations.map((dur) => {
                            const key = `${index}-${dur.seconds}`
                            const active = timer?.key === key
                            return (
                              <button
                                key={key}
                                type="button"
                                className={`pip-step-timer-chip${active ? (timer.done ? ' is-done' : ' is-running') : ''}`}
                                onClick={(e) => {
                                  e.stopPropagation()
                                  startOrToggleStepTimer(key, index + 1, dur.seconds)
                                }}
                              >
                                {active
                                  ? timer.done
                                    ? '🔔 Done!'
                                    : `${timer.running ? '⏱' : '⏸'} ${formatCountdown(timer.remaining)}`
                                  : `⏱ ${dur.label}`}
                              </button>
                            )
                          })}
                        </div>
                      )
                    })()}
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
        <div className="recipe-reader-bar">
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
            className={`chip recipe-bar-chip${recipe.isShared ? ' is-on' : ''}`}
            aria-pressed={recipe.isShared}
            onClick={() => api.saveRecipe({ ...recipe, isShared: !recipe.isShared })}
          >
            {recipe.isShared ? '🌐 Shared' : '🌐 Share'}
          </button>
        </div>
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
