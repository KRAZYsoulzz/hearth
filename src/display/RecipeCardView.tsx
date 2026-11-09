import { cookChip, getNutritionItems, parseCardSteps, prepChip, proteinChip, richParts, type RichPart } from '../recipeStyle.ts'
import type { DisplayRecipe } from './types.ts'
import { RecipeQR } from './RecipeQR.tsx'

function Rich({ text }: { text: string }) {
  const parts = richParts(text)
  return (
    <>
      {parts.map((part: RichPart, index: number) =>
        part.italic ? <i key={index}>{part.text}</i> : <span key={index}>{part.text}</span>
      )}
    </>
  )
}

export function RecipeCardView({
  recipe,
  mode = 'preview',
  showNutrition = true,
  onOpenFull,
  onBack,
}: {
  recipe: DisplayRecipe
  mode?: 'preview' | 'full'
  showNutrition?: boolean
  onOpenFull?: () => void
  onBack?: () => void
}) {
  const prep = prepChip(recipe.prep_minutes)
  const cook = cookChip(recipe.cook_minutes, recipe.timing_label)
  const portions = recipe.servings_label ? (recipe.servings_label.startsWith('🍽') ? recipe.servings_label : `🍽 ${recipe.servings_label}`) : null
  const protein = proteinChip(recipe.protein_note)
  const steps = parseCardSteps(recipe.steps)
  const footer = recipe.footer.trim() || 'Made with love by Chef Pip 🧡'
  const nutritionItems = showNutrition ? getNutritionItems(recipe) : []

  const maxPreviewIngredients = 6
  const maxPreviewSteps = 3

  const displayIngredients =
    mode === 'preview' && recipe.ingredients.length > maxPreviewIngredients
      ? recipe.ingredients.slice(0, maxPreviewIngredients)
      : recipe.ingredients
  const remainingIngredients = recipe.ingredients.length - displayIngredients.length

  const displaySteps =
    mode === 'preview' && steps.length > maxPreviewSteps
      ? steps.slice(0, maxPreviewSteps)
      : steps
  const remainingSteps = steps.length - displaySteps.length

  if (mode === 'full') {
    return (
      <div className="display-full-recipe-overlay" role="dialog" aria-modal="true" aria-label={recipe.title}>
        <div className="display-full-recipe-bar">
          <button
            type="button"
            className="display-back-btn display-touch-target"
            onClick={onBack}
            aria-label="Back to overview"
          >
            <span className="display-back-arrow">←</span>
            <span>Back</span>
          </button>
          <div className="display-full-recipe-bar-title">{recipe.title}</div>
          <div className="display-full-recipe-qr-pill">
            <RecipeQR recipeId={recipe.id} size={48} />
            <span className="display-qr-pill-label">Cook on phone</span>
          </div>
        </div>

        <div className="display-full-recipe-scrollable">
          <article className="pip-card display-pip-card display-pip-full">
            {recipe.emoji && <div className="pip-emoji display-pip-emoji" aria-hidden="true">{recipe.emoji}</div>}
            <h1 className="pip-title display-pip-title">{recipe.title}</h1>
            {recipe.subtitle && <p className="pip-sub display-pip-sub">{recipe.subtitle}</p>}

            {(prep || cook || portions || protein) && (
              <div className="pip-chips display-pip-chips">
                {prep && <span className="pip-chip display-chip">{prep}</span>}
                {cook && <span className="pip-chip display-chip">{cook}</span>}
                {portions && <span className="pip-chip display-chip">{portions}</span>}
                {protein && <span className="pip-chip protein display-chip">💪 {protein}</span>}
              </div>
            )}

            {nutritionItems.length > 0 && (
              <div className="pip-nutrition-row display-pip-nutrition" style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', margin: '6px 0 12px', fontSize: '13px', color: 'var(--display-soft, #888)' }}>
                <span style={{ fontWeight: 600, color: 'var(--display-text, #fff)' }}>Per serving:</span>
                {nutritionItems.map((item, idx) => (
                  <span key={item.key}>
                    {idx > 0 && <span style={{ opacity: 0.4, margin: '0 4px' }}>·</span>}
                    <span>{item.value}</span>
                  </span>
                ))}
              </div>
            )}

            <div className="display-recipe-grid">
              {recipe.ingredients.length > 0 && (
                <section className="pip-panel display-pip-panel">
                  <h2 className="display-panel-title">🛒 Ingredients</h2>
                  <ul className="display-pip-ings">
                    {recipe.ingredients.map((item, idx) => (
                      <li key={idx}>
                        <Rich text={item} />
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {steps.length > 0 && (
                <section className="pip-panel display-pip-panel">
                  <h2 className="display-panel-title">👩‍🍳 Steps</h2>
                  <ol className="pip-steps display-pip-steps">
                    {steps.map((step, index) => (
                      <li key={index} className={step.kind === 'step' ? 'display-step-row' : 'pip-pull display-step-row'}>
                        <span className="pip-n display-pip-n">{step.kind === 'tip' ? '✨' : index + 1}</span>
                        <div className="display-step-content">
                          {step.kind === 'pull' && (
                            <div className="display-step-special">
                              <b>✋ Special portion pull</b>
                            </div>
                          )}
                          {step.kind === 'tip' && (
                            <div className="display-step-special">
                              <b>Fun tip!</b>
                            </div>
                          )}
                          <Rich text={step.body} />
                        </div>
                      </li>
                    ))}
                  </ol>
                </section>
              )}
            </div>

            <p className="pip-foot display-pip-foot">{footer}</p>

            <div style={{ textAlign: 'center', marginTop: '24px', paddingBottom: '20px' }}>
              <button
                type="button"
                className="display-back-btn display-touch-target"
                onClick={onBack}
                aria-label="Back"
                style={{ margin: '0 auto', minWidth: '160px' }}
              >
                <span className="display-back-arrow">←</span>
                <span>Back</span>
              </button>
            </div>
          </article>
        </div>
      </div>
    )
  }

  // Preview Mode for View B (fits 1024x600 without scrolling)
  return (
    <article
      className="display-recipe-preview display-touch-target"
      onClick={onOpenFull}
      role="button"
      tabIndex={0}
      aria-label={`${recipe.title} - tap to view full recipe`}
    >
      <div className="display-recipe-preview-header">
        <div className="display-recipe-preview-headings">
          <div className="display-recipe-badge-row">
            <span className="display-badge tonight-badge">Tonight&apos;s Dinner</span>
            <span className="display-tap-hint">Tap to scroll full recipe</span>
          </div>
          <h2 className="display-recipe-preview-title">
            {recipe.emoji && <span className="display-preview-emoji">{recipe.emoji} </span>}
            {recipe.title}
          </h2>
          {recipe.subtitle && <p className="display-recipe-preview-sub">{recipe.subtitle}</p>}
        </div>

        <div className="display-recipe-preview-qr-box">
          <RecipeQR recipeId={recipe.id} size={58} />
          <span className="display-qr-label">Cook on phone</span>
        </div>
      </div>

      {(prep || cook || portions || protein) && (
        <div className="display-pip-chips compact">
          {prep && <span className="pip-chip display-chip">{prep}</span>}
          {cook && <span className="pip-chip display-chip">{cook}</span>}
          {portions && <span className="pip-chip display-chip">{portions}</span>}
          {protein && <span className="pip-chip protein display-chip">💪 {protein}</span>}
        </div>
      )}

      {nutritionItems.length > 0 && (
        <div className="display-pip-nutrition-compact" style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', margin: '4px 0 8px', fontSize: '12px', color: 'var(--display-soft, #888)' }}>
          <span style={{ fontWeight: 600, color: 'var(--display-text, #fff)' }}>Per serving:</span>
          {nutritionItems.map((item, idx) => (
            <span key={item.key}>
              {idx > 0 && <span style={{ opacity: 0.4, margin: '0 4px' }}>·</span>}
              <span>{item.value}</span>
            </span>
          ))}
        </div>
      )}

      <div className="display-recipe-preview-columns">
        <section className="display-recipe-preview-panel">
          <h3 className="display-panel-title">🛒 Ingredients</h3>
          <ul className="display-pip-ings preview">
            {displayIngredients.map((item, idx) => (
              <li key={idx}>
                <Rich text={item} />
              </li>
            ))}
            {remainingIngredients > 0 && (
              <li className="display-more-tag">+{remainingIngredients} more ingredients (tap to view)</li>
            )}
          </ul>
        </section>

        <section className="display-recipe-preview-panel">
          <h3 className="display-panel-title">👩‍🍳 Steps</h3>
          <ol className="pip-steps display-pip-steps preview">
            {displaySteps.map((step, index) => (
              <li key={index} className={step.kind === 'step' ? 'display-step-row' : 'pip-pull display-step-row'}>
                <span className="pip-n display-pip-n">{step.kind === 'tip' ? '✨' : index + 1}</span>
                <div className="display-step-content">
                  {step.kind === 'pull' && <b>✋ Special portion pull: </b>}
                  {step.kind === 'tip' && <b>✨ Fun tip: </b>}
                  <Rich text={step.body} />
                </div>
              </li>
            ))}
            {remainingSteps > 0 && (
              <li className="display-more-tag" style={{ listStyle: 'none' }}>
                +{remainingSteps} more steps (tap to view)
              </li>
            )}
          </ol>
        </section>
      </div>

      <div className="display-recipe-preview-footer">
        <span className="display-pip-foot">{footer}</span>
      </div>
    </article>
  )
}
