import { useEffect, useRef, useState } from 'react'
import { formatMonthDay } from '../dates.ts'
import { cookChip, prepChip, proteinLabel } from '../recipeStyle.ts'
import type { Recipe } from '../types.ts'
import { Sheet } from './bits.tsx'

function pickNext(pool: Recipe[], excludeId?: string | null): Recipe | null {
  if (pool.length === 0) return null
  if (pool.length === 1) return pool[0]
  const candidates = excludeId ? pool.filter((r) => r.id !== excludeId) : pool
  const list = candidates.length > 0 ? candidates : pool
  return list[Math.floor(Math.random() * list.length)] ?? pool[0]
}

export function DinnerRouletteSheet({
  open,
  recipes,
  plannedIds,
  targetDate,
  onPlan,
  onOpenRecipe,
  onClose,
}: {
  open: boolean
  recipes: Recipe[]
  plannedIds: Set<string>
  targetDate: string
  onPlan: (recipe: Recipe, date: string) => void
  onOpenRecipe?: (recipe: Recipe) => void
  onClose: () => void
}) {
  const dinners = recipes.filter((r) => r.kind === 'dinner')
  const basePool = dinners.length > 0 ? dinners : recipes
  const unplanned = basePool.filter((r) => !plannedIds.has(r.id))
  const pool = unplanned.length > 0 ? unplanned : basePool

  const [picked, setPicked] = useState<Recipe | null>(null)
  const [spinning, setSpinning] = useState(false)
  const [plannedDone, setPlannedDone] = useState(false)
  const timerRef = useRef<number | null>(null)
  const poolRef = useRef(pool)
  poolRef.current = pool

  const runSpin = (excludeId?: string | null) => {
    const currentPool = poolRef.current
    if (currentPool.length === 0) return
    if (timerRef.current) window.clearTimeout(timerRef.current)
    setPlannedDone(false)
    setSpinning(true)

    const finalPick = pickNext(currentPool, excludeId)
    if (currentPool.length === 1) {
      setPicked(finalPick)
      setSpinning(false)
      return
    }

    const delays = [55, 65, 80, 95, 115, 140, 175]
    let step = 0
    const tick = () => {
      if (step < delays.length) {
        const preview = currentPool[Math.floor(Math.random() * currentPool.length)] ?? currentPool[0]
        setPicked(preview)
        navigator.vibrate?.(5)
        const delay = delays[step]
        step += 1
        timerRef.current = window.setTimeout(tick, delay)
      } else {
        setPicked(finalPick)
        setSpinning(false)
        navigator.vibrate?.(16)
      }
    }
    tick()
  }

  useEffect(() => {
    if (!open) {
      if (timerRef.current) window.clearTimeout(timerRef.current)
      return
    }
    runSpin(null)
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current)
    }
  }, [open])

  const prep = picked ? prepChip(picked.prepMinutes) : null
  const cook = picked ? cookChip(picked.cookMinutes, picked.timingLabel) : null
  const protein = picked ? proteinLabel(picked.proteinNote) : null

  return (
    <Sheet open={open} title="What's for dinner?" onClose={onClose}>
      <div className="stack roulette-wrap">
        {picked ? (
          <div className={`roulette-stage${spinning ? ' is-spinning' : ' is-landed'}`}>
            <span className="roulette-emoji" aria-hidden="true">
              {picked.emoji || (picked.kind === 'treat' ? '🍨' : '🍽️')}
            </span>
            <h3 className="roulette-title">{picked.title}</h3>
            {picked.subtitle && <p className="roulette-sub">{picked.subtitle}</p>}
            <div className="roulette-pills">
              {prep && <span>{prep}</span>}
              {cook && <span>{cook}</span>}
              {protein && <span>💪 {protein}</span>}
              {!plannedIds.has(picked.id) && <span className="is-fresh">Fresh this week</span>}
            </div>
          </div>
        ) : (
          <p className="meta" style={{ textAlign: 'center', padding: '20px 0' }}>
            Add a few recipes first to spin!
          </p>
        )}

        {plannedDone && picked && (
          <p className="pip-grocery-toast" style={{ textAlign: 'center' }}>
            ✓ Planned for {formatMonthDay(targetDate)}
          </p>
        )}

        <div className="roulette-actions">
          {picked && !plannedDone && (
            <button
              type="button"
              className="btn btn-accent"
              disabled={spinning}
              onClick={() => {
                onPlan(picked, targetDate)
                setPlannedDone(true)
                navigator.vibrate?.(14)
              }}
            >
              Plan for {formatMonthDay(targetDate)}
            </button>
          )}
          <div className="roulette-secondary-row">
            <button
              type="button"
              className="btn secondary"
              disabled={spinning || pool.length <= 1}
              onClick={() => runSpin(picked?.id)}
            >
              🎲 Spin again
            </button>
            {picked && onOpenRecipe && (
              <button
                type="button"
                className="btn secondary"
                disabled={spinning}
                onClick={() => {
                  onClose()
                  onOpenRecipe(picked)
                }}
              >
                Open recipe
              </button>
            )}
          </div>
        </div>
      </div>
    </Sheet>
  )
}
