import { useEffect, useState } from 'react'
import { recipePhotoUrl } from '../lib/supabase.ts'
import { cookChip, parseCardSteps, prepChip, proteinChip, richParts, servingsChip, type RichPart } from '../recipeStyle.ts'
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

export function RecipeCard({ recipe }: { recipe: Recipe; onEdit?: () => void }) {
  const api = useHousehold()
  const source = safeHttpUrl(recipe.sourceUrl)
  const [note, setNote] = useState<string | null>(null)
  return (
    <div className="pip-wrap">
      <PipCard recipe={recipe} />
      <RecipeImage path={recipe.photoPath} alt={`${recipe.title} original card`} />
      {recipe.photoPath && <p className="pip-original-label">Original card</p>}
      {source && <a href={source} target="_blank" rel="noreferrer">Source</a>}
      {note && <p className="recipe-meta">{note}</p>}
      <div className="row-actions">
        <button
          type="button"
          className={`chip ${recipe.isShared ? 'is-on' : ''}`}
          aria-pressed={recipe.isShared}
          onClick={() => api.saveRecipe({ ...recipe, isShared: !recipe.isShared })}
        >
          {recipe.isShared ? '🌐 Shared with family' : '🌐 Share with family'}
        </button>
        <button
          className="text-btn"
          type="button"
          onClick={() => {
            api.addIngredientsToGroceries(recipe.id)
            setNote('Ingredients went on the grocery list.')
          }}
        >
          Add ingredients
        </button>
      </div>
    </div>
  )
}

export function PipCard({ recipe }: { recipe: Recipe }) {
  const api = useHousehold()
  const assistant = api.data?.household.assistantName ?? 'House Pip'
  const prep = prepChip(recipe.prepMinutes)
  const cook = cookChip(recipe.cookMinutes, recipe.timingLabel)
  const portions = servingsChip(recipe.servings, recipe.servingsLabel)
  const protein = proteinChip(recipe.proteinNote)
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
      {(prep || cook || portions || protein) && (
        <div className="pip-chips">
          {prep && <span className="pip-chip">{prep}</span>}
          {cook && <span className="pip-chip">{cook}</span>}
          {portions && <span className="pip-chip">{portions.startsWith('🍽') ? portions : `🍽 ${portions}`}</span>}
          {protein && <span className="pip-chip protein">💪 {protein}</span>}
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
          <div className="section-row" style={{ margin: '0 0 6px' }}>
            <h4 style={{ margin: 0 }}>🛒 Ingredients</h4>
            <span className="meta" style={{ fontSize: '0.75rem' }}>Tap to check off</span>
          </div>
          <ul className="pip-ings" style={{ listStyle: 'none', paddingLeft: 0 }}>
            {recipe.ingredients.map((item, index) => {
              const isChecked = checkedIngredients.has(index)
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
                  <span><Rich text={item} /></span>
                </li>
              )
            })}
          </ul>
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
        <PipCard recipe={recipe} />
        <RecipeImage path={recipe.photoPath} alt={`${recipe.title} original card`} />
        {recipe.photoPath && <p className="pip-original-label">Original card</p>}
        {source && <a href={source} target="_blank" rel="noreferrer">Source</a>}
        {note && <p className="recipe-meta">{note}</p>}
        <div className="row-actions">
          <button
            className="btn"
            type="button"
            onClick={() => {
              api.addIngredientsToGroceries(recipe.id)
              setNote('Ingredients went on the grocery list.')
            }}
          >
            Add ingredients to groceries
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
