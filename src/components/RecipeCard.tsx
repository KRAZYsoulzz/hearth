import { useCallback, useEffect, useRef, useState } from 'react'
import { extractStepTimers, formatCountdown, playTimerChime } from '../lib/stepTimers.ts'
import { recipePhotoUrl } from '../lib/supabase.ts'
import { getRecipeScale, setRecipeScale, type RecipeScaleRecord } from '../lib/storage.ts'
import { cookChip, getNutritionItems, parseCardSteps, plainIngredient, prepChip, proteinChip, richParts, scaleIngredient, servingsChip, type RichPart } from '../recipeStyle.ts'
import { safeHttpUrl } from '../schedule.ts'
import { useOptionalCooking, type ActiveCookingTimer, type WakeLockStatus } from '../state/CookingContext.tsx'
import { useHousehold } from '../state/HouseholdContext.tsx'
import type { Meal, Recipe } from '../types.ts'
import { Sheet } from './bits.tsx'
import { CookingTimersStrip } from './CookingDrawer.tsx'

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
    <div className="card stack pip-picker-card" style={{ padding: '12px', gap: '8px' }}>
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

type WakeLockSentinelLike = {
  release: () => Promise<void>
  addEventListener?: (event: string, listener: () => void) => void
}

export function PipCard({
  recipe,
  scale: externalScale,
  onScaleChange,
  onRequestGroceryPicker,
  externalSession = false,
}: {
  recipe: Recipe
  scale?: number
  onScaleChange?: (scale: number) => void
  onRequestGroceryPicker?: () => void
  externalSession?: boolean
}) {
  const api = useHousehold()
  const cooking = useOptionalCooking()
  const useSharedSession = Boolean(externalSession && cooking && cooking.activeRecipeId === recipe.id)

  const assistant = api.data?.household.assistantName ?? 'House Pip'
  const [savedScaleRecord, setSavedScaleRecord] = useState<RecipeScaleRecord | null>(() => getRecipeScale(recipe.id))
  const [internalScale, setInternalScale] = useState(() => externalScale ?? savedScaleRecord?.scale ?? 1)
  const [groceryNote, setGroceryNote] = useState<string | null>(null)
  const [localMode, setLocalMode] = useState<'overview' | 'cook'>('overview')
  const [localFocusStep, setLocalFocusStep] = useState(0)
  const [showCookIngs, setShowCookIngs] = useState(false)
  const [localCheckedIngredients, setLocalCheckedIngredients] = useState<Set<number>>(() => new Set())
  const [localCheckedSteps, setLocalCheckedSteps] = useState<Set<number>>(() => new Set())
  const [localTimers, setLocalTimers] = useState<ActiveCookingTimer[]>([])
  const [localKeepAwake, setLocalKeepAwake] = useState(false)
  const [localWakeStatus, setLocalWakeStatus] = useState<WakeLockStatus>('off')

  const wakeSentinelRef = useRef<WakeLockSentinelLike | null>(null)
  const fallbackVideoRef = useRef<HTMLVideoElement | null>(null)
  const fallbackStreamRef = useRef<MediaStream | null>(null)

  const mode = useSharedSession && cooking ? cooking.mode : localMode
  const setMode = useCallback(
    (next: 'overview' | 'cook') => {
      if (useSharedSession && cooking) cooking.setMode(next)
      else setLocalMode(next)
    },
    [useSharedSession, cooking],
  )

  const focusStep = useSharedSession && cooking ? cooking.focusStep : localFocusStep
  const setFocusStep = useCallback(
    (next: number | ((prev: number) => number)) => {
      if (useSharedSession && cooking) cooking.setFocusStep(next)
      else setLocalFocusStep(next)
    },
    [useSharedSession, cooking],
  )

  const activeScale = useSharedSession && cooking ? cooking.scale : (externalScale ?? internalScale)
  const checkedIngredients = useSharedSession && cooking ? cooking.checkedIngredients : localCheckedIngredients
  const checkedSteps = useSharedSession && cooking ? cooking.checkedSteps : localCheckedSteps
  const timers = useSharedSession && cooking ? cooking.timers : localTimers
  const keepAwake = useSharedSession && cooking ? cooking.keepAwake : localKeepAwake
  const wakeLockStatus = useSharedSession && cooking ? cooking.wakeLockStatus : localWakeStatus

  const handleScaleSelect = (newScale: number) => {
    if (useSharedSession && cooking) {
      cooking.setScale(newScale)
    } else {
      setInternalScale(newScale)
      onScaleChange?.(newScale)
    }
  }

  const prep = prepChip(recipe.prepMinutes)
  const cook = cookChip(recipe.cookMinutes, recipe.timingLabel)

  const scaledServings = recipe.servings ? Math.round(recipe.servings * activeScale * 10) / 10 : null
  const portions = servingsChip(
    scaledServings,
    recipe.servingsLabel
      ? (activeScale !== 1 ? `${recipe.servingsLabel} (${activeScale}×)` : recipe.servingsLabel)
      : (activeScale !== 1 && scaledServings ? `${scaledServings} servings (${activeScale}×)` : ''),
  )

  const protein = proteinChip(recipe.proteinNote)
  const showNutrition = api.data?.household.showNutrition !== false
  const nutritionItems = showNutrition ? getNutritionItems(recipe) : []
  const steps = parseCardSteps(recipe.steps)
  const footer = recipe.footer.trim() || (recipe.footer ? recipe.footer : `Made with love by ${assistant}`)

  // Local timer ticker only when NOT using shared CookingContext
  const hasLocalRunningTimers = !useSharedSession && localTimers.some((t) => t.running && !t.done)
  useEffect(() => {
    if (!hasLocalRunningTimers) return
    const id = window.setInterval(() => {
      let chimed = false
      setLocalTimers((prev) =>
        prev.map((curr) => {
          if (!curr.running || curr.done) return curr
          const next = curr.remaining - 1
          if (next <= 0) {
            if (!chimed) {
              chimed = true
              playTimerChime()
              navigator.vibrate?.([140, 80, 140])
            }
            return { ...curr, remaining: 0, running: false, done: true }
          }
          return { ...curr, remaining: next }
        }),
      )
    }, 1000)
    return () => window.clearInterval(id)
  }, [hasLocalRunningTimers])

  // Keyboard step navigation in Cook Mode (Left / Right arrows)
  useEffect(() => {
    if (mode !== 'cook' || steps.length === 0) return
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return
      if (e.key === 'ArrowRight') {
        e.preventDefault()
        setFocusStep((i) => Math.min(steps.length - 1, i + 1))
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault()
        setFocusStep((i) => Math.max(0, i - 1))
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [mode, steps.length, setFocusStep])

  const releaseLocalWakeLock = useCallback(() => {
    const sentinel = wakeSentinelRef.current
    wakeSentinelRef.current = null
    if (sentinel) void sentinel.release().catch(() => {})
    const video = fallbackVideoRef.current
    fallbackVideoRef.current = null
    if (video) {
      try {
        video.pause()
        video.srcObject = null
        video.remove()
      } catch {
        // ignore
      }
    }
    const stream = fallbackStreamRef.current
    fallbackStreamRef.current = null
    if (stream) stream.getTracks().forEach((tr) => tr.stop())
  }, [])

  const acquireLocalWakeLock = useCallback(async () => {
    releaseLocalWakeLock()
    if (typeof navigator !== 'undefined' && 'wakeLock' in navigator) {
      try {
        const nav = navigator as Navigator & {
          wakeLock?: { request: (type: 'screen') => Promise<WakeLockSentinelLike> }
        }
        const sentinel = await nav.wakeLock?.request('screen')
        if (sentinel) {
          wakeSentinelRef.current = sentinel
          setLocalWakeStatus('active')
          return
        }
      } catch {
        // fallback below
      }
    }
    if (typeof document !== 'undefined') {
      try {
        const canvas = document.createElement('canvas')
        canvas.width = 2
        canvas.height = 2
        canvas.getContext('2d')?.fillRect(0, 0, 2, 2)
        const capture = (canvas as HTMLCanvasElement & { captureStream?: (fps?: number) => MediaStream }).captureStream
        if (typeof capture === 'function') {
          const stream = capture.call(canvas, 1)
          const video = document.createElement('video')
          video.muted = true
          video.playsInline = true
          video.loop = true
          video.style.position = 'fixed'
          video.style.width = '1px'
          video.style.height = '1px'
          video.style.opacity = '0.001'
          video.style.pointerEvents = 'none'
          video.style.left = '-9999px'
          video.srcObject = stream
          document.body.appendChild(video)
          await video.play()
          fallbackStreamRef.current = stream
          fallbackVideoRef.current = video
          setLocalWakeStatus('fallback')
          return
        }
      } catch {
        // ignore
      }
    }
    setLocalWakeStatus('unsupported')
  }, [releaseLocalWakeLock])

  useEffect(() => () => releaseLocalWakeLock(), [releaseLocalWakeLock])

  const handleToggleKeepAwake = () => {
    if (useSharedSession && cooking) {
      cooking.toggleKeepAwake()
      return
    }
    navigator.vibrate?.(8)
    if (localKeepAwake) {
      setLocalKeepAwake(false)
      releaseLocalWakeLock()
      setLocalWakeStatus('off')
    } else {
      setLocalKeepAwake(true)
      void acquireLocalWakeLock()
    }
  }

  const startOrToggleStepTimer = (key: string, seconds: number, runningLabel: string, doneLabel: string) => {
    if (useSharedSession && cooking) {
      cooking.startOrToggleTimer(key, seconds, runningLabel, doneLabel)
      return
    }
    navigator.vibrate?.(10)
    setLocalTimers((prev) => {
      const existing = prev.find((t) => t.key === key)
      if (existing) {
        if (existing.done) {
          return prev.map((t) =>
            t.key === key
              ? { ...t, total: seconds, remaining: seconds, running: true, done: false, runningLabel, doneLabel }
              : t,
          )
        }
        return prev.map((t) => (t.key === key ? { ...t, running: !t.running } : t))
      }
      return [...prev, { key, runningLabel, doneLabel, total: seconds, remaining: seconds, running: true, done: false }]
    })
  }

  const toggleTimerRunning = (key: string) => {
    if (useSharedSession && cooking) cooking.toggleTimerRunning(key)
    else setLocalTimers((prev) => prev.map((t) => (t.key === key ? { ...t, running: !t.running } : t)))
  }

  const addTimerMinute = (key: string) => {
    if (useSharedSession && cooking) cooking.addTimerMinute(key)
    else {
      setLocalTimers((prev) =>
        prev.map((t) =>
          t.key === key ? { ...t, remaining: t.remaining + 60, total: t.total + 60, done: false } : t,
        ),
      )
    }
  }

  const resetTimer = (key: string) => {
    if (useSharedSession && cooking) cooking.resetTimer(key)
    else {
      setLocalTimers((prev) =>
        prev.map((t) => (t.key === key ? { ...t, remaining: t.total, running: false, done: false } : t)),
      )
    }
  }

  const dismissTimer = (key: string) => {
    if (useSharedSession && cooking) cooking.dismissTimer(key)
    else setLocalTimers((prev) => prev.filter((t) => t.key !== key))
  }

  const toggleIngredient = (idx: number) => {
    if (useSharedSession && cooking) {
      cooking.toggleIngredient(idx)
      return
    }
    navigator.vibrate?.(8)
    setLocalCheckedIngredients((prev) => {
      const next = new Set(prev)
      if (next.has(idx)) next.delete(idx)
      else next.add(idx)
      return next
    })
  }

  const toggleStep = (idx: number) => {
    if (useSharedSession && cooking) {
      cooking.toggleStep(idx)
      return
    }
    navigator.vibrate?.(8)
    setLocalCheckedSteps((prev) => {
      const next = new Set(prev)
      if (next.has(idx)) next.delete(idx)
      else next.add(idx)
      return next
    })
  }

  const clearProgress = () => {
    if (useSharedSession && cooking) cooking.clearProgress()
    else {
      setLocalCheckedIngredients(new Set())
      setLocalCheckedSteps(new Set())
    }
  }

  const enterCookMode = (stepIndex?: number) => {
    if (typeof stepIndex === 'number') {
      setFocusStep(Math.max(0, Math.min(steps.length - 1, stepIndex)))
    } else {
      const firstUnchecked = steps.findIndex((_, i) => !checkedSteps.has(i))
      setFocusStep(firstUnchecked >= 0 ? firstUnchecked : 0)
    }
    setMode('cook')
  }

  const hasProgress = checkedIngredients.size > 0 || checkedSteps.size > 0
  const stepsDoneCount = checkedSteps.size
  const firstUncheckedStepIdx = steps.findIndex((_, idx) => !checkedSteps.has(idx))

  const specItems: string[] = []
  const cleanPrep = prep ? prep.replace(/^⏱\s*/, '') : ''
  const cleanCook = cook ? cook.replace(/^(🔥|❄️|❄)\s*/, '') : ''
  if (cleanPrep && !cleanCook.toLowerCase().includes(cleanPrep.toLowerCase())) {
    specItems.push(cleanPrep)
  }
  if (cleanCook) specItems.push(cleanCook)
  if (portions) specItems.push(portions.replace(/^🍽\s*/, ''))
  if (protein) specItems.push(protein)

  const clampedFocus = steps.length > 0 ? Math.min(focusStep, steps.length - 1) : 0
  const activeStep = steps[clampedFocus] ?? null
  const activeStepDone = checkedSteps.has(clampedFocus)
  const allStepsDone = steps.length > 0 && stepsDoneCount === steps.length
  const cookProgressPct = steps.length > 0 ? Math.round(((clampedFocus + 1) / steps.length) * 100) : 0

  const awakeLabel = keepAwake
    ? wakeLockStatus === 'unsupported'
      ? 'Awake (browser limited)'
      : 'Screen awake'
    : 'Keep awake'

  const awakeTitle = keepAwake
    ? wakeLockStatus === 'active'
      ? 'Screen Wake Lock is active — tap to turn off'
      : wakeLockStatus === 'fallback'
        ? 'Keeping screen awake (compatibility mode) — tap to turn off'
        : 'Browser blocked Wake Lock in this window'
    : 'Tap to keep screen awake while cooking'

  const renderIngredientsList = (compact = false) => (
    <section className={`pip-section pip-ing-section${compact ? ' is-compact' : ''}`}>
      <div className="pip-section-head">
        <div className="pip-section-title-group">
          <h4>Ingredients</h4>
          <span className="pip-section-count">
            {checkedIngredients.size > 0
              ? `${checkedIngredients.size}/${recipe.ingredients.length}`
              : `${recipe.ingredients.length}`}
          </span>
        </div>
        {onRequestGroceryPicker ? (
          <button
            type="button"
            className="chore-inline-btn"
            onClick={onRequestGroceryPicker}
          >
            {activeScale === 1 ? '+ Groceries' : `+ Groceries (${activeScale}×)`}
          </button>
        ) : (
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
            {activeScale === 1 ? '+ Groceries' : `+ Groceries (${activeScale}×)`}
          </button>
        )}
      </div>
      {groceryNote && <p className="pip-grocery-toast">{groceryNote}</p>}
      <ul className="pip-ings">
        {recipe.ingredients.map((raw, index) => {
          const item = activeScale !== 1 ? scaleIngredient(raw, activeScale) : raw
          const isChecked = checkedIngredients.has(index)
          return (
            <li
              key={`${index}-${raw}`}
              className={`pip-ing-row${isChecked ? ' is-checked' : ''}`}
              onClick={() => toggleIngredient(index)}
            >
              <span className={`pip-ing-check${isChecked ? ' is-checked' : ''}`} aria-hidden="true">
                {isChecked ? '✓' : ''}
              </span>
              <span className="pip-ing-text"><Rich text={item} /></span>
            </li>
          )
        })}
      </ul>
    </section>
  )

  const isCook = mode === 'cook' && Boolean(activeStep)

  return (
    <article className={`pip-card pip-studio${isCook ? ' is-cook-mode' : ''}`}>
      {/* Full header, metadata, nutrition, and control bar appear in Overview only */}
      {!isCook && (
        <>
          <header className="pip-hero">
            {recipe.emoji && <div className="pip-emoji-badge" aria-hidden="true">{recipe.emoji}</div>}
            <div className="pip-hero-copy">
              <h3 className="pip-title">{recipe.title}</h3>
              {recipe.subtitle && <p className="pip-sub">{recipe.subtitle}</p>}
              {specItems.length > 0 && (
                <div className="pip-spec-line">
                  {specItems.map((spec, idx) => (
                    <span key={spec} className="pip-spec-item">
                      {idx > 0 && <span className="pip-spec-dot" aria-hidden="true">·</span>}
                      <span>{spec}</span>
                    </span>
                  ))}
                </div>
              )}
              {showNutrition && nutritionItems.length > 0 && !(nutritionItems.length === 1 && protein && nutritionItems[0].key === 'protein') && (
                <div className="pip-macro-line">
                  <span className="pip-macro-label">Per serving:</span>
                  {nutritionItems.map((item, idx) => (
                    <span key={item.key} className="pip-macro-item">
                      {idx > 0 && <span className="pip-spec-dot" aria-hidden="true">·</span>}
                      <span>{item.value}</span>
                    </span>
                  ))}
                </div>
              )}
            </div>
          </header>

          {savedScaleRecord && savedScaleRecord.scale !== 1 && (
            <div className="pip-scale-banner">
              <div>
                <strong>Scaled when ordered: </strong>
                <span>
                  You scaled groceries to <strong>{savedScaleRecord.scale}×</strong>.
                  {activeScale === savedScaleRecord.scale
                    ? ' Quantities match.'
                    : ` Currently viewing at ${activeScale}×.`}
                </span>
              </div>
              {activeScale !== savedScaleRecord.scale && (
                <button
                  type="button"
                  className="chore-inline-btn"
                  onClick={() => handleScaleSelect(savedScaleRecord.scale)}
                >
                  Match {savedScaleRecord.scale}×
                </button>
              )}
            </div>
          )}

          {/* Unified Kitchen Control Bar: Mode left; Multiplier + Keep Awake + Reset inline on the right */}
          <div className="pip-control-bar">
            {steps.length > 0 && (
              <div className="pip-mode-switch" role="group" aria-label="Recipe view mode">
                <button
                  type="button"
                  className={mode === 'overview' ? 'is-active' : ''}
                  aria-pressed={mode === 'overview'}
                  onClick={() => setMode('overview')}
                >
                  Overview
                </button>
                <button
                  type="button"
                  className={mode === 'cook' ? 'is-active' : ''}
                  aria-pressed={mode === 'cook'}
                  onClick={() => enterCookMode()}
                >
                  Cook mode
                </button>
              </div>
            )}

            <div className="pip-control-right">
              {recipe.ingredients.length > 0 && (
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
              )}

              <button
                type="button"
                className={`pip-awake-pill${keepAwake ? ' is-on' : ''}${keepAwake && wakeLockStatus === 'unsupported' ? ' is-limited' : ''}`}
                aria-pressed={keepAwake}
                onClick={handleToggleKeepAwake}
                title={awakeTitle}
              >
                <span className="pip-awake-dot" aria-hidden="true" />
                <span>{awakeLabel}</span>
              </button>

              {hasProgress && (
                <button
                  type="button"
                  className="chore-inline-btn"
                  onClick={clearProgress}
                >
                  Reset ({checkedIngredients.size + checkedSteps.size})
                </button>
              )}
            </div>
          </div>
        </>
      )}

      {/* Standalone Cook Mode slim top bar (only when NOT inside CookingDrawer) */}
      {isCook && !useSharedSession && (
        <div className="pip-cook-standalone-bar">
          <button
            type="button"
            className="cook-slim-back"
            onClick={() => setMode('overview')}
          >
            ← Overview
          </button>
          <span className="cook-slim-title">{recipe.title}</span>
          <button
            type="button"
            className={`cook-slim-awake${keepAwake ? ' is-on' : ''}`}
            aria-pressed={keepAwake}
            onClick={handleToggleKeepAwake}
            title={awakeTitle}
          >
            <span className="pip-awake-dot" aria-hidden="true" />
            <span>Awake</span>
          </button>
        </div>
      )}

      {/* Standalone inline timers strip (only when NOT inside CookingDrawer, which pins them at the top of the drawer!) */}
      {!useSharedSession && timers.length > 0 && (
        <CookingTimersStrip
          timers={timers}
          onToggle={toggleTimerRunning}
          onAddMinute={addTimerMinute}
          onReset={resetTimer}
          onDismiss={dismissTimer}
        />
      )}

      {/* MODE 1: OVERVIEW — 2-Column Desktop Kitchen Workbench */}
      {mode === 'overview' && (
        <div className={`pip-workbench${recipe.ingredients.length > 0 && steps.length > 0 ? ' is-split' : ''}`}>
          {recipe.ingredients.length > 0 && (
            <div className="pip-workbench-ings">
              {renderIngredientsList(false)}
            </div>
          )}

          {steps.length > 0 && (
            <section className="pip-section pip-steps-section">
              <div className="pip-section-head">
                <div className="pip-section-title-group">
                  <h4>Method</h4>
                  <span className="pip-section-count">
                    {stepsDoneCount > 0 ? `${stepsDoneCount} of ${steps.length} done` : `${steps.length} steps`}
                  </span>
                </div>
                <button
                  type="button"
                  className="chore-inline-btn"
                  onClick={() => enterCookMode()}
                >
                  Start Cook Mode →
                </button>
              </div>
              {stepsDoneCount > 0 && (
                <div className="progress-track pip-progress" role="progressbar" aria-valuenow={stepsDoneCount} aria-valuemin={0} aria-valuemax={steps.length} aria-label="Cooking progress">
                  <div
                    className={`progress-fill${allStepsDone ? ' is-done' : ''}`}
                    style={{ width: `${Math.round((stepsDoneCount / steps.length) * 100)}%` }}
                  />
                </div>
              )}
              <ol className="pip-steps">
                {steps.map((step, index) => {
                  const isChecked = checkedSteps.has(index)
                  const isCurrent = !isChecked && index === firstUncheckedStepIdx
                  const stepTimers = extractStepTimers(step.body, {
                    recipeTitle: recipe.title,
                    ingredients: recipe.ingredients,
                  })
                  return (
                    <li
                      key={`${step.kind}-${index}-${step.body.slice(0, 24)}`}
                      className={`pip-step-row${step.kind !== 'step' ? ' pip-pull' : ''}${isChecked ? ' is-checked' : ''}${isCurrent ? ' is-current' : ''}`}
                      onClick={() => toggleStep(index)}
                    >
                      <span className={`pip-step-check${isChecked ? ' is-checked' : ''}`} aria-hidden="true">
                        {isChecked ? '✓' : ''}
                      </span>
                      <div className="pip-step-copy">
                        <div className="pip-step-meta-row">
                          {step.kind === 'pull' && <span className="pip-step-tag">Special portion pull</span>}
                          {step.kind === 'tip' && <span className="pip-step-tag">Kitchen tip</span>}
                          {isCurrent && step.kind === 'step' && <span className="pip-step-tag is-next">Up next</span>}
                        </div>
                        <div className="pip-step-prose">
                          <Rich text={step.body} />
                        </div>
                        {stepTimers.length > 0 && (
                          <div className="pip-step-timers">
                            {stepTimers.map((dur) => {
                              const key = `${index}-${dur.seconds}`
                              const active = timers.find((t) => t.key === key)
                              return (
                                <button
                                  key={key}
                                  type="button"
                                  className={`pip-step-timer-chip${active ? (active.done ? ' is-done' : active.running ? ' is-running' : ' is-paused') : ''}`}
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    startOrToggleStepTimer(key, dur.seconds, dur.runningLabel, dur.doneLabel)
                                  }}
                                >
                                  {active
                                    ? active.done
                                      ? `✓ ${active.doneLabel}`
                                      : `${active.running ? '⏱' : '⏸'} ${active.runningLabel} · ${formatCountdown(active.remaining)}`
                                    : `⏱ ${dur.label} · ${dur.runningLabel}`}
                                </button>
                              )
                            })}
                          </div>
                        )}
                      </div>
                    </li>
                  )
                })}
              </ol>
            </section>
          )}
        </div>
      )}

      {/* MODE 2: COOK MODE — Viewport-Fitted Hands-Free Step Spotlight */}
      {isCook && activeStep && (
        <div className={`pip-cook-layout${recipe.ingredients.length > 0 ? ' has-ings' : ''}`}>
          <div className="pip-cook-main">
            {/* Compact progress bar + inline mobile Ingredients toggle */}
            <div className="pip-cook-rail">
              <div className="progress-track pip-cook-progress-track" role="progressbar" aria-valuenow={clampedFocus + 1} aria-valuemin={1} aria-valuemax={steps.length} aria-label="Step progress">
                <div
                  className={`progress-fill${allStepsDone ? ' is-done' : ''}`}
                  style={{ width: `${cookProgressPct}%` }}
                />
              </div>
              <span className="pip-cook-counter">
                {clampedFocus + 1} / {steps.length}
              </span>
              {recipe.ingredients.length > 0 && (
                <button
                  type="button"
                  className={`pip-cook-ings-chip${showCookIngs ? ' is-on' : ''}`}
                  aria-expanded={showCookIngs}
                  onClick={() => setShowCookIngs((v) => !v)}
                >
                  {showCookIngs ? 'Step' : `Ing (${checkedIngredients.size}/${recipe.ingredients.length})`}
                </button>
              )}
            </div>

            {/* Active Step Spotlight Card (or quick-peek ingredients sheet on mobile) */}
            {showCookIngs ? (
              <div className="pip-cook-spotlight pip-cook-ings-panel">
                {renderIngredientsList(true)}
              </div>
            ) : (
              <div className={`pip-cook-spotlight${activeStep.kind !== 'step' ? ' is-callout' : ''}${activeStepDone ? ' is-done' : ''}`}>
                <div className="pip-cook-spotlight-head">
                  <span className="pip-cook-step-label">
                    {activeStep.kind === 'pull'
                      ? 'Special portion pull'
                      : activeStep.kind === 'tip'
                        ? 'Kitchen tip'
                        : `Step ${clampedFocus + 1}`}
                  </span>
                  <button
                    type="button"
                    className={`pip-cook-check-btn${activeStepDone ? ' is-done' : ''}`}
                    onClick={() => toggleStep(clampedFocus)}
                  >
                    {activeStepDone ? '✓ Done' : 'Mark done'}
                  </button>
                </div>

                <div className="pip-cook-prose">
                  <Rich text={activeStep.body} />
                </div>

                {(() => {
                  const stepTimers = extractStepTimers(activeStep.body, {
                    recipeTitle: recipe.title,
                    ingredients: recipe.ingredients,
                  })
                  if (stepTimers.length === 0) return null
                  return (
                    <div className="pip-cook-timers">
                      {stepTimers.map((dur) => {
                        const key = `${clampedFocus}-${dur.seconds}`
                        const active = timers.find((t) => t.key === key)
                        return (
                          <button
                            key={key}
                            type="button"
                            className={`pip-step-timer-chip is-large${active ? (active.done ? ' is-done' : active.running ? ' is-running' : ' is-paused') : ''}`}
                            onClick={() => startOrToggleStepTimer(key, dur.seconds, dur.runningLabel, dur.doneLabel)}
                          >
                            {active
                              ? active.done
                                ? `✓ ${active.doneLabel} · Restart`
                                : `${active.running ? '⏱' : '⏸'} ${active.runningLabel} · ${formatCountdown(active.remaining)}`
                              : `⏱ ${dur.label} · ${dur.runningLabel}`}
                          </button>
                        )
                      })}
                    </div>
                  )
                })()}
              </div>
            )}

            {/* Big Thumb-Friendly Cook Mode Navigation — pinned to bottom of drawer */}
            <div className="pip-cook-nav">
              <button
                type="button"
                className="btn secondary pip-cook-prev"
                disabled={clampedFocus === 0}
                onClick={() => {
                  setShowCookIngs(false)
                  setFocusStep((i) => Math.max(0, i - 1))
                }}
              >
                ← Back
              </button>
              {clampedFocus < steps.length - 1 ? (
                <button
                  type="button"
                  className="btn btn-accent pip-cook-next"
                  onClick={() => {
                    setShowCookIngs(false)
                    if (!activeStepDone) toggleStep(clampedFocus)
                    setFocusStep((i) => Math.min(steps.length - 1, i + 1))
                  }}
                >
                  {activeStepDone ? 'Next step →' : 'Done & next →'}
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-accent pip-cook-next"
                  onClick={() => {
                    setShowCookIngs(false)
                    if (!activeStepDone) toggleStep(clampedFocus)
                    if (activeStepDone) setMode('overview')
                  }}
                >
                  {allStepsDone ? 'All done · View overview' : 'Finish cooking ✓'}
                </button>
              )}
            </div>
          </div>

          {/* Desktop side-by-side Scaled Ingredients reference inside Cook Mode */}
          {recipe.ingredients.length > 0 && (
            <aside className="pip-cook-side-ings">
              {renderIngredientsList(true)}
            </aside>
          )}
        </div>
      )}

      {!isCook && <p className="pip-foot">{footer}</p>}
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
  const cooking = useOptionalCooking()
  const [note, setNote] = useState<string | null>(null)
  const [picking, setPicking] = useState(false)
  const [scale, setScale] = useState(() => (recipe ? getRecipeScale(recipe.id)?.scale ?? 1 : 1))

  // When global CookingDrawer is mounted, open the recipe inside the persistent minimizable drawer
  useEffect(() => {
    if (!recipe || !cooking) return
    cooking.openRecipe(recipe.id)
    onClose()
  }, [recipe, cooking, onClose])

  if (!recipe || cooking) return null
  const source = safeHttpUrl(recipe.sourceUrl)

  return (
    <Sheet open title={recipe.title} hideTitle onClose={onClose}>
      <div className="stack recipe-reader-shell">
        <div className="recipe-reader-bar">
          <div className="recipe-reader-bar-left">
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
              {recipe.isShared ? 'Shared with family' : 'Share'}
            </button>
          </div>
          {source && (
            <a className="text-btn" href={source} target="_blank" rel="noreferrer">
              Original source ↗
            </a>
          )}
        </div>
        <PipCard
          recipe={recipe}
          scale={scale}
          onScaleChange={setScale}
          onRequestGroceryPicker={recipe.ingredients.length > 0 ? () => setPicking((v) => !v) : undefined}
        />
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
        <RecipeImage path={recipe.photoPath} alt={`${recipe.title} original card`} />
        {recipe.photoPath && <p className="pip-original-label">Original card</p>}
        {note && <p className="pip-grocery-toast">{note}</p>}
        <div className="row-actions">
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
