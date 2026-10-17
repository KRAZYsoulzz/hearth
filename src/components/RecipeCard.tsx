import { useEffect, useState } from 'react'
import { recipePhotoUrl } from '../lib/supabase.ts'
import { recipeTiming, safeHttpUrl } from '../schedule.ts'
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
  if (!src) return <div className="recipe-photo placeholder" aria-hidden="true">♡</div>
  return <img className="recipe-photo" src={src} alt={alt} />
}

export function RecipeCard({ recipe, onEdit }: { recipe: Recipe; onEdit: () => void }) {
  const api = useHousehold()
  const source = safeHttpUrl(recipe.sourceUrl)
  const timing = recipeTiming(recipe)
  const steps = recipe.steps.split('\n').map((line) => line.trim()).filter(Boolean)
  return (
    <article className="recipe-card">
      <RecipeImage path={recipe.photoPath} alt="" />
      <div>
        <p className="kicker">Recipe</p>
        <h3>{recipe.title}</h3>
        {timing && <p className="recipe-meta">{timing}</p>}
      </div>
      {recipe.ingredients.length > 0 && (
        <ul className="recipe-list">
          {recipe.ingredients.map((item) => <li key={item}>{item}</li>)}
        </ul>
      )}
      {steps.length > 0 && (
        <ol className="recipe-list">
          {steps.map((step) => <li key={step}>{step}</li>)}
        </ol>
      )}
      {source && <a href={source} target="_blank" rel="noreferrer">Source</a>}
      <div className="row-actions">
        <button className="text-btn" type="button" onClick={onEdit}>Edit recipe</button>
        <button className="text-btn" type="button" onClick={() => api.addIngredientsToGroceries(recipe.id)}>Add ingredients</button>
      </div>
    </article>
  )
}

export function RecipeSheet({ meal, recipe, onClose }: { meal: Meal; recipe: Recipe | null; onClose: () => void }) {
  const api = useHousehold()
  const [recipeId] = useState(recipe?.id ?? crypto.randomUUID())
  const [title, setTitle] = useState(recipe?.title ?? meal.title)
  const [ingredients, setIngredients] = useState(recipe?.ingredients.join('\n') ?? '')
  const [steps, setSteps] = useState(recipe?.steps ?? '')
  const [prep, setPrep] = useState(recipe?.prepMinutes?.toString() ?? '')
  const [cook, setCook] = useState(recipe?.cookMinutes?.toString() ?? '')
  const [servings, setServings] = useState(recipe?.servings?.toString() ?? '')
  const [sourceUrl, setSourceUrl] = useState(recipe?.sourceUrl ?? '')
  const photoPath = recipe?.photoPath ?? ''
  const [preview, setPreview] = useState<string | null>(null)
  const [file, setFile] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<string | null>(null)

  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview)
  }, [preview])

  return (
    <Sheet open title={recipe ? 'Recipe card' : 'Add a recipe'} onClose={onClose}>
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
              mealId: meal.id,
              title,
              ingredients: ingredients.split('\n'),
              steps,
              prepMinutes: numOrNull(prep),
              cookMinutes: numOrNull(cook),
              servings: numOrNull(servings),
              sourceUrl,
              photoPath: nextPhoto,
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
        <label>Title
          <input value={title} onChange={(event) => setTitle(event.target.value)} />
        </label>
        <label>Ingredients, one per line
          <textarea rows={5} value={ingredients} onChange={(event) => setIngredients(event.target.value)} placeholder={'1 can tomato soup\nbutter'} />
        </label>
        <label>Steps
          <textarea rows={5} value={steps} onChange={(event) => setSteps(event.target.value)} placeholder="One step per line" />
        </label>
        <div className="split-fields">
          <label>Prep minutes
            <input inputMode="numeric" value={prep} onChange={(event) => setPrep(event.target.value)} />
          </label>
          <label>Cook minutes
            <input inputMode="numeric" value={cook} onChange={(event) => setCook(event.target.value)} />
          </label>
        </div>
        <label>Servings
          <input inputMode="numeric" value={servings} onChange={(event) => setServings(event.target.value)} />
        </label>
        <label>Source link
          <input value={sourceUrl} onChange={(event) => setSourceUrl(event.target.value)} placeholder="https://" inputMode="url" />
        </label>
        <label>Photo
          <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={(event) => {
            const next = event.target.files?.[0] ?? null
            setFile(next)
            setPreview((current) => {
              if (current) URL.revokeObjectURL(current)
              return next ? URL.createObjectURL(next) : null
            })
          }} />
        </label>
        {preview ? <img className="recipe-photo" src={preview} alt="" /> : <RecipeImage path={photoPath} alt="" />}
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

function directPhoto(path: string): string | null {
  if (!path) return null
  if (path.startsWith('data:') || path.startsWith('http://') || path.startsWith('https://')) return path
  return null
}

function numOrNull(value: string): number | null {
  if (!value.trim()) return null
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : null
}
