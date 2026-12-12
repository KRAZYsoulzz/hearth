export const PICKER_AVATARS = ['man', 'woman', 'boy', 'girl', 'bear', 'dog', 'cat', 'bunny'] as const
export const ALL_AVATARS = [
  'man',
  'woman',
  'boy',
  'girl',
  'bear',
  'dog',
  'cat',
  'bunny',
  'gage',
  'alexa',
  'lilah',
  'star',
  'flower',
  'sun',
  'sprout',
  'katie',
  'pop',
  'lolly',
  'granny',
  'elby',
  'bart',
  'sassy',
] as const
export const AVATARS = ALL_AVATARS
export type AvatarId = (typeof ALL_AVATARS)[number]

export const COLORS = ['#2f6f62', '#e07a4c', '#f4a3c2', '#e2b043', '#6a8fce', '#8a6bab', '#d4656a', '#5e9e86'] as const

export const AVATAR_LABELS: Record<AvatarId, string> = {
  man: 'Man',
  woman: 'Woman',
  boy: 'Boy',
  girl: 'Girl',
  bear: 'Bear',
  dog: 'Dog',
  cat: 'Cat',
  bunny: 'Bunny',
  gage: 'Man',
  alexa: 'Woman',
  lilah: 'Girl',
  star: 'Star',
  flower: 'Flower',
  sun: 'Sun',
  sprout: 'Sprout',
  katie: 'Girl',
  pop: 'Man',
  lolly: 'Woman',
  granny: 'Woman',
  elby: 'Dog',
  bart: 'Cat',
  sassy: 'Dog',
}

export type Status = 'todo' | 'in_progress' | 'done'
export type AuthorKind = 'person' | 'assistant'
export type MessageStatus = 'new' | 'seen' | 'handled'
export type NoteType = 'debrief' | 'conflict' | 'info'
export type Repeat = 'none' | 'daily' | 'weekly'
export type Tab = 'today' | 'chores' | 'meals' | 'week' | 'us'
export type LegacyTab = 'recipes' | 'inbox' | 'family'
export type NavTab = Tab | LegacyTab
export type MealsSubView = 'plan' | 'recipes'
export type UsSubView = 'inbox' | 'family'

export type TabRoute = {
  tab: Tab
  mealsSubView?: MealsSubView
  usSubView?: UsSubView
  recipeId?: string | null
  messageId?: string | null
}

export function isTab(value: string): value is Tab {
  return value === 'today' || value === 'chores' || value === 'meals' || value === 'week' || value === 'us'
}

export function isLegacyTab(value: string): value is LegacyTab {
  return value === 'recipes' || value === 'inbox' || value === 'family'
}

export function resolveTabHash(rawHash: string): TabRoute {
  const hash = rawHash.replace(/^[#/]+/, '')
  if (hash.startsWith('recipes/')) {
    return {
      tab: 'meals',
      mealsSubView: 'recipes',
      recipeId: hash.slice('recipes/'.length),
    }
  }
  if (hash.startsWith('inbox/')) {
    return {
      tab: 'us',
      usSubView: 'inbox',
      messageId: hash.slice('inbox/'.length),
    }
  }
  if (hash.startsWith('us/msg/')) {
    return {
      tab: 'us',
      usSubView: 'inbox',
      messageId: hash.slice('us/msg/'.length),
    }
  }
  if (hash === 'recipes') {
    return { tab: 'meals', mealsSubView: 'recipes' }
  }
  if (hash === 'meals') {
    return { tab: 'meals', mealsSubView: 'plan' }
  }
  if (hash === 'inbox') {
    return { tab: 'us', usSubView: 'inbox' }
  }
  if (hash === 'family') {
    return { tab: 'us', usSubView: 'family' }
  }
  if (hash === 'home') {
    return { tab: 'us' }
  }
  if (isTab(hash)) {
    return { tab: hash }
  }
  return { tab: 'today' }
}

export function mapLegacyHash(hash: string): { tab: Tab; subView?: string; recipeId?: string; messageId?: string } {
  const route = resolveTabHash(hash)
  return {
    tab: route.tab,
    subView: route.mealsSubView ?? route.usSubView,
    recipeId: route.recipeId ?? undefined,
    messageId: route.messageId ?? undefined,
  }
}
export type RecipeKind = 'dinner' | 'treat'

export type NotifyPrefs = {
  reminders: boolean
  notes: boolean
  inbox: boolean
  chores: boolean
}

export const DEFAULT_NOTIFY: NotifyPrefs = { reminders: true, notes: true, inbox: true, chores: true }

export type FoodProfileRole = 'adult' | 'teen' | 'kid' | 'toddler' | ''
export type SpiceLevel = 'none' | 'mild' | 'medium' | 'spicy' | ''

export type FoodProfile = {
  role?: FoodProfileRole
  dietStyle?: string[]
  healthGoals?: string[]
  allergies?: string[]
  dislikes?: string[]
  loves?: string[]
  spiceLevel?: SpiceLevel
  quirks?: string[]
  pullNote?: string
  completedAt?: string | null
}

export type Person = {
  id: string
  name: string
  color: string
  avatar: AvatarId
  avatarPhotoPath?: string | null
  foodProfile?: FoodProfile | null
  sortOrder: number
  notify: NotifyPrefs
}

export type Chore = {
  id: string
  name: string
  timesPerWeek: number
  durationMinutes: number
  sortOrder: number
  daysOfWeek: number[] | null
  assigneeIds?: string[]
}

export type ChoreInstance = {
  id: string
  choreId: string
  date: string
  assigneeId: string | null
  assigneeIds: string[]
  status: Status
}

export type Meal = {
  id: string
  date: string
  title: string
  notes: string
  recipeUrl: string
  cookId: string | null
  cookIds: string[]
  dinnerTime: string | null
  recipeId: string | null
}

export type Recipe = {
  id: string
  title: string
  subtitle: string
  emoji: string
  ingredients: string[]
  steps: string
  prepMinutes: number | null
  cookMinutes: number | null
  servings: number | null
  servingsLabel: string
  proteinNote: string
  timingLabel: string
  footer: string
  sourceUrl: string
  photoPath: string
  kind: RecipeKind
  favorite: boolean
  isShared: boolean
  calories?: number | null
  proteinG?: number | null
  carbsG?: number | null
  fatG?: number | null
  fiberG?: number | null
  sugarG?: number | null
  sodiumMg?: number | null
  householdId?: string
  householdName?: string
}

export type GroceryItem = {
  id: string
  name: string
  done: boolean
  sortOrder: number
}

export type ShareScope = 'private' | 'household' | 'multi' | 'global'
export type EventSource = 'manual' | 'device'

export type CalendarEvent = {
  id: string
  title: string
  personId: string | null
  startTime: string | null
  endTime: string | null
  leaveTime: string | null
  notes: string
  daysOfWeek: number[]
  eventDate: string | null
  allDay: boolean
  endDate: string | null
  exceptionDates: string[]
  shareScope?: ShareScope
  sharedWithHouseholdId?: string | null
  sharedWithHouseholdName?: string | null
  sharedWithHouseholdIds?: string[]
  householdId?: string
  ownerHouseholdId?: string
  ownerHouseholdName?: string
  personName?: string
  sourcePersonId?: string
  source?: EventSource
  externalId?: string | null
  externalCalendarId?: string | null
}

export type EventInput = {
  id?: string
  title: string
  personId: string | null
  startTime: string | null
  endTime: string | null
  leaveTime: string | null
  notes: string
  daysOfWeek: number[]
  eventDate: string | null
  allDay: boolean
  endDate: string | null
  exceptionDates: string[]
  shareScope?: ShareScope
  sharedWithHouseholdId?: string | null
  sharedWithHouseholdIds?: string[]
  householdId?: string
  ownerHouseholdId?: string
  source?: EventSource
  externalId?: string | null
  externalCalendarId?: string | null
}

export type MessageAddressee = 'house_pip' | 'pip'

export type Message = {
  id: string
  authorKind: AuthorKind
  personId: string | null
  authorLabel: string
  body: string
  photoPath?: string | null
  status: MessageStatus
  addressee: MessageAddressee
  createdAt: string
}

export type AssistantNote = {
  id: string
  noteType: NoteType
  title: string
  body: string
  noteDate: string
  dismissed: boolean
  createdAt: string
}

export type Reminder = {
  id: string
  body: string
  dueAt: string
  personId: string | null
  repeat: Repeat
  done: boolean
  completedAt: string | null
  createdAt: string
}

export type PushDevice = {
  id: string
  personId: string | null
  endpoint: string
}

export type CalendarFeed = {
  id: string
  personId: string | null
  token: string
  includeEvents: boolean
  includeChores: boolean
  includeMeals: boolean
  revokedAt: string | null
}

export type DebriefStyle = 'detailed' | 'brief'

export type HoneyDoDetailKind = 'note' | 'part' | 'link'
export type HoneyDoDetailAddedByType = 'person' | 'assistant'

export type HoneyDoDetail = {
  id: string
  householdId?: string
  itemId: string
  kind: HoneyDoDetailKind
  body?: string | null
  partName?: string | null
  partNumber?: string | null
  whereToBuy?: string | null
  linkTitle?: string | null
  url?: string | null
  addedByType: HoneyDoDetailAddedByType
  addedByName?: string | null
  personId?: string | null
  createdAt: string
}

export type HoneyDoItem = {
  id: string
  householdId?: string
  title: string
  done: boolean
  doneAt: string | null
  createdBy: string | null
  createdAt: string
  notes: string
}

export type Household = {
  id: string
  name: string
  assistantName?: string
  builtInAssistant?: boolean
  assistantMemory?: string
  debriefStyle?: DebriefStyle
  debriefIncludeTomorrow?: boolean
  honeyDoLabel?: string
  showNutrition?: boolean
  bannerPhotoPath?: string | null
  locationName?: string | null
  latitude?: number | null
  longitude?: number | null
  timezone?: string | null
}

/**
 * A chore someone took off a day. The row stays in chore_instances with status 'skipped'
 * so the daily generators (notify sweep, ensure_daily_chore_instances, fillDailyChores)
 * see the day as handled and don't put the chore back.
 */
export type SkippedInstance = { id: string; choreId: string; date: string }

export type Data = {
  household: Household
  people: Person[]
  chores: Chore[]
  instances: ChoreInstance[]
  /** Chore days that were removed. Never shown; only blocks re-creation. */
  skippedInstances?: SkippedInstance[]
  meals: Meal[]
  groceries: GroceryItem[]
  events: CalendarEvent[]
  messages: Message[]
  notes: AssistantNote[]
  reminders: Reminder[]
  recipes: Recipe[]
  pushDevices: PushDevice[]
  calendarFeeds: CalendarFeed[]
  syncIgnores: string[]
  honeyDoItems: HoneyDoItem[]
  honeyDoDetails: HoneyDoDetail[]
}

export function isAvatar(value: string): value is AvatarId {
  return (AVATARS as readonly string[]).includes(value)
}


export function cycleStatus(status: Status): Status {
  if (status === 'todo') return 'in_progress'
  if (status === 'in_progress') return 'done'
  return 'todo'
}
