export type DisplayHousehold = {
  name: string
  show_nutrition?: boolean
}

export type DisplayPerson = {
  id: string
  name: string
  color: string
  avatar: string
}

export type DisplayEvent = {
  id: string
  title: string
  person_id: string | null
  person_name?: string | null
  start_time: string | null
  end_time: string | null
  all_day: boolean
  days_of_week: number[] | null
  event_date: string | null
  end_date: string | null
  exception_dates: string[] | null
}

export type DisplayChore = {
  id: string
  name: string
  assignee_id: string | null
  status: 'open' | 'done' | 'skipped'
  duration_minutes: number | null
}

export type DisplayMeal = {
  id: string
  meal_date: string
  title: string
  dinner_time: string | null
  cook_id: string | null
  recipe_id: string | null
}

export type DisplayRecipe = {
  id: string
  title: string
  emoji: string
  subtitle: string
  ingredients: string[]
  steps: string
  prep_minutes: number | null
  cook_minutes: number | null
  servings_label: string
  timing_label: string
  protein_note: string
  footer: string
  calories?: number | null
  protein_g?: number | null
  carbs_g?: number | null
  fat_g?: number | null
  fiber_g?: number | null
  sugar_g?: number | null
  sodium_mg?: number | null
}

export type DisplayPipMessage = {
  id: string
  author_kind: 'person' | 'assistant'
  author_label: string
  body: string
  created_at: string
}

export type DisplayData = {
  today: string
  household: DisplayHousehold
  people: DisplayPerson[]
  events: DisplayEvent[]
  chores: DisplayChore[]
  meals: DisplayMeal[]
  recipes: DisplayRecipe[]
}
