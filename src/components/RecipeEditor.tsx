import { useEffect, useState } from 'react'
import { useHousehold } from '../state/HouseholdContext.tsx'
import type { Recipe, RecipeKind } from '../types.ts'
import { Sheet } from './bits.tsx'
import { RecipeImage } from './RecipeCard.tsx'

export function RecipeEditor({
  recipe,
  open,
  onClose,
  onSaved,
}: {
  recipe?: Recipe | null
  open: boolean
  onClose: () => void
  onSaved?: (recipeId: string) => void
}) {
  const api = useHousehold()

  const [title, setTitle] = useState('')
  const [subtitle, setSubtitle] = useState('')
  const [emoji, setEmoji] = useState('')
  const [kind, setKind] = useState<RecipeKind>('dinner')
  const [prepMinutes, setPrepMinutes] = useState<string>('')
  const [cookMinutes, setCookMinutes] = useState<string>('')
  const [timingLabel, setTimingLabel] = useState('')
  const [servings, setServings] = useState<string>('')
  const [servingsLabel, setServingsLabel] = useState('')
  const [proteinNote, setProteinNote] = useState('')

  // Nutrition fields
  const [calories, setCalories] = useState<string>('')
  const [proteinG, setProteinG] = useState<string>('')
  const [carbsG, setCarbsG] = useState<string>('')
  const [fatG, setFatG] = useState<string>('')
  const [fiberG, setFiberG] = useState<string>('')
  const [sugarG, setSugarG] = useState<string>('')
  const [sodiumMg, setSodiumMg] = useState<string>('')

  const [ingredientsText, setIngredientsText] = useState('')
  const [steps, setSteps] = useState('')
  const [footer, setFooter] = useState('')
  const [sourceUrl, setSourceUrl] = useState('')
  const [photoPath, setPhotoPath] = useState('')
  const [uploadingPhoto, setUploadingPhoto] = useState(false)
  const [draftId, setDraftId] = useState(() => recipe?.id ?? crypto.randomUUID())
  const [isShared, setIsShared] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setError(null)
    setUploadingPhoto(false)
    setDraftId(recipe?.id ?? crypto.randomUUID())
    if (recipe) {
      setTitle(recipe.title || '')
      setSubtitle(recipe.subtitle || '')
      setEmoji(recipe.emoji || '')
      setKind(recipe.kind || 'dinner')
      setPrepMinutes(recipe.prepMinutes != null ? String(recipe.prepMinutes) : '')
      setCookMinutes(recipe.cookMinutes != null ? String(recipe.cookMinutes) : '')
      setTimingLabel(recipe.timingLabel || '')
      setServings(recipe.servings != null ? String(recipe.servings) : '')
      setServingsLabel(recipe.servingsLabel || '')
      setProteinNote(recipe.proteinNote || '')

      setCalories(recipe.calories != null ? String(recipe.calories) : '')
      setProteinG(recipe.proteinG != null ? String(recipe.proteinG) : '')
      setCarbsG(recipe.carbsG != null ? String(recipe.carbsG) : '')
      setFatG(recipe.fatG != null ? String(recipe.fatG) : '')
      setFiberG(recipe.fiberG != null ? String(recipe.fiberG) : '')
      setSugarG(recipe.sugarG != null ? String(recipe.sugarG) : '')
      setSodiumMg(recipe.sodiumMg != null ? String(recipe.sodiumMg) : '')

      setIngredientsText((recipe.ingredients || []).join('\n'))
      setSteps(recipe.steps || '')
      setFooter(recipe.footer || '')
      setSourceUrl(recipe.sourceUrl || '')
      setPhotoPath(recipe.photoPath || '')
      setIsShared(Boolean(recipe.isShared))
    } else {
      setTitle('')
      setSubtitle('')
      setEmoji('🍽')
      setKind('dinner')
      setPrepMinutes('')
      setCookMinutes('')
      setTimingLabel('')
      setServings('')
      setServingsLabel('')
      setProteinNote('')

      setCalories('')
      setProteinG('')
      setCarbsG('')
      setFatG('')
      setFiberG('')
      setSugarG('')
      setSodiumMg('')

      setIngredientsText('')
      setSteps('')
      setFooter('')
      setSourceUrl('')
      setPhotoPath('')
      setIsShared(false)
    }
  }, [open, recipe])

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setError(null)
    setUploadingPhoto(true)
    try {
      const uploaded = await api.uploadRecipePhoto(draftId, file)
      setPhotoPath(uploaded)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not upload photo.')
    } finally {
      setUploadingPhoto(false)
      e.target.value = ''
    }
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)

    const ingredients = ingredientsText
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)

    const parseNum = (val: string) => {
      const trimmed = val.trim()
      if (!trimmed) return null
      const n = Number(trimmed)
      return Number.isNaN(n) ? null : n
    }

    const payload = {
      id: recipe?.id ?? draftId,
      title,
      subtitle,
      emoji,
      kind,
      prepMinutes: parseNum(prepMinutes),
      cookMinutes: parseNum(cookMinutes),
      timingLabel,
      servings: parseNum(servings),
      servingsLabel,
      proteinNote,

      calories: parseNum(calories),
      proteinG: parseNum(proteinG),
      carbsG: parseNum(carbsG),
      fatG: parseNum(fatG),
      fiberG: parseNum(fiberG),
      sugarG: parseNum(sugarG),
      sodiumMg: parseNum(sodiumMg),

      ingredients,
      steps,
      footer,
      sourceUrl,
      photoPath,
      favorite: recipe?.favorite ?? false,
      isShared,
    }

    const err = api.saveRecipe(payload)
    if (err) {
      setError(err)
      return
    }

    onSaved?.(payload.id)
    onClose()
  }

  return (
    <Sheet open={open} title={recipe ? 'Edit Recipe' : 'New Recipe'} onClose={onClose}>
      <form className="stack" onSubmit={handleSubmit} style={{ gap: '14px', paddingBottom: '24px' }}>
        {error && <p className="error">{error}</p>}

        <div className="split-fields" style={{ gridTemplateColumns: '70px 1fr' }}>
          <label>
            Emoji
            <input value={emoji} onChange={(e) => setEmoji(e.target.value)} placeholder="🍲" maxLength={8} />
          </label>
          <label>
            Title
            <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Honey Mustard Chicken" required />
          </label>
        </div>

        <label>
          Subtitle
          <input value={subtitle} onChange={(e) => setSubtitle(e.target.value)} placeholder="Crispy chicken thighs with tangy glaze" />
        </label>

        <div className="split-fields">
          <label>
            Type
            <select value={kind} onChange={(e) => setKind(e.target.value as RecipeKind)}>
              <option value="dinner">Dinner</option>
              <option value="treat">Treat / Dessert</option>
            </select>
          </label>
          <label>
            Servings
            <input type="number" min={1} max={99} value={servings} onChange={(e) => setServings(e.target.value)} placeholder="4" />
          </label>
        </div>

        <div className="split-fields">
          <label>
            Prep Time (min)
            <input type="number" min={0} max={1440} value={prepMinutes} onChange={(e) => setPrepMinutes(e.target.value)} placeholder="15" />
          </label>
          <label>
            Cook Time (min)
            <input type="number" min={0} max={1440} value={cookMinutes} onChange={(e) => setCookMinutes(e.target.value)} placeholder="30" />
          </label>
        </div>

        <label>
          Ingredients (one per line)
          <textarea
            rows={5}
            value={ingredientsText}
            onChange={(e) => setIngredientsText(e.target.value)}
            placeholder={"2 lbs chicken thighs\n2 tbsp honey\n1 tbsp dijon mustard"}
          />
        </label>

        <label>
          Steps (one per line)
          <textarea
            rows={5}
            value={steps}
            onChange={(e) => setSteps(e.target.value)}
            placeholder={"Preheat oven to 400°F.\nPULL|Set aside plain portion.\nBake 25–30 min until golden."}
          />
        </label>

        {/* Collapsible Nutrition Section */}
        <details className="recipe-editor-details" open={Boolean(calories || proteinG || carbsG || fatG)}>
          <summary>
            <span>Nutrition (optional)</span>
            {(calories || proteinG) && (
              <span className="settings-badge">
                {[calories ? `${calories} cal` : '', proteinG ? `${proteinG}g P` : ''].filter(Boolean).join(' · ')}
              </span>
            )}
          </summary>
          <div className="stack" style={{ gap: '10px', paddingTop: '10px' }}>
            <div className="split-fields">
              <label>
                Calories
                <input type="number" min={0} max={10000} value={calories} onChange={(e) => setCalories(e.target.value)} placeholder="450" />
              </label>
              <label>
                Protein (g)
                <input type="number" step="0.1" min={0} max={1000} value={proteinG} onChange={(e) => setProteinG(e.target.value)} placeholder="38" />
              </label>
            </div>
            <div className="split-fields">
              <label>
                Carbs (g)
                <input type="number" step="0.1" min={0} max={1000} value={carbsG} onChange={(e) => setCarbsG(e.target.value)} placeholder="24" />
              </label>
              <label>
                Fat (g)
                <input type="number" step="0.1" min={0} max={1000} value={fatG} onChange={(e) => setFatG(e.target.value)} placeholder="18" />
              </label>
            </div>
            <div className="split-fields">
              <label>
                Fiber (g)
                <input type="number" step="0.1" min={0} max={1000} value={fiberG} onChange={(e) => setFiberG(e.target.value)} placeholder="4" />
              </label>
              <label>
                Sugar (g)
                <input type="number" step="0.1" min={0} max={1000} value={sugarG} onChange={(e) => setSugarG(e.target.value)} placeholder="6" />
              </label>
            </div>
            <div className="split-fields">
              <label>
                Sodium (mg)
                <input type="number" min={0} max={50000} value={sodiumMg} onChange={(e) => setSodiumMg(e.target.value)} placeholder="620" />
              </label>
              <label>
                Protein highlight
                <input value={proteinNote} onChange={(e) => setProteinNote(e.target.value)} placeholder="38g protein" />
              </label>
            </div>
          </div>
        </details>

        <details className="recipe-editor-details" open={Boolean(sourceUrl || photoPath)}>
          <summary>
            <span>Photo &amp; source link (optional)</span>
          </summary>
          <div className="stack" style={{ gap: '10px', paddingTop: '10px' }}>
            <label>
              Source URL
              <input value={sourceUrl} onChange={(e) => setSourceUrl(e.target.value)} placeholder="https://example.com/recipe" />
            </label>
            {photoPath && (
              <div className="stack" style={{ gap: '6px' }}>
                <RecipeImage path={photoPath} alt={title || 'Recipe photo'} />
                <button className="chore-inline-btn" type="button" onClick={() => setPhotoPath('')} style={{ alignSelf: 'flex-end' }}>
                  Remove photo
                </button>
              </div>
            )}
            <label className="btn secondary us-upload-btn" style={{ alignSelf: 'flex-start', cursor: 'pointer' }}>
              {uploadingPhoto ? 'Uploading…' : photoPath ? 'Replace photo' : '📷 Upload photo'}
              <input
                type="file"
                accept="image/*"
                disabled={uploadingPhoto}
                onChange={(e) => void handlePhotoUpload(e)}
                style={{ display: 'none' }}
              />
            </label>
          </div>
        </details>

        <label className="checkline">
          <input type="checkbox" checked={isShared} onChange={(e) => setIsShared(e.target.checked)} />
          <span>Share recipe with family hearths</span>
        </label>

        <div className="row-actions" style={{ marginTop: '8px' }}>
          <button className="btn" type="submit" disabled={uploadingPhoto}>
            {recipe ? 'Save changes' : 'Create recipe'}
          </button>
          <button className="text-btn" type="button" onClick={onClose}>
            Cancel
          </button>
        </div>
      </form>
    </Sheet>
  )
}
