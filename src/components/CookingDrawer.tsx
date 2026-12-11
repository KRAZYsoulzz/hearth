import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { createPortal } from 'react-dom'
import { formatMonthDay, householdDateISO } from '../dates.ts'
import { formatCountdown } from '../lib/stepTimers.ts'
import { setRecipeScale } from '../lib/storage.ts'
import { parseCardSteps } from '../recipeStyle.ts'
import { safeHttpUrl } from '../schedule.ts'
import { useCooking, type ActiveCookingTimer } from '../state/CookingContext.tsx'
import { useHousehold } from '../state/HouseholdContext.tsx'
import type { Recipe } from '../types.ts'
import { IngredientGroceryPicker, PipCard, RecipeImage } from './RecipeCard.tsx'
import { RecipeEditor } from './RecipeEditor.tsx'

function recipePatch(recipe: Recipe, changes: Partial<Recipe>) {
  return {
    ...recipe,
    ...changes,
  }
}

export function CookingTimersStrip({
  timers,
  onToggle,
  onAddMinute,
  onReset,
  onDismiss,
  className = '',
}: {
  timers: ActiveCookingTimer[]
  onToggle: (key: string) => void
  onAddMinute: (key: string) => void
  onReset: (key: string) => void
  onDismiss: (key: string) => void
  className?: string
}) {
  if (timers.length === 0) return null
  const countAttr = timers.length === 1 ? '1' : timers.length === 2 ? '2' : timers.length === 3 ? '3' : 'many'

  return (
    <div
      className={`cook-timers-strip${className ? ` ${className}` : ''}`}
      data-count={countAttr}
      aria-label="Active cooking timers"
    >
      {timers.map((t) => {
        const pct = t.total > 0 ? Math.min(100, Math.max(0, Math.round(((t.total - t.remaining) / t.total) * 100))) : 100
        return (
          <div
            key={t.key}
            className={`cook-timer-tile${t.done ? ' is-done' : ''}${t.running ? ' is-running' : ''}`}
            role="status"
            aria-live="polite"
          >
            <div className="cook-timer-row">
              <div className="cook-timer-meta">
                <span className="cook-timer-label">
                  {t.done ? t.doneLabel : t.runningLabel}
                </span>
                <strong className="cook-timer-clock">
                  {t.done ? '0:00' : formatCountdown(t.remaining)}
                </strong>
              </div>
              <div className="cook-timer-actions">
                {!t.done ? (
                  <button
                    type="button"
                    className="pip-timer-btn is-primary"
                    onClick={() => onToggle(t.key)}
                  >
                    {t.running ? 'Pause' : 'Resume'}
                  </button>
                ) : (
                  <button
                    type="button"
                    className="pip-timer-btn is-primary"
                    onClick={() => onReset(t.key)}
                  >
                    Restart
                  </button>
                )}
                <button
                  type="button"
                  className="pip-timer-btn"
                  onClick={() => onAddMinute(t.key)}
                  aria-label="Add 1 minute"
                >
                  +1m
                </button>
                <button
                  type="button"
                  className="pip-timer-btn is-muted"
                  onClick={() => onDismiss(t.key)}
                  aria-label={`Dismiss ${t.runningLabel} timer`}
                >
                  ✕
                </button>
              </div>
            </div>
            <div className="pip-timer-bar" aria-hidden="true">
              <div className="pip-timer-bar-fill" style={{ width: `${pct}%` }} />
            </div>
          </div>
        )
      })}
    </div>
  )
}

export function CookingDrawer() {
  const api = useHousehold()
  const cooking = useCooking()
  const { activeRecipe: recipe, drawerState, timers, mode, focusStep, scale } = cooking

  const [confirmDelete, setConfirmDelete] = useState(false)
  const [planning, setPlanning] = useState(false)
  const [night, setNight] = useState(() => householdDateISO(new Date(), api.data?.household.timezone))
  const [planned, setPlanned] = useState('')
  const [pickingGroceries, setPickingGroceries] = useState(false)
  const [groceryNote, setGroceryNote] = useState<string | null>(null)
  const [editingRecipe, setEditingRecipe] = useState<Recipe | undefined>(undefined)

  // Real drag-to-minimize state on the top drawer handle
  const [dragY, setDragY] = useState(0)
  const [dragging, setDragging] = useState(false)
  const dragStartYRef = useRef<number | null>(null)
  const didDragRef = useRef(false)

  // Reset per-recipe transient UI panels when active recipe changes
  const recipeId = recipe?.id ?? null
  useEffect(() => {
    setConfirmDelete(false)
    setPlanning(false)
    setPlanned('')
    setPickingGroceries(false)
    setGroceryNote(null)
    setDragY(0)
    setDragging(false)
  }, [recipeId])

  // Lock body scroll only while the drawer is expanded
  useEffect(() => {
    if (drawerState !== 'open') return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prev
    }
  }, [drawerState])

  // Escape key minimizes if timers/cook mode active, otherwise closes cleanly (no history mutation!)
  useEffect(() => {
    if (drawerState !== 'open' || editingRecipe) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      if (timers.length > 0 || mode === 'cook') {
        cooking.minimizeDrawer()
      } else {
        cooking.closeDrawer()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [drawerState, editingRecipe, timers.length, mode, cooking])

  const plannedNights = useMemo(() => {
    if (!recipe || !api.data) return []
    return [...new Set(api.data.meals.filter((m) => m.recipeId === recipe.id).map((m) => m.date).sort())]
  }, [recipe, api.data])

  const stepsCount = useMemo(() => (recipe ? parseCardSteps(recipe.steps).length : 0), [recipe])

  if (typeof document === 'undefined') return null
  if (!recipe || drawerState === 'closed') {
    return editingRecipe ? (
      <RecipeEditor
        recipe={editingRecipe}
        open
        onClose={() => setEditingRecipe(undefined)}
        onSaved={(id) => {
          setEditingRecipe(undefined)
          if (id) cooking.openRecipe(id)
        }}
      />
    ) : null
  }

  const source = safeHttpUrl(recipe.sourceUrl)

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    dragStartYRef.current = e.clientY
    didDragRef.current = false
    setDragging(true)
    setDragY(0)
  }

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (dragStartYRef.current === null) return
    const delta = Math.max(0, e.clientY - dragStartYRef.current)
    if (delta > 6) didDragRef.current = true
    setDragY(delta)
  }

  const handlePointerEnd = () => {
    if (dragStartYRef.current === null) return
    const pulled = dragY
    const wasTap = !didDragRef.current
    dragStartYRef.current = null
    setDragging(false)
    setDragY(0)
    if (pulled >= 68 || wasTap) {
      cooking.minimizeDrawer()
    }
  }

  const handleBackdropClick = () => {
    if (timers.length > 0 || mode === 'cook') {
      cooking.minimizeDrawer()
    } else {
      cooking.closeDrawer()
    }
  }

  // MINIMIZED FLOATING DOCK BAR
  if (drawerState === 'minimized') {
    const hasDoneTimer = timers.some((t) => t.done)
    return createPortal(
      <div
        className={`cook-mini-dock${hasDoneTimer ? ' has-done-timer' : ''}`}
        role="region"
        aria-label={`Minimized recipe: ${recipe.title}`}
      >
        <button
          type="button"
          className="cook-mini-expand"
          onClick={() => cooking.expandDrawer()}
        >
          <span className="cook-mini-chevron" aria-hidden="true">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="18 15 12 9 6 15" />
            </svg>
          </span>
          {recipe.emoji && <span className="cook-mini-emoji" aria-hidden="true">{recipe.emoji}</span>}
          <span className="cook-mini-copy">
            <strong className="cook-mini-title">{recipe.title}</strong>
            <span className="cook-mini-sub">
              {mode === 'cook' && stepsCount > 0
                ? `Cook mode · Step ${Math.min(focusStep + 1, stepsCount)} of ${stepsCount}`
                : 'Tap to reopen recipe'}
            </span>
          </span>
          {timers.length > 0 && (
            <span className="cook-mini-timers">
              {timers.slice(0, 2).map((t) => (
                <span
                  key={t.key}
                  className={`cook-mini-timer-badge${t.done ? ' is-done' : t.running ? ' is-running' : ''}`}
                >
                  {t.done ? `✓ ${t.doneLabel}` : `${t.runningLabel} · ${formatCountdown(t.remaining)}`}
                </span>
              ))}
              {timers.length > 2 && (
                <span className="cook-mini-timer-badge">+{timers.length - 2}</span>
              )}
            </span>
          )}
        </button>
        <button
          type="button"
          className="cook-mini-close"
          onClick={() => cooking.closeDrawer()}
          aria-label="Close recipe"
          title="Close recipe"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
            <path d="M18 6 6 18M6 6l12 12" />
          </svg>
        </button>
      </div>,
      document.body,
    )
  }

  // EXPANDED SLIDE-UP DRAWER
  const isCookMode = mode === 'cook'
  const awakeTitle = cooking.keepAwake
    ? cooking.wakeLockStatus === 'unsupported'
      ? 'Browser blocked Wake Lock in this window'
      : 'Screen awake is ON — tap to turn off'
    : 'Tap to keep screen awake while cooking'

  return createPortal(
    <>
      <div className="cook-drawer-back" onClick={handleBackdropClick}>
        <div
          className={`cook-drawer${dragging ? ' is-dragging' : ''}${isCookMode ? ' is-cook-mode' : ''}`}
          role="dialog"
          aria-modal="true"
          aria-label={recipe.title}
          style={dragY > 0 ? { transform: `translateY(${dragY}px)` } : undefined}
          onClick={(e) => e.stopPropagation()}
        >
          {/* Real draggable + tappable drawer handle */}
          <div
            className="cook-drawer-handle-bar"
            role="button"
            tabIndex={0}
            aria-label="Slide down or tap to minimize recipe drawer"
            title="Drag down or click to minimize"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerEnd}
            onPointerCancel={handlePointerEnd}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                cooking.minimizeDrawer()
              }
            }}
          >
            <span className="cook-drawer-handle-pill" aria-hidden="true" />
          </div>

          {/* Non-scrolling top header: ultra-slim single line in Cook Mode, full recipe actions in Overview */}
          {isCookMode ? (
            <header className="cook-drawer-head is-cook-slim">
              <button
                type="button"
                className="cook-slim-back"
                onClick={() => cooking.setMode('overview')}
              >
                ← Overview
              </button>
              <span className="cook-slim-title">
                {recipe.emoji ? `${recipe.emoji} ` : ''}{recipe.title}
              </span>
              <div className="cook-drawer-head-right">
                <button
                  type="button"
                  className={`cook-slim-awake${cooking.keepAwake ? ' is-on' : ''}`}
                  aria-pressed={cooking.keepAwake}
                  onClick={() => cooking.toggleKeepAwake()}
                  title={awakeTitle}
                  aria-label={cooking.keepAwake ? 'Screen awake on' : 'Keep screen awake'}
                >
                  <span className="pip-awake-dot" aria-hidden="true" />
                  <span>{cooking.keepAwake ? 'Awake' : 'Awake'}</span>
                </button>
                <button
                  type="button"
                  className="cook-drawer-icon-btn"
                  onClick={() => cooking.minimizeDrawer()}
                  aria-label="Minimize drawer"
                  title="Minimize drawer"
                >
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <polyline points="6 9 12 15 18 9" />
                  </svg>
                </button>
                <button
                  type="button"
                  className="cook-drawer-icon-btn"
                  onClick={() => cooking.closeDrawer()}
                  aria-label="Close recipe"
                  title="Close recipe"
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
                    <path d="M18 6 6 18M6 6l12 12" />
                  </svg>
                </button>
              </div>
            </header>
          ) : (
            <header className="cook-drawer-head">
              <div className="recipe-reader-bar-left">
                <button
                  className={`recipe-heart ${recipe.favorite ? 'is-on' : ''}`}
                  type="button"
                  aria-pressed={recipe.favorite}
                  aria-label={recipe.favorite ? `Unfavorite ${recipe.title}` : `Favorite ${recipe.title}`}
                  onClick={() => api.saveRecipe(recipePatch(recipe, { favorite: !recipe.favorite }))}
                >
                  {recipe.favorite ? '♥' : '♡'}
                </button>
                <button
                  type="button"
                  className="chip recipe-bar-chip"
                  onClick={() => setEditingRecipe(recipe)}
                >
                  Edit
                </button>
                <button
                  type="button"
                  className={`chip recipe-bar-chip${recipe.isShared ? ' is-on' : ''}`}
                  aria-pressed={recipe.isShared}
                  onClick={() => api.saveRecipe(recipePatch(recipe, { isShared: !recipe.isShared }))}
                >
                  {recipe.isShared ? 'Shared' : 'Share'}
                </button>
                <button
                  type="button"
                  className={`chip recipe-bar-chip${planning || plannedNights.length > 0 ? ' is-on' : ''}`}
                  aria-expanded={planning}
                  onClick={() => {
                    setConfirmDelete(false)
                    setPlanning((v) => !v)
                  }}
                >
                  {planned
                    ? `✓ ${formatMonthDay(planned)}`
                    : plannedNights.length > 0
                      ? `Plan (${formatMonthDay(plannedNights[0])})`
                      : 'Plan'}
                </button>
                {source && (
                  <a className="chip recipe-bar-chip" href={source} target="_blank" rel="noreferrer">
                    Source ↗
                  </a>
                )}
              </div>

              <div className="cook-drawer-head-right">
                {confirmDelete ? (
                  <div className="recipe-inline-confirm">
                    <button
                      className="btn danger recipe-compact-btn"
                      type="button"
                      onClick={() => {
                        api.removeRecipe(recipe.id)
                        cooking.closeDrawer()
                      }}
                    >
                      Delete
                    </button>
                    <button className="text-btn" type="button" onClick={() => setConfirmDelete(false)}>
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    className="text-btn recipe-delete-link"
                    type="button"
                    onClick={() => {
                      setPlanning(false)
                      setConfirmDelete(true)
                    }}
                  >
                    Delete
                  </button>
                )}

                <button
                  type="button"
                  className="cook-drawer-icon-btn"
                  onClick={() => cooking.minimizeDrawer()}
                  aria-label="Minimize drawer"
                  title="Minimize drawer"
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <polyline points="6 9 12 15 18 9" />
                  </svg>
                </button>
                <button
                  type="button"
                  className="cook-drawer-icon-btn"
                  onClick={() => cooking.closeDrawer()}
                  aria-label="Close recipe"
                  title="Close recipe"
                >
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
                    <path d="M18 6 6 18M6 6l12 12" />
                  </svg>
                </button>
              </div>
            </header>
          )}

          {/* Compact expandable Plan bar (Overview only) */}
          {!isCookMode && planning && (
            <div className="cook-drawer-subbar">
              <form
                className="recipe-plan-inline"
                onSubmit={(event) => {
                  event.preventDefault()
                  const err = api.planRecipe(recipe.id, night)
                  if (!err) {
                    setPlanned(night)
                    setPlanning(false)
                  }
                }}
              >
                <input type="date" aria-label="Plan for date" value={night} onChange={(event) => setNight(event.target.value)} />
                <button className="btn btn-accent recipe-compact-btn" type="submit">Add to meal plan</button>
                <button className="text-btn" type="button" onClick={() => setPlanning(false)}>Cancel</button>
              </form>
            </div>
          )}

          {/* Pinned Sticky Top Timers Bar — ALWAYS visible above instructions, zero overlap */}
          {timers.length > 0 && (
            <div className="cook-sticky-timers-wrap">
              <CookingTimersStrip
                timers={timers}
                onToggle={cooking.toggleTimerRunning}
                onAddMinute={cooking.addTimerMinute}
                onReset={cooking.resetTimer}
                onDismiss={cooking.dismissTimer}
              />
            </div>
          )}

          {/* Drawer Content (zero-scroll flex fit in Cook Mode, scrollable in Overview) */}
          <div className={`cook-drawer-body${isCookMode ? ' is-cook-body' : ''}`}>
            <div className={`stack recipe-reader-shell${isCookMode ? ' is-cook-shell' : ''}`}>
              {!isCookMode && planned && !planning && (
                <p className="pip-grocery-toast" style={{ margin: 0 }}>✓ Planned for {formatMonthDay(planned)}</p>
              )}

              <PipCard
                recipe={recipe}
                externalSession
                onRequestGroceryPicker={recipe.ingredients.length > 0 ? () => setPickingGroceries((v) => !v) : undefined}
              />

              {!isCookMode && pickingGroceries && recipe.ingredients.length > 0 && (
                <IngredientGroceryPicker
                  recipe={recipe}
                  scale={scale}
                  onCancel={() => setPickingGroceries(false)}
                  onConfirm={(indices) => {
                    api.addIngredientsToGroceries(recipe.id, scale, indices)
                    setRecipeScale(recipe.id, scale)
                    setPickingGroceries(false)
                    setGroceryNote(
                      scale === 1
                        ? `Added ${indices.length} ingredients to groceries.`
                        : `Added ${indices.length} ingredients (${scale}× scale) to groceries.`,
                    )
                  }}
                />
              )}

              {!isCookMode && groceryNote && <p className="pip-grocery-toast">{groceryNote}</p>}
              {!isCookMode && <RecipeImage path={recipe.photoPath} alt={`${recipe.title} original card`} />}
              {!isCookMode && recipe.photoPath && <p className="pip-original-label">Original card</p>}
            </div>
          </div>
        </div>
      </div>

      {editingRecipe && (
        <RecipeEditor
          recipe={editingRecipe}
          open
          onClose={() => setEditingRecipe(undefined)}
          onSaved={(id) => {
            setEditingRecipe(undefined)
            if (id) cooking.openRecipe(id)
          }}
        />
      )}
    </>,
    document.body,
  )
}
