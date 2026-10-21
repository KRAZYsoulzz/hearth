import { useEffect, useState } from 'react'
import { recipePhotoUrl } from '../lib/supabase.ts'
import { PIP_FOOTER, cookChip, parseCardSteps, prepChip, proteinChip, richParts, servingsChip, type RichPart } from '../recipeStyle.ts'
import { safeHttpUrl } from '../schedule.ts'
import { useHousehold } from '../state/HouseholdContext.tsx'
import type { Meal, Recipe, RecipeKind } from '../types.ts'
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

export function RecipeCard({ recipe, onEdit }: { recipe: Recipe; onEdit: () => void }) {
  const api = useHousehold()
  const source = safeHttpUrl(recipe.sourceUrl)
  return (
    <div className="pip-wrap">
      <PipCard recipe={recipe} />
      <RecipeImage path={recipe.photoPath} alt={`${recipe.title} original card`} />
      {recipe.photoPath && <p className="pip-original-label">Original card</p>}
      {source && <a href={source} target="_blank" rel="noreferrer">Source</a>}
      <div className="row-actions">
        <button className="text-btn" type="button" onClick={onEdit}>Edit recipe</button>
        <button className="text-btn" type="button" onClick={() => api.addIngredientsToGroceries(recipe.id)}>Add ingredients</button>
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
      {recipe.ingredients.length > 0 && (
        <section className="pip-panel">
          <h4>🛒 Ingredients</h4>
          <ul className="pip-ings">
            {recipe.ingredients.map((item) => <li key={item}><Rich text={item} /></li>)}
          </ul>
        </section>
      )}
      {steps.length > 0 && (
        <section className="pip-panel">
          <h4>👩‍🍳 Steps</h4>
          <ol className="pip-steps">
            {steps.map((step, index) => (
              <li key={`${step.kind}-${step.body}`} className={step.kind === 'step' ? undefined : 'pip-pull'}>
                <span className="pip-n">{step.kind === 'tip' ? '✨' : index + 1}</span>
                <div>
                  {step.kind === 'pull' && <><b>✋ Special portion pull</b><br /></>}
                  {step.kind === 'tip' && <><b>Fun tip!</b><br /></>}
                  <Rich text={step.body} />
                </div>
              </li>
            ))}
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

export function RecipeSheet({ meal, recipe, onClose }: { meal?: Meal | null; recipe: Recipe | null; onClose: () => void }) {
  const api = useHousehold()
  const [recipeId] = useState(recipe?.id ?? crypto.randomUUID())
  const [title, setTitle] = useState(recipe?.title ?? meal?.title ?? '')
  const [kind, setKind] = useState<RecipeKind>(recipe?.kind ?? 'dinner')
  const [subtitle, setSubtitle] = useState(recipe?.subtitle ?? '')
  const [emoji, setEmoji] = useState(recipe?.emoji ?? '')
  const [ingredients, setIngredients] = useState(recipe?.ingredients.join('\n') ?? '')
  const [steps, setSteps] = useState(recipe?.steps ?? '')
  const [prep, setPrep] = useState(recipe?.prepMinutes?.toString() ?? '')
  const [cook, setCook] = useState(recipe?.cookMinutes?.toString() ?? '')
  const [servings, setServings] = useState(recipe?.servings?.toString() ?? '')
  const [servingsLabel, setServingsLabel] = useState(recipe?.servingsLabel ?? '')
  const [proteinNote, setProteinNote] = useState(recipe?.proteinNote ?? '')
  const [timingLabel, setTimingLabel] = useState(recipe?.timingLabel ?? '')
  const [footer, setFooter] = useState(recipe?.footer ?? '')
  const [sourceUrl, setSourceUrl] = useState(recipe?.sourceUrl ?? '')
  const [isShared, setIsShared] = useState(recipe?.isShared ?? false)
  const photoPath = recipe?.photoPath ?? ''
  const [preview, setPreview] = useState<string | null>(null)
  const [file, setFile] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<string | null>(null)

  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview)
  }, [preview])

  const draft = draftRecipe({
    id: recipeId,
    title,
    subtitle,
    emoji,
    ingredients,
    steps,
    prep,
    cook,
    servings,
    servingsLabel,
    proteinNote,
    timingLabel,
    footer,
    sourceUrl,
    photoPath: preview || photoPath,
    kind,
    favorite: recipe?.favorite ?? false,
    isShared,
  })

  return (
    <Sheet open title={recipe ? recipe.title : 'Add a recipe'} hideTitle={Boolean(recipe)} onClose={onClose}>
      <form className="stack" onSubmit={(event) => {
        event.preventDefault()
        if (busy) return
        setBusy(true)
        setNote(null)
        void (async () => {
          try {
            let nextPhoto = photoPath
            if (file) nextPhoto = await api.uploadRecipePhoto(recipeId, file)
            const error = api.saveRecipe({
              id: recipeId,
              mealId: meal?.id,
              title,
              subtitle,
              emoji,
              ingredients: ingredients.split('\n'),
              steps,
              prepMinutes: numOrNull(prep),
              cookMinutes: numOrNull(cook),
              servings: numOrNull(servings),
              servingsLabel,
              proteinNote,
              timingLabel,
              footer,
              sourceUrl,
              photoPath: nextPhoto,
              kind,
              favorite: recipe?.favorite ?? false,
              isShared,
            })
            if (error) {
              setBusy(false)
              return
            }
            onClose()
          } catch {
            setBusy(false)
          }
        })()
      }}>
        <PipCard recipe={draft} />
        <div className="chips" role="group" aria-label="Kind of recipe">
          <button type="button" className="chip" aria-pressed={kind === 'dinner'} onClick={() => setKind('dinner')}>Dinner</button>
          <button type="button" className="chip" aria-pressed={kind === 'treat'} onClick={() => setKind('treat')}>Treat</button>
        </div>
        <label className="checkline" style={{ margin: '6px 0 10px', padding: '10px 14px', background: isShared ? 'var(--accent-tint, rgba(224,122,76,0.12))' : 'rgba(0,0,0,0.03)', border: isShared ? '1px solid var(--accent, #e07a4c)' : '1px solid var(--border, #ddd)', borderRadius: '10px' }}>
          <input
            type="checkbox"
            checked={isShared}
            onChange={(event) => setIsShared(event.target.checked)}
          />
          <span style={{ fontWeight: 500 }}>🌐 Share recipe with all family hearths</span>
        </label>
        {isShared && (
          <p className="hint" style={{ marginTop: '-4px', marginBottom: '10px', fontSize: '0.82rem' }}>
            Portion pulls (like Dad’s bowl) and person-specific ingredient notes are automatically stripped for other hearths. Family favorite tips remain intact!
          </p>
        )}
        <label>Emoji
          <input value={emoji} onChange={(event) => setEmoji(event.target.value)} maxLength={16} placeholder="🍗" />
        </label>
        <label>Title
          <input value={title} onChange={(event) => setTitle(event.target.value)} />
        </label>
        <label>Subtitle
          <input value={subtitle} onChange={(event) => setSubtitle(event.target.value)} maxLength={80} placeholder="with protein pasta" />
        </label>
        <div className="split-fields">
          <label>Prep minutes
            <input inputMode="numeric" value={prep} onChange={(event) => setPrep(event.target.value)} />
          </label>
          <label>Cook minutes
            <input inputMode="numeric" value={cook} onChange={(event) => setCook(event.target.value)} />
          </label>
        </div>
        <label>Cook chip, if it is not “Cook N min”
          <input value={timingLabel} onChange={(event) => setTimingLabel(event.target.value)} maxLength={40} placeholder="Freeze 6 hr" />
        </label>
        <label>Portions chip
          <input value={servingsLabel} onChange={(event) => setServingsLabel(event.target.value)} maxLength={80} placeholder="6 adult portions (dinner + leftovers)" />
        </label>
        <label>Servings number
          <input inputMode="numeric" value={servings} onChange={(event) => setServings(event.target.value)} />
        </label>
        <label>Protein chip
          <input value={proteinNote} onChange={(event) => setProteinNote(event.target.value)} maxLength={80} placeholder="~50 g protein/adult serving (estimate)" />
        </label>
        <label>Ingredients, one per line
          <textarea rows={5} value={ingredients} onChange={(event) => setIngredients(event.target.value)} placeholder={'2 boxes protein pasta *or regular fettuccine*\n12 oz frozen broccoli *(girls only)*'} />
        </label>
        <label>Steps, one per line
          <textarea rows={6} value={steps} onChange={(event) => setSteps(event.target.value)} placeholder={'Boil a big pot of salted water.\nPULL|Scoop Dad\'s bowl out now.\nTIP|Swirl in a spoon of yogurt.'} />
        </label>
        <p className="hint">Wrap a note in *asterisks* for italics. Start a step with PULL| for Dad’s portion, or TIP| for a fun tip.</p>
        <label>Footer
          <input value={footer} onChange={(event) => setFooter(event.target.value)} maxLength={120} placeholder={PIP_FOOTER} />
        </label>
        <label>Source link
          <input value={sourceUrl} onChange={(event) => setSourceUrl(event.target.value)} placeholder="https://" inputMode="url" />
        </label>
        <label>Original card image
          <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={(event) => {
            const next = event.target.files?.[0] ?? null
            setFile(next)
            setPreview((current) => {
              if (current) URL.revokeObjectURL(current)
              return next ? URL.createObjectURL(next) : null
            })
          }} />
        </label>
        {preview ? <img className="pip-original-img" src={preview} alt="" /> : <RecipeImage path={photoPath} alt="" />}
        {note && <p className="recipe-meta">{note}</p>}
        {api.error && <p className="form-error">{api.error}</p>}
        <div className="row-actions">
          <button className="btn" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save recipe'}</button>
          {recipe && (
            <button className="text-btn" type="button" onClick={() => {
              api.addIngredientsToGroceries(recipe.id)
              setNote('Ingredients went on the grocery list.')
            }}>Add ingredients</button>
          )}
        </div>
        {recipe && (
          <button className="btn danger" type="button" onClick={() => { api.removeRecipe(recipe.id); onClose() }}>Remove recipe</button>
        )}
      </form>
    </Sheet>
  )
}

function draftRecipe(input: {
  id: string
  title: string
  subtitle: string
  emoji: string
  ingredients: string
  steps: string
  prep: string
  cook: string
  servings: string
  servingsLabel: string
  proteinNote: string
  timingLabel: string
  footer: string
  sourceUrl: string
  photoPath: string
  kind: RecipeKind
  favorite: boolean
  isShared?: boolean
}): Recipe {
  return {
    id: input.id,
    title: input.title.trim() || 'Recipe',
    subtitle: input.subtitle,
    emoji: input.emoji,
    ingredients: input.ingredients.split('\n').map((item) => item.trim()).filter(Boolean),
    steps: input.steps,
    prepMinutes: numOrNull(input.prep),
    cookMinutes: numOrNull(input.cook),
    servings: numOrNull(input.servings),
    servingsLabel: input.servingsLabel,
    proteinNote: input.proteinNote,
    timingLabel: input.timingLabel,
    footer: input.footer,
    sourceUrl: input.sourceUrl,
    photoPath: input.photoPath,
    kind: input.kind,
    favorite: input.favorite,
    isShared: Boolean(input.isShared),
  }
}

function directPhoto(path: string): string | null {
  if (!path) return null
  if (path.startsWith('data:') || path.startsWith('blob:') || path.startsWith('http://') || path.startsWith('https://')) return path
  return null
}

function numOrNull(value: string): number | null {
  if (!value.trim()) return null
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : null
}
