import { useEffect, useState } from 'react'
import {
  ALLERGY_OPTIONS,
  DIET_STYLE_OPTIONS,
  DISLIKE_OPTIONS,
  emptyFoodProfile,
  HEALTH_GOAL_OPTIONS,
  isFoodProfileComplete,
  LOVE_OPTIONS,
  QUIRK_OPTIONS,
  ROLE_OPTIONS,
  SPICE_OPTIONS,
} from '../lib/foodProfiles.ts'
import { useHousehold } from '../state/HouseholdContext.tsx'
import type { FoodProfile, Person } from '../types.ts'
import { Sheet } from './bits.tsx'
import { Face } from './Face.tsx'

const STEP_LABELS = [
  'Diet & Role',
  'Health Goals',
  'Allergies',
  'Likes & Dislikes',
  'Spice & Quirks',
] as const

function toggleListValue(list: string[], value: string): string[] {
  const clean = value.trim()
  if (!clean) return list
  const exists = list.some((item) => item.toLowerCase() === clean.toLowerCase())
  if (exists) {
    return list.filter((item) => item.toLowerCase() !== clean.toLowerCase())
  }
  return [...list, clean]
}

function addCustomValue(list: string[], value: string): string[] {
  const clean = value.trim().slice(0, 60)
  if (!clean) return list
  if (list.some((item) => item.toLowerCase() === clean.toLowerCase())) return list
  return [...list, clean]
}

function cloneProfile(profile?: FoodProfile | null): FoodProfile {
  const base = emptyFoodProfile()
  if (!profile) return base
  return {
    role: profile.role ?? '',
    dietStyle: [...(profile.dietStyle ?? [])],
    healthGoals: [...(profile.healthGoals ?? [])],
    allergies: [...(profile.allergies ?? [])],
    dislikes: [...(profile.dislikes ?? [])],
    loves: [...(profile.loves ?? [])],
    spiceLevel: profile.spiceLevel ?? '',
    quirks: [...(profile.quirks ?? [])],
    pullNote: profile.pullNote ?? '',
    completedAt: profile.completedAt ?? null,
  }
}

export function MealOnboardingSheet({
  open,
  initialPersonId,
  onClose,
}: {
  open: boolean
  initialPersonId?: string | null
  onClose: () => void
}) {
  const api = useHousehold()
  const data = api.data
  const people = [...(data?.people ?? [])].sort((a, b) => a.sortOrder - b.sortOrder)
  const assistantName = data?.household.assistantName || 'House Pip'

  const [personIndex, setPersonIndex] = useState(0)
  const [stepIndex, setStepIndex] = useState(0)
  const [showSummary, setShowSummary] = useState(false)
  const [draft, setDraft] = useState<FoodProfile>(emptyFoodProfile)
  const [customDiet, setCustomDiet] = useState('')
  const [customGoal, setCustomGoal] = useState('')
  const [customAllergy, setCustomAllergy] = useState('')
  const [customDislike, setCustomDislike] = useState('')
  const [customLove, setCustomLove] = useState('')
  const [customQuirk, setCustomQuirk] = useState('')

  useEffect(() => {
    if (!open || people.length === 0) return
    const targetIdx = initialPersonId
      ? Math.max(0, people.findIndex((p) => p.id === initialPersonId))
      : Math.max(0, people.findIndex((p) => !isFoodProfileComplete(p.foodProfile)))
    const safeIdx = targetIdx >= 0 && targetIdx < people.length ? targetIdx : 0
    setPersonIndex(safeIdx)
    setStepIndex(0)
    setShowSummary(false)
    setDraft(cloneProfile(people[safeIdx]?.foodProfile))
    setCustomDiet('')
    setCustomGoal('')
    setCustomAllergy('')
    setCustomDislike('')
    setCustomLove('')
    setCustomQuirk('')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialPersonId])

  if (!data) return null

  const activePerson: Person | undefined = people[personIndex]

  function persistCurrent(markDone = false) {
    if (!activePerson) return
    const nextProfile: FoodProfile = {
      ...draft,
      pullNote: (draft.pullNote ?? '').trim().slice(0, 400),
      completedAt: markDone || draft.completedAt ? (draft.completedAt || new Date().toISOString()) : null,
    }
    api.updatePerson(activePerson.id, { foodProfile: nextProfile })
  }

  function switchPerson(nextIdx: number) {
    if (nextIdx < 0 || nextIdx >= people.length) return
    if (!showSummary) persistCurrent(false)
    setShowSummary(false)
    setPersonIndex(nextIdx)
    setStepIndex(0)
    setDraft(cloneProfile(people[nextIdx]?.foodProfile))
  }

  function handleNext() {
    if (stepIndex < STEP_LABELS.length - 1) {
      persistCurrent(false)
      setStepIndex((s) => s + 1)
      return
    }
    // Finished last step for activePerson
    persistCurrent(true)
    if (personIndex < people.length - 1) {
      const nextIdx = personIndex + 1
      setPersonIndex(nextIdx)
      setStepIndex(0)
      setDraft(cloneProfile(people[nextIdx]?.foodProfile))
    } else {
      setShowSummary(true)
    }
  }

  function handleBack() {
    if (showSummary) {
      setShowSummary(false)
      setStepIndex(STEP_LABELS.length - 1)
      return
    }
    if (stepIndex > 0) {
      setStepIndex((s) => s - 1)
      return
    }
    if (personIndex > 0) {
      persistCurrent(false)
      const prevIdx = personIndex - 1
      setPersonIndex(prevIdx)
      setStepIndex(STEP_LABELS.length - 1)
      setDraft(cloneProfile(people[prevIdx]?.foodProfile))
    }
  }

  function toggleAllergy(option: string) {
    setDraft((prev) => {
      const cur = prev.allergies ?? []
      if (option === 'None') {
        const hasNone = cur.some((a) => a.toLowerCase() === 'none')
        return { ...prev, allergies: hasNone ? [] : ['None'] }
      }
      const withoutNone = cur.filter((a) => a.toLowerCase() !== 'none')
      return { ...prev, allergies: toggleListValue(withoutNone, option) }
    })
  }

  const sheetTitle = showSummary
    ? 'Family Taste Map'
    : activePerson
      ? `${activePerson.name}'s Meal Profile`
      : 'Family Meal Onboarding'

  return (
    <Sheet
      open={open}
      title={sheetTitle}
      onClose={() => {
        if (!showSummary && activePerson) persistCurrent(false)
        onClose()
      }}
    >
      {people.length === 0 ? (
        <div className="stack" style={{ gap: '12px' }}>
          <p className="meta">Add your family members in the Us tab first, then set up everyone&apos;s meal preferences here.</p>
          <button type="button" className="btn" onClick={onClose}>Got it</button>
        </div>
      ) : (
        <div className="meal-onboard">
          {/* Family member progress pills */}
          <div className="meal-onboard-roster" role="tablist" aria-label="Family members">
            {people.map((person, idx) => {
              const done = isFoodProfileComplete(person.foodProfile) || (idx === personIndex && Boolean(draft.completedAt))
              const isCurrent = !showSummary && idx === personIndex
              return (
                <button
                  key={person.id}
                  type="button"
                  role="tab"
                  aria-selected={isCurrent}
                  className={`meal-onboard-person${isCurrent ? ' is-active' : ''}${done ? ' is-done' : ''}`}
                  onClick={() => switchPerson(idx)}
                >
                  <span className="meal-onboard-avatar" style={{ borderColor: person.color }}>
                    <Face avatar={person.avatar} photoPath={person.avatarPhotoPath} color={person.color} size={28} />
                  </span>
                  <span className="meal-onboard-person-name">{person.name}</span>
                  {done && <span className="meal-onboard-check" aria-label="Completed">✓</span>}
                </button>
              )
            })}
          </div>

          {showSummary ? (
            <div className="meal-onboard-summary stack">
              <div className="meal-onboard-banner">
                <Face avatar="pip" color="#e8895a" size={40} />
                <div>
                  <strong>{assistantName} knows your table!</strong>
                  <p className="meta" style={{ margin: '2px 0 0' }}>
                    Recipe cards, meal plans, and portion pulls will follow everyone&apos;s preferences automatically.
                  </p>
                </div>
              </div>

              <div className="stack" style={{ gap: '8px' }}>
                {people.map((person, idx) => {
                  const p = person.foodProfile
                  const allergies = (p?.allergies ?? []).filter((a) => a.toLowerCase() !== 'none')
                  return (
                    <button
                      key={person.id}
                      type="button"
                      className="meal-summary-card"
                      onClick={() => switchPerson(idx)}
                    >
                      <div className="meal-summary-head">
                        <span className="meal-onboard-avatar" style={{ borderColor: person.color }}>
                          <Face avatar={person.avatar} photoPath={person.avatarPhotoPath} color={person.color} size={30} />
                        </span>
                        <div style={{ flex: 1, textAlign: 'left' }}>
                          <strong>{person.name}</strong>
                          {p?.role && <span className="meal-summary-role"> · {p.role}</span>}
                        </div>
                        <span className="meal-summary-edit">Edit</span>
                      </div>
                      <div className="meal-summary-lines">
                        {allergies.length > 0 && (
                          <span className="meal-summary-tag is-warn">No: {allergies.join(', ')}</span>
                        )}
                        {(p?.dietStyle ?? []).map((item) => (
                          <span key={`d-${item}`} className="meal-summary-tag">{item}</span>
                        ))}
                        {(p?.healthGoals ?? []).slice(0, 3).map((item) => (
                          <span key={`g-${item}`} className="meal-summary-tag is-goal">{item}</span>
                        ))}
                        {p?.spiceLevel && (
                          <span className="meal-summary-tag">Spice: {p.spiceLevel}</span>
                        )}
                        {(p?.quirks ?? []).slice(0, 2).map((item) => (
                          <span key={`q-${item}`} className="meal-summary-tag">{item}</span>
                        ))}
                        {p?.pullNote && (
                          <p className="meta" style={{ margin: '4px 0 0', width: '100%', textAlign: 'left' }}>
                            &ldquo;{p.pullNote}&rdquo;
                          </p>
                        )}
                      </div>
                    </button>
                  )
                })}
              </div>

              <div className="meal-onboard-footer">
                <button type="button" className="btn secondary" onClick={handleBack}>
                  Back
                </button>
                <button type="button" className="btn btn-accent" onClick={onClose}>
                  Done — Save for {assistantName}
                </button>
              </div>
            </div>
          ) : activePerson ? (
            <div className="meal-onboard-body stack">
              {/* Progress bar across 5 steps */}
              <div className="meal-onboard-progress">
                <div className="meal-onboard-dots" aria-label={`Step ${stepIndex + 1} of ${STEP_LABELS.length}`}>
                  {STEP_LABELS.map((label, idx) => (
                    <button
                      key={label}
                      type="button"
                      className={`meal-onboard-dot${idx === stepIndex ? ' is-current' : idx < stepIndex ? ' is-done' : ''}`}
                      onClick={() => {
                        persistCurrent(false)
                        setStepIndex(idx)
                      }}
                      aria-label={label}
                    />
                  ))}
                </div>
                <span className="meta">
                  Step {stepIndex + 1} of {STEP_LABELS.length} · {STEP_LABELS[stepIndex]}
                </span>
              </div>

              {stepIndex === 0 && (
                <div className="stack" style={{ gap: '14px' }}>
                  <div>
                    <h3 className="meal-q-title">Who is {activePerson.name} at the table?</h3>
                    <div className="meal-role-grid">
                      {ROLE_OPTIONS.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          className="meal-role-btn"
                          aria-pressed={draft.role === opt.id}
                          onClick={() => setDraft((prev) => ({ ...prev, role: prev.role === opt.id ? '' : opt.id }))}
                        >
                          <span aria-hidden="true">{opt.emoji}</span>
                          <span>{opt.label}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <h3 className="meal-q-title">Following any eating style or diet?</h3>
                    <p className="meta" style={{ margin: '0 0 8px' }}>Tap all that apply, or add your own.</p>
                    <TapChipGrid
                      options={DIET_STYLE_OPTIONS}
                      selected={draft.dietStyle ?? []}
                      onToggle={(val) => setDraft((prev) => ({ ...prev, dietStyle: toggleListValue(prev.dietStyle ?? [], val) }))}
                    />
                    <CustomChipInput
                      value={customDiet}
                      onChange={setCustomDiet}
                      placeholder="Add custom diet (e.g. Paleo, Halal, Low FODMAP)…"
                      onAdd={() => {
                        setDraft((prev) => ({ ...prev, dietStyle: addCustomValue(prev.dietStyle ?? [], customDiet) }))
                        setCustomDiet('')
                      }}
                    />
                  </div>
                </div>
              )}

              {stepIndex === 1 && (
                <div className="stack" style={{ gap: '12px' }}>
                  <div>
                    <h3 className="meal-q-title">Any health or nutrition goals for {activePerson.name}?</h3>
                    <p className="meta" style={{ margin: '0 0 8px' }}>
                      Helps {assistantName} tune protein notes, portions, and weekly meal balance.
                    </p>
                    <TapChipGrid
                      options={HEALTH_GOAL_OPTIONS}
                      selected={draft.healthGoals ?? []}
                      onToggle={(val) => setDraft((prev) => ({ ...prev, healthGoals: toggleListValue(prev.healthGoals ?? [], val) }))}
                    />
                    <CustomChipInput
                      value={customGoal}
                      onChange={setCustomGoal}
                      placeholder="Add custom goal (e.g. 150g protein/day, lower cholesterol)…"
                      onAdd={() => {
                        setDraft((prev) => ({ ...prev, healthGoals: addCustomValue(prev.healthGoals ?? [], customGoal) }))
                        setCustomGoal('')
                      }}
                    />
                  </div>
                </div>
              )}

              {stepIndex === 2 && (
                <div className="stack" style={{ gap: '12px' }}>
                  <div>
                    <h3 className="meal-q-title">Any allergies, intolerances, or strict hard nos?</h3>
                    <p className="meta" style={{ margin: '0 0 8px' }}>
                      {assistantName} treats these as strict rules and will never put them in {activePerson.name}&apos;s food.
                    </p>
                    <TapChipGrid
                      options={ALLERGY_OPTIONS}
                      selected={draft.allergies ?? []}
                      warnTone
                      onToggle={toggleAllergy}
                    />
                    <CustomChipInput
                      value={customAllergy}
                      onChange={setCustomAllergy}
                      placeholder="Add another allergy or hard no…"
                      onAdd={() => {
                        setDraft((prev) => ({
                          ...prev,
                          allergies: addCustomValue(
                            (prev.allergies ?? []).filter((a) => a.toLowerCase() !== 'none'),
                            customAllergy,
                          ),
                        }))
                        setCustomAllergy('')
                      }}
                    />
                  </div>
                </div>
              )}

              {stepIndex === 3 && (
                <div className="stack" style={{ gap: '16px' }}>
                  <div>
                    <h3 className="meal-q-title">What does {activePerson.name} dislike or skip?</h3>
                    <TapChipGrid
                      options={DISLIKE_OPTIONS}
                      selected={draft.dislikes ?? []}
                      onToggle={(val) => setDraft((prev) => ({ ...prev, dislikes: toggleListValue(prev.dislikes ?? [], val) }))}
                    />
                    <CustomChipInput
                      value={customDislike}
                      onChange={setCustomDislike}
                      placeholder="Add a dislike (e.g. zucchini, mustard, sour cream)…"
                      onAdd={() => {
                        setDraft((prev) => ({ ...prev, dislikes: addCustomValue(prev.dislikes ?? [], customDislike) }))
                        setCustomDislike('')
                      }}
                    />
                  </div>

                  <div>
                    <h3 className="meal-q-title">What are {activePerson.name}&apos;s favorites?</h3>
                    <TapChipGrid
                      options={LOVE_OPTIONS}
                      selected={draft.loves ?? []}
                      onToggle={(val) => setDraft((prev) => ({ ...prev, loves: toggleListValue(prev.loves ?? [], val) }))}
                    />
                    <CustomChipInput
                      value={customLove}
                      onChange={setCustomLove}
                      placeholder="Add a favorite (e.g. salmon, ramen, meatballs)…"
                      onAdd={() => {
                        setDraft((prev) => ({ ...prev, loves: addCustomValue(prev.loves ?? [], customLove) }))
                        setCustomLove('')
                      }}
                    />
                  </div>
                </div>
              )}

              {stepIndex === 4 && (
                <div className="stack" style={{ gap: '14px' }}>
                  <div>
                    <h3 className="meal-q-title">Spice tolerance</h3>
                    <div className="meal-spice-grid">
                      {SPICE_OPTIONS.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          className="meal-spice-btn"
                          aria-pressed={draft.spiceLevel === opt.id}
                          onClick={() => setDraft((prev) => ({ ...prev, spiceLevel: prev.spiceLevel === opt.id ? '' : opt.id }))}
                        >
                          <strong>{opt.label}</strong>
                          <span>{opt.hint}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <h3 className="meal-q-title">Eating quirks &amp; plate habits</h3>
                    <p className="meta" style={{ margin: '0 0 8px' }}>
                      Great for automatic <code>PULL|</code> portion-pull steps in recipe cards!
                    </p>
                    <TapChipGrid
                      options={QUIRK_OPTIONS}
                      selected={draft.quirks ?? []}
                      onToggle={(val) => setDraft((prev) => ({ ...prev, quirks: toggleListValue(prev.quirks ?? [], val) }))}
                    />
                    <CustomChipInput
                      value={customQuirk}
                      onChange={setCustomQuirk}
                      placeholder="Add a quirk (e.g. prefers dipping sauces, no melted cheese)…"
                      onAdd={() => {
                        setDraft((prev) => ({ ...prev, quirks: addCustomValue(prev.quirks ?? [], customQuirk) }))
                        setCustomQuirk('')
                      }}
                    />
                  </div>

                  <label>
                    <span className="kicker" style={{ display: 'block', marginBottom: '4px' }}>
                      Anything else for {activePerson.name}? (Optional)
                    </span>
                    <textarea
                      rows={2}
                      value={draft.pullNote ?? ''}
                      onChange={(e) => setDraft((prev) => ({ ...prev, pullNote: e.target.value }))}
                      placeholder={`e.g. Pull plain chicken before adding glaze; loves raw carrots & apples`}
                      maxLength={400}
                    />
                  </label>
                </div>
              )}

              <div className="meal-onboard-footer">
                <button
                  type="button"
                  className="btn secondary"
                  onClick={handleBack}
                  disabled={personIndex === 0 && stepIndex === 0}
                >
                  Back
                </button>
                <button
                  type="button"
                  className="btn btn-accent"
                  onClick={handleNext}
                >
                  {stepIndex < STEP_LABELS.length - 1
                    ? 'Next'
                    : personIndex < people.length - 1
                      ? `Save & Next (${people[personIndex + 1]?.name})`
                      : 'Finish & Review'}
                </button>
              </div>
            </div>
          ) : null}
        </div>
      )}
    </Sheet>
  )
}

function TapChipGrid({
  options,
  selected,
  warnTone = false,
  onToggle,
}: {
  options: readonly string[]
  selected: string[]
  warnTone?: boolean
  onToggle: (value: string) => void
}) {
  // Include any custom items the user added that aren't in the preset list
  const presetLower = new Set(options.map((o) => o.toLowerCase()))
  const customItems = selected.filter((s) => !presetLower.has(s.toLowerCase()))
  const allItems = [...options, ...customItems]

  return (
    <div className="meal-chip-grid" role="group">
      {allItems.map((item) => {
        const active = selected.some((s) => s.toLowerCase() === item.toLowerCase())
        return (
          <button
            key={item}
            type="button"
            className={`chip meal-tap-chip${warnTone && active && item.toLowerCase() !== 'none' ? ' is-warn' : ''}`}
            aria-pressed={active}
            onClick={() => onToggle(item)}
          >
            {active ? '✓ ' : ''}{item}
          </button>
        )
      })}
    </div>
  )
}

function CustomChipInput({
  value,
  onChange,
  placeholder,
  onAdd,
}: {
  value: string
  onChange: (next: string) => void
  placeholder: string
  onAdd: () => void
}) {
  return (
    <div className="meal-custom-row">
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            if (value.trim()) onAdd()
          }
        }}
      />
      <button
        type="button"
        className="btn secondary btn-sm"
        disabled={!value.trim()}
        onClick={onAdd}
      >
        + Add
      </button>
    </div>
  )
}
